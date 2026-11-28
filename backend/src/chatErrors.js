// Never expose raw provider messages, stack traces, request bodies or headers.
export class ChatError extends Error {
  constructor(status, message, diagnostic = {}) {
    super(message);
    this.status = status;
    this.diagnostic = diagnostic;
  }
}

const quotaMessage = 'En este momento he alcanzado temporalmente mi límite de consultas. Por favor, inténtalo nuevamente más tarde.';
const configMessage = 'ManagerAI no está disponible en este momento. Verifica la configuración del servicio y del modelo.';
const timeoutMessage = 'La respuesta está tardando más de lo esperado. Inténtalo nuevamente.';
const connectionMessage = 'No he podido generar una respuesta en este momento. Por favor, verifica tu conexión e inténtalo nuevamente.';
const genericMessage = 'No he podido procesar tu consulta. Por favor, inténtalo nuevamente.';
const knownNames = new Set(['RateLimitError','APIError','ApiError','AuthenticationError','PermissionDeniedError','NotFoundError','BadRequestError','InternalServerError','APIConnectionError','APIConnectionTimeoutError','APIUserAbortError','RequestTimeoutError','TimeoutError','AbortError','TypeError','Error','TemporaryError','PermanentError','ContinuationInterruptedError','GeminiNextGenAPIClientError','GoogleGenAiError','ChatError']);
const networkCodes = new Set(['ENOTFOUND','EAI_AGAIN','ECONNREFUSED','ECONNRESET','ENETUNREACH','EHOSTUNREACH','UND_ERR_SOCKET']);
const timeoutCodes = new Set(['ETIMEDOUT','ESOCKETTIMEDOUT','UND_ERR_CONNECT_TIMEOUT','UND_ERR_HEADERS_TIMEOUT','UND_ERR_BODY_TIMEOUT','DEADLINE_EXCEEDED']);
const categories = new Set(['provider_quota_daily','provider_rate_limit','provider_auth','provider_model','provider_bad_request','provider_timeout','provider_connection','provider_server','provider_unknown','provider_empty','provider_incomplete','missing_api_key','sdk_unavailable','local_daily_limit','local_rate_limit','local_concurrency','local_validation','local_context','local_busy','local_error']);

function chain(error) {
  const pending = [error], seen = new Set(), nodes = [];
  while (pending.length && nodes.length < 20) {
    const node = pending.shift();
    if (!node || typeof node !== 'object' || seen.has(node)) continue;
    seen.add(node); nodes.push(node);
    pending.push(node.cause, node.error, node.response, node.data, node.body);
  }
  return nodes;
}
function httpStatus(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && /^\d{3}$/.test(value))) return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= 400 && n <= 599 ? n : null;
}
function evidence(error) {
  const nodes = chain(error);
  const messages = nodes.map(n => typeof n.message === 'string' ? n.message : '').join('\n');
  const names = nodes.map(n=>n.name).filter(n=>typeof n==='string');
  const codes = nodes.flatMap(n=>[n.code,n.status]).filter(n=>typeof n==='string');
  const statuses = nodes.flatMap(n=>[n.status,n.statusCode,n.httpStatus,n.http_status,n.code]).map(httpStatus).filter(Boolean);
  // Some SDK errors contain an HTTP status only in their message.
  const textStatus = /(?:^|\n)\s*(?:Error:\s*)?(?:HTTP\s*)?([45]\d\d)(?:\s|:|$)/i.exec(messages)?.[1];
  if (textStatus) statuses.push(Number(textStatus));
  return {messages,names,codes,statuses};
}
function classify(error) {
  const {messages,names,codes,statuses}=evidence(error);
  const has = (...items)=>items.some(item=>names.includes(item)||codes.includes(item));
  const name = names.find(n=>knownNames.has(n)&&n!=='Error') || (names.includes('Error')?'Error':'UnknownError');
  const status = statuses[0]??null;
  const make = (publicStatus,message,category,providerStatus=status)=>new ChatError(publicStatus,message,{source:'gemini',category,errorType:name,providerStatus});
  if (statuses.includes(429)||has('RateLimitError','RESOURCE_EXHAUSTED')||/rate limit exceeded|quota exceeded|resource_exhausted/i.test(messages)) {
    return make(429,quotaMessage,/requests per day|daily quota|daily limit|per.day/i.test(messages)?'provider_quota_daily':'provider_rate_limit',429);
  }
  if (statuses.includes(408)||statuses.includes(504)||has('AbortError','TimeoutError','RequestTimeoutError','APIConnectionTimeoutError','APIUserAbortError')||codes.some(c=>timeoutCodes.has(c))||/\b(?:timed out|timeout exceeded|deadline exceeded)\b/i.test(messages)) return make(504,timeoutMessage,'provider_timeout');
  if (statuses.some(s=>s===401||s===403)||has('AuthenticationError','PermissionDeniedError','UNAUTHENTICATED','PERMISSION_DENIED','API_KEY_INVALID')||/api key not valid|invalid api key|api_key_invalid/i.test(messages)) return make(503,configMessage,'provider_auth');
  if (statuses.includes(404)||has('NotFoundError','NOT_FOUND')) return make(503,configMessage,'provider_model');
  if (statuses.includes(400)||statuses.includes(422)||has('BadRequestError','INVALID_ARGUMENT')) return make(503,configMessage,'provider_bad_request');
  if (has('APIConnectionError')||codes.some(c=>networkCodes.has(c))||/fetch failed|network error|connection (?:failed|error|reset|refused)/i.test(messages)) return make(503,connectionMessage,'provider_connection');
  if (statuses.some(s=>s>=500)||has('InternalServerError','UNAVAILABLE','INTERNAL')) return make(502,genericMessage,'provider_server');
  return make(502,genericMessage,'provider_unknown');
}

export function publicError(error) {
  return error instanceof ChatError ? error : classify(error);
}

// Diagnostic data are constructed from a fixed vocabulary and validated numbers.
// Do not pass the raw exception to console.warn (it can contain secrets).
export function logChatError(error, elapsedMs, write = line=>console.warn(line)) {
  const normalized = publicError(error);
  const d = normalized.diagnostic;
  const entry = {
    event: 'chat_error',
    source: d.source==='gemini'?'gemini':'managerai',
    category: categories.has(d.category)?d.category:'local_error',
    errorType: knownNames.has(d.errorType)?d.errorType:(d.errorType==='UnknownError'?'UnknownError':'ChatError'),
    providerStatus: httpStatus(d.providerStatus),
    httpStatus: httpStatus(normalized.status),
    elapsedMs: Number.isFinite(elapsedMs)?Math.max(0,Math.round(elapsedMs)):null,
  };
  write('[ManagerAI] '+JSON.stringify(entry));
  return entry;
}
