import React,{useEffect,useRef,useState} from 'react';
import Markdown from 'react-markdown';
import {sendMessage,formatTime,loadHistory} from './chatApi.js';
import './chat.css';
function ChatIcon({name}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{name==='back'?<path d="m15 5-7 7 7 7"/>:name==='menu'?<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></g>:<path d="m21 11-9.4 9.4a5 5 0 0 1-7.1-7.1L15 2.8a3.5 3.5 0 0 1 5 5L9.5 18.3a2 2 0 0 1-2.8-2.8l9-9"/>}</svg>;
}
function Bubble({message}){
 return <article className={'chat-message '+message.role}><div className="chat-bubble">{message.role==='assistant'?<Markdown skipHtml disallowedElements={['img','a']} unwrapDisallowed>{message.text}</Markdown>:message.text}</div><time dateTime={message.time}>{formatTime(new Date(message.time))}</time></article>;
}
export default function ChatScreen({onBack,Icon,onExpired}){
 const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(false),[maxLength,setMaxLength]=useState(4000);
 const list=useRef(null),input=useRef(null),request=useRef(null),sequence=useRef(0);
 useEffect(()=>{const controller=new AbortController();let timer;async function refresh(){try{const data=await loadHistory(controller.signal);if(controller.signal.aborted)return;setMessages(data.messages);setMaxLength(data.maxLength);setBusy(data.busy);setReady(true);if(data.busy)timer=setTimeout(refresh,1000);}catch(e){if(controller.signal.aborted)return;if(e.status===401)onExpired();else {setError(e.message);timer=setTimeout(refresh,3000);}}}refresh();return()=>{controller.abort();clearTimeout(timer);request.current?.abort();};},[]);
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;},[messages,busy,error]);
 useEffect(()=>{if(input.current){input.current.style.height='auto';input.current.style.height=Math.min(input.current.scrollHeight,120)+'px';}},[draft]);
 function add(role,text){const item={id:`local-${++sequence.current}`,role,text,time:new Date().toISOString()};setMessages(prev=>[...prev,item]);}
 async function submit(){
  const text=draft.trim();if(!ready||!text||busy||request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError('');add('student',text);setDraft('');
  try{await sendMessage(text,controller.signal);if(!controller.signal.aborted){const data=await loadHistory(controller.signal);setMessages(data.messages);}}
  catch(e){if(!controller.signal.aborted){if(e.status===401){onExpired();return;}setError(e.message==='Failed to fetch'?'No se pudo conectar con el servidor.':e.message);try{const data=await loadHistory(controller.signal);if(!controller.signal.aborted)setMessages(data.messages);}catch{}}}
  finally{if(!controller.signal.aborted){request.current=null;setBusy(false);}}
 }
 return <main className="chat-page"><header className="chat-header"><button type="button" className="chat-icon back" aria-label="Volver a vinculación con Blackboard" onClick={onBack}><ChatIcon name="back"/></button><span className="logo"><Icon name="chat"/></span><div className="chat-brand"><h1>ManagerAI</h1><p>Asistente académico</p></div><button type="button" className="chat-icon menu" aria-label="Opciones (pendiente)" disabled><ChatIcon name="menu"/></button></header><section className="chat-log" ref={list} role="log" aria-label="Conversación" aria-live="polite">{messages.map(message=><Bubble key={message.id} message={message}/>)}{busy&&<p className="chat-status" role="status">ManagerAI está respondiendo…</p>}{error&&<p className="chat-error" role="alert">{error}</p>}</section><footer className="chat-footer"><div className="chat-composer"><textarea ref={input} rows={1} maxLength={maxLength} aria-label="Consulta" placeholder="¿Cuál es tu consulta?" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/><button type="button" className="chat-icon attach" aria-label="Adjuntar archivo (pendiente)" disabled><ChatIcon name="attach"/></button></div></footer></main>;
}
