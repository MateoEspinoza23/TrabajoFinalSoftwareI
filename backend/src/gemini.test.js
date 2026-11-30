import {test} from 'node:test';
import assert from 'node:assert/strict';
import {extractGenerateContentReply,generateContentParams,requestGenerateContent} from './gemini.js';
import {clearToolsForTests,registerTool} from './ai/toolsRegistry.js';

test('GenerateContent params carry complete prior turns and academic system context',()=>{
  const params=generateContentParams({
    messages:[{role:'student',text:'Consulta'}, {role:'assistant',text:'Respuesta'}],
    userMessage:'Seguimiento',
    academicContext:{linked:false},
  });
  assert.equal(params.contents.length,3);
  assert.deepEqual(params.contents.map(content=>content.role),['user','model','user']);
  assert.equal(params.config.automaticFunctionCalling.disable,true);
  assert.match(params.config.systemInstruction,/Universidad de Lima/);
  assert.match(params.config.systemInstruction,/"linked":false/);
  assert.equal(params.config.maxOutputTokens,2048);
});

test('GenerateContent params include registered tool declarations for future sprints',()=>{
  clearToolsForTests();
  registerTool({name:'lookupCourse',description:'Lookup a course',parameters:{type:'OBJECT',properties:{}},execute:async()=>({})});
  try{
    const params=generateContentParams({userMessage:'consulta',academicContext:{linked:true}});
    assert.deepEqual(params.config.tools,[{functionDeclarations:[{name:'lookupCourse',description:'Lookup a course',parameters:{type:'OBJECT',properties:{}}}]}]);
  }finally{clearToolsForTests();}
});

test('requestGenerateContent calls the injected @google/genai models API',async()=>{
  let request;
  const client={models:{generateContent:async params=>{request=params;return {text:'Respuesta',responseId:'response-1',usageMetadata:{totalTokenCount:13}};}}};
  assert.deepEqual(await requestGenerateContent(client,{messages:[],userMessage:'Hola',academicContext:{linked:false}}),{text:'Respuesta',id:'response-1',tokens:13});
  assert.equal(request.model,'models/gemini-4-hydrogen');
  assert.equal(request.contents.at(-1).parts[0].text,'Hola');
});

test('extracts response candidate text when response.text is unavailable',()=>{
  assert.deepEqual(extractGenerateContentReply({candidates:[{content:{parts:[{text:'Parte 1'}, {text:' parte 2'}]}}]}),{text:'Parte 1 parte 2',id:null,tokens:0});
});

test('maps provider quota, timeout and invalid API key without exposing provider details',async()=>{
  for(const [failure,status] of [
    [Object.assign(new Error('private quota detail'),{name:'RateLimitError',status:429}),429],
    [{name:'APIConnectionTimeoutError'},504],
    [{status:400,message:'API key not valid secret'},503],
  ]){
    const client={models:{generateContent:async()=>{throw failure;}}};
    await assert.rejects(requestGenerateContent(client,{userMessage:'consulta'}),error=>error.status===status&&!error.message.includes('secret')&&!error.message.includes('private'));
  }
});
