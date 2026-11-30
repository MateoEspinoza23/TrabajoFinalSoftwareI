import {config} from './config.js';
import {SYSTEM_INSTRUCTIONS} from './systemInstructions.js';
import {getToolDeclarations} from './ai/toolsRegistry.js';
import {ChatError,publicError} from './chatErrors.js';

function normalizeRequest(input) {
  if (typeof input === 'string') return {messages: [], userMessage: input, academicContext: {linked: false}};
  return {
    messages: Array.isArray(input?.messages) ? input.messages : [],
    userMessage: typeof input?.userMessage === 'string' ? input.userMessage : '',
    academicContext: input?.academicContext ?? {linked: false},
  };
}

function contextInstruction(academicContext) {
  return `${SYSTEM_INSTRUCTIONS}\n\nContexto académico auténtico del usuario actual (JSON; puede estar vacío o no vinculado):\n${JSON.stringify(academicContext)}`;
}

export function generateContentParams(input) {
  const {messages, userMessage, academicContext} = normalizeRequest(input);
  const contents = messages
    .filter(message => message?.role === 'student' || message?.role === 'assistant')
    .map(message => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{text: String(message.text ?? '')}],
    }));
  contents.push({role: 'user', parts: [{text: userMessage}]});

  const tools = getToolDeclarations();
  return {
    model: config.model,
    contents,
    config: {
      systemInstruction: contextInstruction(academicContext),
      maxOutputTokens: config.output,
      thinkingConfig: {thinkingLevel: 'LOW'},
      automaticFunctionCalling: {disable: true},
      ...(tools.length ? {tools} : {}),
    },
  };
}

function responseText(response) {
  if (typeof response?.text === 'string') return response.text.trim();
  const parts = response?.candidates?.[0]?.content?.parts;
  return Array.isArray(parts) ? parts.map(part => part.text || '').join('').trim() : '';
}

export function extractGenerateContentReply(response) {
  const text = responseText(response);
  if (!text) {
    throw new ChatError(502, 'No he podido generar una respuesta para esta consulta. Intenta reformularla.', {source: 'gemini', category: 'provider_empty'});
  }
  const usage = response.usageMetadata || {};
  const tokens = usage.totalTokenCount ?? ((usage.promptTokenCount || 0) + (usage.candidatesTokenCount || 0));
  return {text, id: response.responseId || null, tokens};
}

export async function requestGenerateContent(client, input) {
  try {
    const response = await client.models.generateContent(generateContentParams(input));
    return extractGenerateContentReply(response);
  } catch (error) {
    throw publicError(error);
  }
}

let client;
async function getClient() {
  if (client) return client;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ChatError(503, 'ManagerAI no está disponible en este momento. Verifica la configuración del servicio.', {source: 'managerai', category: 'missing_api_key'});
  }
  let GoogleGenAI;
  try {
    ({GoogleGenAI} = await import('@google/genai'));
  } catch {
    throw new ChatError(503, 'ManagerAI no está disponible en este momento. Verifica la configuración del servicio.', {category: 'sdk_unavailable'});
  }
  try {
    client = new GoogleGenAI({
      apiKey,
      vertexai: false,
      httpOptions: {timeout: config.timeout, retryOptions: {attempts: 1}},
    });
    return client;
  } catch (error) {
    throw publicError(error);
  }
}

export async function generate(input) {
  return requestGenerateContent(await getClient(), input);
}
