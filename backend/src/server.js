import express from 'express';
import {existsSync} from 'node:fs';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createPersistentReply} from './chat.js';
import {createLimiter} from './rateLimit.js';
import {publicError,logChatError} from './chatErrors.js';
import {performance} from 'node:perf_hooks';
import {config} from './config.js';
import {checkDatabasesHealth} from './db/pools.js';
import {createAuthService,SESSION_LIFETIME} from './authService.js';
import {createSession,deleteExpiredSessions,deleteSession,findActiveSession,findUserByCode} from './db/authRepository.js';
import {createBlackboardApiRouter} from './blackboard/blackboardApiRouter.js';
import {mockBlackboardRouter} from './blackboard/mockBlackboardRouter.js';
import {archiveAndCreateConversation,getOrCreateActiveConversation,listMessages,saveMessage,updateLastInteractionId} from './db/chatRepository.js';
import {getAcademicContext} from './db/academicContextRepository.js';
import {isAllowedApiOrigin} from './originPolicy.js';
const app=express(),busyProfiles=new Set(),limiter=createLimiter();
const currentDirectory=dirname(fileURLToPath(import.meta.url));
const frontendDist=resolve(currentDirectory,'../../frontend/dist');
const frontendIndex=join(frontendDist,'index.html');
const authService=createAuthService({repository:{findUserByCode,createSession}});
const secureCookie=process.env.NODE_ENV==='production';
const cookieOptions={httpOnly:true,sameSite:'strict',path:'/api',maxAge:SESSION_LIFETIME,secure:secureCookie};
app.set('trust proxy',1);
app.disable('x-powered-by');app.use(express.json({limit:'32kb'}));
app.use('/mock-blackboard',mockBlackboardRouter);
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');const origin=req.headers.origin;const requestOrigin=`${req.protocol}://${req.get('host')}`;if(!isAllowedApiOrigin(origin,requestOrigin))return res.status(403).json({message:'Solicitud no autorizada.'});next();});
app.get('/api/health',async(req,res)=>{const databases=await checkDatabasesHealth();const healthy=databases.managerai==='up'&&databases.blackboard==='up';res.status(healthy?200:503).json({status:healthy?'ok':'error',databases});});
function sessionToken(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('managerai_session='))?.slice('managerai_session='.length);}
function clearSessionCookie(res){res.clearCookie('managerai_session',{httpOnly:true,sameSite:'strict',path:'/api',secure:secureCookie});}
async function authorize(req,res,next){
 const key=sessionToken(req);
 if(!key)return res.status(401).json({message:'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.'});
 try{
  const user=await findActiveSession(key);
  if(!user){await deleteSession(key);clearSessionCookie(res);return res.status(401).json({message:'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.'});}
  req.sessionToken=key;req.user=user;next();
 }catch(error){next(error);}
}
app.use('/api/blackboard',createBlackboardApiRouter({authorize}));
app.post('/api/login',async(req,res,next)=>{
 try{
  const {code,password}=req.body||{};
  const result=await authService.login(code,password);
  if(result.status!==200)return res.status(result.status).json(result.body);
  const oldToken=sessionToken(req);
  if(oldToken)await deleteSession(oldToken);
  res.cookie('managerai_session',result.token,cookieOptions);
  return res.status(200).json(result.body);
 }catch(error){next(error);}
});
app.get('/api/session',async(req,res,next)=>{
 const key=sessionToken(req);
 if(!key)return res.json({authenticated:false,user:null});
 try{
  const user=await findActiveSession(key);
  if(!user){await deleteSession(key);clearSessionCookie(res);return res.json({authenticated:false,user:null});}
  return res.json({authenticated:true,user});
 }catch(error){next(error);}
});
app.post('/api/logout',async(req,res,next)=>{
 const key=sessionToken(req);
 try{
  if(key)await deleteSession(key);
 }catch(error){
  clearSessionCookie(res);
  return next(error);
 }
 clearSessionCookie(res);
 return res.status(200).json({authenticated:false});
});
app.get('/api/chat/history',authorize,async(req,res,next)=>{
 try{
  const conversation=await getOrCreateActiveConversation(req.user.idPerfil);
  const messages=await listMessages(conversation.id);
  return res.json({messages,busy:busyProfiles.has(req.user.idPerfil),maxLength:config.message});
 }catch(error){return next(error);}
});
app.post('/api/chat/reset',authorize,async(req,res,next)=>{
 if(busyProfiles.has(req.user.idPerfil))return res.status(409).json({message:'Espera a que termine la respuesta.'});
 try{
  await archiveAndCreateConversation(req.user.idPerfil);
  return res.json({messages:[]});
 }catch(error){return next(error);}
});
function chatLatency(req,res,next){
 const started=performance.now();
 res.locals.chatStarted=started;
 res.on('finish',()=>{
  const latencyMs=Math.max(0,Math.round(performance.now()-started));
  console.info(`[chat] latencyMs=${latencyMs} status=${res.statusCode} category=${res.locals.chatCategory||'NONE'}`);
 });
 next();
}
app.post('/api/chat',chatLatency,authorize,async(req,res)=>{
 const idPerfil=req.user.idPerfil;
 try{
  const result=await createPersistentReply({
   message:req.body?.message,
   idPerfil,
   repository:{getOrCreateActiveConversation,listMessages,saveMessage,updateLastInteractionId},
   contextRepository:{getAcademicContext},
   busyProfiles,
   limiter,
  });
  res.locals.chatCategory=result.category;
  return res.json({reply:result.reply,messages:result.messages});
 }catch(error){
  const normalized=publicError(error);
  res.locals.chatCategory=normalized.diagnostic.category||'ERROR';
    logChatError(normalized,performance.now()-(res.locals.chatStarted||performance.now()));
  if(normalized.status===401){clearSessionCookie(res);return res.status(401).json({message:'Tu sesión ha expirado.'});}
  return res.status(normalized.status).json({message:normalized.message});
 }
});
if(existsSync(frontendIndex)){
 app.use(express.static(frontendDist));
 app.use((req,res,next)=>{
  if(req.method!=='GET'||req.path.startsWith('/api')||req.path.startsWith('/mock-blackboard'))return next();
  return res.sendFile(frontendIndex);
 });
}
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);const badRequest=err.status===400;res.status(badRequest?400:500).json({message:badRequest?'Solicitud inválida.':'No se pudo completar la solicitud.'});});
setInterval(()=>deleteExpiredSessions().catch(()=>{}),60000).unref();
const port=Number(process.env.PORT)||3001;
const host=process.env.HOST||(process.env.NODE_ENV==='production'?'0.0.0.0':'127.0.0.1');
app.listen(port,host,()=>console.log(`ManagerAI Backend: http://${host}:${port}`));
