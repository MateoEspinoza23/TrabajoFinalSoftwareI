import {config} from './config.js';
import {ChatError} from './chatErrors.js';
import {addMessage,checkContext} from './conversation.js';
import {generate} from './gemini.js';
import {moderateMessage} from './ai/moderation.js';
import {getAcademicContext} from './db/academicContextRepository.js';
import {getOrCreateActiveConversation,listMessages,saveMessage,updateLastInteractionId} from './db/chatRepository.js';
export function validMessage(message){return typeof message==='string'&&message.trim().length>0&&message.length<=config.message;}
export async function createReply(message,c,limiter,session,provider=generate){if(!validMessage(message))throw new ChatError(400,`Ingresa una consulta válida de hasta ${config.message} caracteres.`,{category:'local_validation'});if(c.busy)throw new ChatError(409,'ManagerAI todavía está generando una respuesta.',{category:'local_busy'});checkContext(c,message);const release=limiter.acquire(session);c.busy=true;addMessage(c,'student',message.trim());try{const result=await provider(message.trim(),c.previous);if(result.id)c.previous=result.id;c.tokens=Math.max(c.tokens,result.tokens||0);addMessage(c,'assistant',result.text);return {reply:result.text,messages:c.messages};}finally{c.busy=false;release();}}

const defaultRepository={getOrCreateActiveConversation,listMessages,saveMessage,updateLastInteractionId};
const topicForCategory={ACADEMIC:'ACADEMICO',SAFETY:'SEGURIDAD',OUT_OF_SCOPE:'FUERA_DE_AMBITO'};

export async function createPersistentReply({
 message,
 idPerfil,
 repository=defaultRepository,
 contextRepository={getAcademicContext},
 busyProfiles=new Set(),
 limiter,
 provider=generate,
}){
 if(!validMessage(message))throw new ChatError(400,`Ingresa una consulta válida de hasta ${config.message} caracteres.`,{category:'local_validation'});
 if(busyProfiles.has(idPerfil))throw new ChatError(409,'ManagerAI todavía está generando una respuesta.',{category:'local_busy'});
 busyProfiles.add(idPerfil);
 let release;
 try{
  const text=message.trim();
  const conversation=await repository.getOrCreateActiveConversation(idPerfil);
  const previousMessages=await repository.listMessages(conversation.id);
  checkContext({messages:previousMessages.map(item=>({text:item.text})),tokens:0},text);
  const moderation=moderateMessage(text);
   const topic=topicForCategory[moderation.category];
   await repository.saveMessage({idConversacion:conversation.id,tema:topic,contenido:text,emisor:'ALUMNO'});
  if(!moderation.allowed){
   await repository.saveMessage({
	idConversacion:conversation.id,
      tema:topic,
	contenido:moderation.reply,
	emisor:'ASISTENTE',
   });
   return {reply:moderation.reply,category:moderation.category,messages:await repository.listMessages(conversation.id)};
  }

  const academicContext=await contextRepository.getAcademicContext(idPerfil);
  release=limiter.acquire(idPerfil);
  const result=await provider({messages:previousMessages,userMessage:text,academicContext});
  await repository.saveMessage({idConversacion:conversation.id,tema:'ACADEMICO',contenido:result.text,emisor:'ASISTENTE'});
  if(result.id)await repository.updateLastInteractionId(conversation.id,result.id);
  return {reply:result.text,category:'ACADEMIC',messages:await repository.listMessages(conversation.id)};
 }finally{
  release?.();
  busyProfiles.delete(idPerfil);
 }
}
