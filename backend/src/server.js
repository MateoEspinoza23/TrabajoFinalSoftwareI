import express from 'express';
import {randomBytes} from 'node:crypto';
import {createReply} from './chat.js';
import {validCredentials} from './validation.js';
import {newConversation} from './conversation.js';
import {createLimiter} from './rateLimit.js';
import {publicError,logChatError} from './chatErrors.js';
import {performance} from 'node:perf_hooks';
import {config} from './config.js';
import {checkDatabasesHealth} from './db/pools.js';
const app=express(),sessions=new Map(),lifetime=8*60*60*1000,limiter=createLimiter();
app.disable('x-powered-by');app.use(express.json({limit:'32kb'}));
app.use('/api',(req,res,next)=>{res.set('Cache-Control','no-store');if(req.headers.origin&&!['http://localhost:5173','http://127.0.0.1:5173'].includes(req.headers.origin))return res.status(403).json({message:'Solicitud no autorizada.'});next();});
app.get('/api/health',async(req,res)=>{const databases=await checkDatabasesHealth();const healthy=databases.managerai==='up'&&databases.blackboard==='up';res.status(healthy?200:503).json({status:healthy?'ok':'error',databases});});
function token(req){return (req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('managerai_session='))?.split('=')[1];}
function session(req){const key=token(req),s=sessions.get(key);if(s&&s.expiry<=Date.now()){sessions.delete(key);return null;}return s;}
function authorize(req,res,next){const s=session(req);if(!s)return res.status(401).json({message:'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.'});req.session=s;next();}
app.post('/api/login',(req,res)=>{const {code,password}=req.body||{};if(!validCredentials(code,password))return res.status(400).json({message:'Código o contraseña inválidos.'});sessions.delete(token(req));const key=randomBytes(32).toString('hex');sessions.set(key,{expiry:Date.now()+lifetime,conversation:newConversation()});res.cookie('managerai_session',key,{httpOnly:true,sameSite:'strict',maxAge:lifetime,path:'/api'});res.json({authenticated:true});});
app.get('/api/session',(req,res)=>res.json({authenticated:!!session(req)}));
app.get('/api/chat/history',authorize,(req,res)=>res.json({messages:req.session.conversation.messages,busy:req.session.conversation.busy,maxLength:config.message}));
app.post('/api/chat/reset',authorize,(req,res)=>{if(req.session.conversation.busy)return res.status(409).json({message:'Espera a que termine la respuesta.'});req.session.conversation=newConversation();res.json({messages:[]});});
app.post('/api/chat',authorize,async(req,res)=>{const started=performance.now();try{const result=await createReply(req.body?.message,req.session.conversation,limiter,token(req));if(session(req)!==req.session)return res.status(401).json({message:'Tu sesión ha expirado.'});res.json(result);}catch(e){const error=publicError(e);logChatError(error,performance.now()-started);if(session(req)!==req.session)return res.status(401).json({message:'Tu sesión ha expirado.'});res.status(error.status).json({message:error.message});}});
app.use((err,req,res,next)=>{res.status(400).json({message:'Solicitud inválida.'});});
setInterval(()=>{for(const [key,s] of sessions)if(s.expiry<=Date.now())sessions.delete(key);},60000).unref();
app.listen(3001,'127.0.0.1',()=>console.log('ManagerAI Backend: http://localhost:3001'));
