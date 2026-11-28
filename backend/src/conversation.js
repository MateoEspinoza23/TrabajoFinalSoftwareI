import {randomUUID} from 'node:crypto';
import {ChatError} from './chatErrors.js';
import {config} from './config.js';
export function newConversation(){return {id:randomUUID(),previous:null,messages:[],busy:false,tokens:0};}
export function addMessage(c,role,text){const item={id:randomUUID(),role,text,time:new Date().toISOString()};c.messages.push(item);return item;}
export function checkContext(c,message){const estimate=c.messages.reduce((n,m)=>n+Buffer.byteLength(m.text),0)+Buffer.byteLength(message);if(Math.max(estimate,c.tokens)>=config.context)throw new ChatError(409,'La conversación ha alcanzado su límite de contexto. Inicia una nueva sesión para continuar.',{category:'local_context'});}
