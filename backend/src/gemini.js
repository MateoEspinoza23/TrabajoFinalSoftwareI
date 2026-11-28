import {config} from './config.js';
import {SYSTEM_INSTRUCTIONS} from './systemInstructions.js';
import {ChatError,publicError} from './chatErrors.js';

export function interactionParams(message,previous){
  return {model:config.model,input:message,system_instruction:SYSTEM_INSTRUCTIONS,
    generation_config:{max_output_tokens:config.output,thinking_level:'low'},
    store:true,stream:false,automatic_continuation:false,
    ...(previous?{previous_interaction_id:previous}:{})};
}

// SDK 3.6.1: Interactions accepts request options as the second argument.
// Client-level httpOptions.retryOptions alone is not forwarded by this wrapper.
export function interactionOptions(){
  return {timeout_ms:config.timeout,retries:{strategy:'none'}};
}

export function extractReply(result){
  const text=typeof result?.output_text==='string'?result.output_text.trim():'';
  if(!text)throw new ChatError(502,'No he podido generar una respuesta para esta consulta. Intenta reformularla.',{source:'gemini',category:'provider_empty'});
  if(!['completed','incomplete','requires_continuation'].includes(result.status))throw new ChatError(502,'No he podido completar la respuesta. Inténtalo nuevamente.',{source:'gemini',category:'provider_incomplete'});
  return {text:result.status!=='completed'?text+'\n\n*La respuesta alcanzó su límite de extensión o quedó incompleta. Puedes solicitar una explicación más específica.*':text,id:result.status==='completed'?result.id:null,tokens:result.usage?.total_input_tokens??0};
}

// Exposed for tests with a controlled substitute, never a production fallback.
export async function requestInteraction(client,message,previous){
  try {
    return extractReply(await client.interactions.create(interactionParams(message,previous),interactionOptions()));
  } catch(error){
    throw publicError(error);
  }
}

let client;
export async function generate(message,previous){
  const apiKey=process.env.GEMINI_API_KEY?.trim();
  if(!apiKey)throw new ChatError(503,'ManagerAI no está disponible en este momento. Verifica la configuración del servicio.',{source:'managerai',category:'missing_api_key'});
  if(!client){
    let GoogleGenAI;
    try {({GoogleGenAI}=await import('@google/genai'));}
    catch {throw new ChatError(503,'ManagerAI no está disponible en este momento. Verifica la configuración del servicio.',{category:'sdk_unavailable'});}
    // Preserve the configured API version and model from v0.4.0.
    try {client=new GoogleGenAI({apiKey,vertexai:false,apiVersion:'v1beta',httpOptions:{timeout:config.timeout,retryOptions:{attempts:1}}});}
    catch(error){throw publicError(error);}
  }
  return requestInteraction(client,message,previous);
}
