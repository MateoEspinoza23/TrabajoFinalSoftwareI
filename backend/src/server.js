import express from 'express';
import {createReply} from './chat.js';
import {newConversation} from './conversation.js';
import {createLimiter} from './rateLimit.js';
import {publicError,logChatError} from './chatErrors.js';
import {performance} from 'node:perf_hooks';
import {config} from './config.js';
import {checkDatabasesHealth} from './db/pools.js';
import {createAuthService,SESSION_LIFETIME} from './authService.js';
import {createSession,deleteExpiredSessions,deleteSession,findActiveSession,findUserByCode} from './db/authRepository.js';
const app=express(),conversations=new Map(),conversationExpiries=new Map(),limiter=createLimiter();
const authService=createAuthService({repository:{findUserByCode,createSession}});
const secureCookie=process.env.NODE_ENV==='production';
const cookieOptions={httpOnly:true,sameSite:'strict',path:'/api',maxAge:SESSION_LIFETIME,secure:secureCookie};
app.set('trust proxy',1);
app.disable('x-powered-by');app.use(express.json({limit:'32kb'}));
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(req.headers.origin&&!['http://localhost:5173','http://127.0.0.1:5173'].includes(req.headers.origin))return res.status(403).json({message:'Solicitud no autorizada.'});next();});
app.get('/api/health',async(req,res)=>{const databases=await checkDatabasesHealth();const healthy=databases.managerai==='up'&&databases.blackboard==='up';res.status(healthy?200:503).json({status:healthy?'ok':'error',databases});});
function sessionToken(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('managerai_session='))?.slice('managerai_session='.length);}
function clearSessionCookie(res){res.clearCookie('managerai_session',{httpOnly:true,sameSite:'strict',path:'/api',secure:secureCookie});}
function forgetConversation(token){conversations.delete(token);conversationExpiries.delete(token);}
async function authorize(req,res,next){
 const key=sessionToken(req);
 if(!key)return res.status(401).json({message:'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.'});
 try{
  const user=await findActiveSession(key);
  if(!user){forgetConversation(key);await deleteSession(key);clearSessionCookie(res);return res.status(401).json({message:'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.'});}
  let conversation=conversations.get(key);
  if(!conversation){conversation=newConversation();conversations.set(key,conversation);conversationExpiries.set(key,Date.now()+SESSION_LIFETIME);}
  req.sessionToken=key;req.user=user;req.conversation=conversation;next();
 }catch(error){next(error);}
}
app.post('/api/login',async(req,res,next)=>{
 try{
  const {code,password}=req.body||{};
  const result=await authService.login(code,password);
  if(result.status!==200)return res.status(result.status).json(result.body);
  const oldToken=sessionToken(req);
  if(oldToken){await deleteSession(oldToken);forgetConversation(oldToken);}
  conversations.set(result.token,newConversation());
  conversationExpiries.set(result.token,Date.now()+SESSION_LIFETIME);
  res.cookie('managerai_session',result.token,cookieOptions);
  return res.status(200).json(result.body);
 }catch(error){next(error);}
});
app.get('/api/session',async(req,res,next)=>{
 const key=sessionToken(req);
 if(!key)return res.json({authenticated:false,user:null});
 try{
  const user=await findActiveSession(key);
  if(!user){forgetConversation(key);await deleteSession(key);clearSessionCookie(res);return res.json({authenticated:false,user:null});}
  return res.json({authenticated:true,user});
 }catch(error){next(error);}
});
app.post('/api/logout',async(req,res,next)=>{
 const key=sessionToken(req);
 try{
  if(key)await deleteSession(key);
 }catch(error){
  if(key)forgetConversation(key);
  clearSessionCookie(res);
  return next(error);
 }
 if(key)forgetConversation(key);
 clearSessionCookie(res);
 return res.status(200).json({authenticated:false});
});
app.get('/api/chat/history',authorize,(req,res)=>res.json({messages:req.conversation.messages,busy:req.conversation.busy,maxLength:config.message}));
app.post('/api/chat/reset',authorize,(req,res)=>{if(req.conversation.busy)return res.status(409).json({message:'Espera a que termine la respuesta.'});req.conversation=newConversation();conversations.set(req.sessionToken,req.conversation);res.json({messages:[]});});
app.post('/api/chat',authorize,async(req,res)=>{
 const started=performance.now();
 let result;
 try{result=await createReply(req.body?.message,req.conversation,limiter,req.sessionToken);}
 catch(error){
  const normalized=publicError(error);logChatError(normalized,performance.now()-started);
  if(!await findActiveSession(req.sessionToken)){forgetConversation(req.sessionToken);clearSessionCookie(res);return res.status(401).json({message:'Tu sesión ha expirado.'});}
  return res.status(normalized.status).json({message:normalized.message});
 }
 if(!await findActiveSession(req.sessionToken)){forgetConversation(req.sessionToken);clearSessionCookie(res);return res.status(401).json({message:'Tu sesión ha expirado.'});}
 return res.json(result);
});
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);const badRequest=err.status===400;res.status(badRequest?400:500).json({message:badRequest?'Solicitud inválida.':'No se pudo completar la solicitud.'});});
setInterval(()=>{
 const now=Date.now();
 for(const [key,expiry] of conversationExpiries)if(expiry<=now)forgetConversation(key);
 deleteExpiredSessions().catch(()=>{});
},60000).unref();
app.listen(3001,'127.0.0.1',()=>console.log('ManagerAI Backend: http://localhost:3001'));
