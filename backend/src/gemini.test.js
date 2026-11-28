import {test} from 'node:test';
import assert from 'node:assert/strict';
import {interactionOptions,requestInteraction,extractReply} from './gemini.js';
import {createReply} from './chat.js';
import {newConversation} from './conversation.js';
import {createLimiter} from './rateLimit.js';

test('Las opciones de Interactions deshabilitan reintentos por solicitud',()=>{
  assert.deepEqual(interactionOptions(),{timeout_ms:60000,retries:{strategy:'none'}});
});
test('Se envían opciones en el segundo argumento y se desactiva continuación automática',async()=>{
  let calls=0;
  const client={interactions:{create:async(params,options)=>{
    calls++;assert.equal(params.previous_interaction_id,'anterior');assert.equal(params.automatic_continuation,false);assert.equal(params.generation_config.max_output_tokens,2048);assert.equal(params.generation_config.thinking_level,'low');assert.deepEqual(options,interactionOptions());return {status:'completed',id:'nuevo',output_text:'Respuesta'};
  }}};
  assert.equal((await requestInteraction(client,'Hola','anterior')).id,'nuevo');assert.equal(calls,1);
});
test('Fallo 429 en proveedor: un intento, sin fallback, conserva contexto y libera sesión',async()=>{
  const c=newConversation();c.previous='anterior';const limiter=createLimiter();let calls=0;
  const client={interactions:{create:async()=>{calls++;throw Object.assign(new Error('429 Rate limit exceeded (20 requests per day)'),{name:'RateLimitError',status:429});}}};
  await assert.rejects(createReply('Hola',c,limiter,'a',(m,p)=>requestInteraction(client,m,p)),e=>e.status===429&&e.diagnostic.category==='provider_quota_daily');
  assert.equal(calls,1);assert.equal(c.busy,false);assert.equal(c.previous,'anterior');assert.deepEqual(c.messages.map(x=>x.role),['student']);
  // An explicit new request after an error can succeed without changing context silently.
  await createReply('Nueva consulta',c,limiter,'a',async(m,p)=>{assert.equal(p,'anterior');return {id:'nuevo',text:'Respuesta'};});assert.equal(c.previous,'nuevo');
});
test('Timeout del SDK se convierte en 504 sin reintentos de ManagerAI',async()=>{
  let calls=0;const client={interactions:{create:async()=>{calls++;throw {name:'APIConnectionTimeoutError'};}}};
  await assert.rejects(requestInteraction(client,'Hola'),e=>e.status===504);assert.equal(calls,1);
});

test('Si Gemini requiere continuación, conserva el texto parcial sin generar otra solicitud ni avanzar contexto',()=>{
  const result=extractReply({status:'requires_continuation',id:'parcial',output_text:'Texto parcial'});assert.equal(result.id,null);assert.match(result.text,/Texto parcial/);assert.match(result.text,/incompleta/);
});
