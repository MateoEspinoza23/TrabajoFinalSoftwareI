import {config} from './config.js';
import {ChatError} from './chatErrors.js';
import {addMessage,checkContext} from './conversation.js';
import {generate} from './gemini.js';
export function validMessage(message){return typeof message==='string'&&message.trim().length>0&&message.length<=config.message;}
export async function createReply(message,c,limiter,session,provider=generate){if(!validMessage(message))throw new ChatError(400,`Ingresa una consulta válida de hasta ${config.message} caracteres.`,{category:'local_validation'});if(c.busy)throw new ChatError(409,'ManagerAI todavía está generando una respuesta.',{category:'local_busy'});checkContext(c,message);const release=limiter.acquire(session);c.busy=true;addMessage(c,'student',message.trim());try{const result=await provider(message.trim(),c.previous);if(result.id)c.previous=result.id;c.tokens=Math.max(c.tokens,result.tokens||0);addMessage(c,'assistant',result.text);return {reply:result.text,messages:c.messages};}finally{c.busy=false;release();}}
