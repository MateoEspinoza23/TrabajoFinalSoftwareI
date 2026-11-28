import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ChatError,publicError,logChatError} from './chatErrors.js';
import {createLimiter} from './rateLimit.js';

const quota = 'En este momento he alcanzado temporalmente mi límite de consultas. Por favor, inténtalo nuevamente más tarde.';
function rateError(){return Object.assign(new Error('429 Rate limit exceeded for model gemini-4-hydrogen (limit: 20 requests per day on Free Tier). Please retry in 10h31m54s.'),{name:'RateLimitError',status:429});}

test('Reproduce el RateLimitError observado: cuota diaria y HTTP 429',()=>{
  const e=publicError(rateError());assert.equal(e.status,429);assert.equal(e.message,quota);assert.equal(e.diagnostic.category,'provider_quota_daily');
});
test('Reconoce RateLimitError por nombre aun sin status',()=>{
  assert.equal(publicError({name:'RateLimitError'}).status,429);
});
test('Reconoce 429 dentro de una excepción envuelta, incluso con status externo 502',()=>{
  const e=publicError({status:502,cause:{response:{status:429}}});assert.equal(e.status,429);assert.equal(e.diagnostic.providerStatus,429);
});
test('Reconoce códigos numéricos, textuales y RESOURCE_EXHAUSTED',()=>{
  for(const x of [{statusCode:'429'},{code:429},{error:{status:'RESOURCE_EXHAUSTED'}},new Error('429 Rate limit exceeded')])assert.equal(publicError(x).message,quota);
});
test('Clasifica timeout del SDK antes de errores de conexión',()=>{
  for(const x of [{name:'APIConnectionTimeoutError'},{name:'RequestTimeoutError'},{name:'TimeoutError'},{name:'AbortError'},{cause:{code:'ETIMEDOUT'}},{status:504}])assert.equal(publicError(x).status,504);
});
test('Distingue fallos de red, autenticación, modelo y parámetros',()=>{
  for(const [x,category] of [[{name:'APIConnectionError'},'provider_connection'],[new TypeError('fetch failed'),'provider_connection'],[{cause:{code:'ENOTFOUND'}},'provider_connection'],[{status:401},'provider_auth'],[{status:403},'provider_auth'],[{status:400,message:'API key not valid'},'provider_auth'],[{status:404},'provider_model'],[{status:400},'provider_bad_request']]){
    const e=publicError(x);assert.equal(e.status,503);assert.equal(e.diagnostic.category,category);
  }
});
test('Errores internos y desconocidos conservan mensaje genérico',()=>{
  assert.equal(publicError({status:503}).diagnostic.category,'provider_server');assert.equal(publicError(new Error('desconocido')).status,502);
});
test('Logs seguros: no muestran contenido, secretos, cabeceras ni stack',()=>{
  const secret='CLAVE-DE-PRUEBA-PRIVADA';const lines=[];
  const e=Object.assign(rateError(),{message:rateError().message+' '+secret,headers:{authorization:secret},stack:secret,body:{input:secret}});
  const entry=logChatError(e,123.7,line=>lines.push(line));
  assert.deepEqual(entry,{event:'chat_error',source:'gemini',category:'provider_quota_daily',errorType:'RateLimitError',providerStatus:429,httpStatus:429,elapsedMs:124});
  assert.ok(!lines[0].includes(secret));assert.ok(!lines[0].includes('Please retry'));assert.ok(!lines[0].includes('gemini-4-hydrogen'));
});
test('El nombre desconocido no se copia a logs',()=>{
  const lines=[];logChatError({name:'secret key',message:'secret message'},4,line=>lines.push(line));assert.ok(!lines[0].includes('secret'));
});
test('Distingue límite local diario, frecuencia y concurrencia del error remoto',()=>{
  const l=createLimiter({daily:2,sessionRPM:1,globalRPM:2,concurrency:1},()=>0);
  const release=l.acquire('a');assert.throws(()=>l.acquire('b'),e=>e.diagnostic.category==='local_concurrency');release();
  assert.throws(()=>l.acquire('a'),e=>e.diagnostic.category==='local_rate_limit');l.acquire('b')();
  assert.throws(()=>l.acquire('c'),e=>{const record=logChatError(e,0,()=>{});return record.category==='local_daily_limit'&&record.source==='managerai'&&record.providerStatus===null;});
});
test('Causas circulares no bloquean la clasificación',()=>{const e=new Error('fallo');e.cause=e;assert.equal(publicError(e).status,502);});
test('Errores públicos internos no se convierten en errores de proveedor',()=>{const e=new ChatError(409,'error local');assert.equal(publicError(e),e);});
