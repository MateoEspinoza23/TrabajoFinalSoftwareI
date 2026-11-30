import {useEffect,useRef,useState} from 'react';
import Markdown from 'react-markdown';
import {sendMessage,formatTime,loadHistory,resetChat} from './chatApi.js';
import './chat.css';
function ChatIcon({name}){
 return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{name==='back'?<path d="m15 5-7 7 7 7"/>:name==='menu'?<g fill="currentColor" stroke="none"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></g>:<path d="m21 11-9.4 9.4a5 5 0 0 1-7.1-7.1L15 2.8a3.5 3.5 0 0 1 5 5L9.5 18.3a2 2 0 0 1-2.8-2.8l9-9"/>}</svg>;
}
function Bubble({message}){
 return <article className={'chat-message '+message.role}><div className="chat-bubble">{message.role==='assistant'?<Markdown skipHtml disallowedElements={['img','a']} unwrapDisallowed>{message.text}</Markdown>:message.text}</div><time dateTime={message.time}>{formatTime(new Date(message.time))}</time></article>;
}
export default function ChatScreen({onBack,Icon,onExpired,user,onLink,onLogout,successMessage}){
 const [messages,setMessages]=useState([]),[draft,setDraft]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[ready,setReady]=useState(false),[maxLength,setMaxLength]=useState(4000),[menuOpen,setMenuOpen]=useState(false);
 const list=useRef(null),input=useRef(null),request=useRef(null),menu=useRef(null),sequence=useRef(0);
 useEffect(()=>{const controller=new AbortController();let timer;async function refresh(){try{const data=await loadHistory(controller.signal);if(controller.signal.aborted)return;setMessages(data.messages);setMaxLength(data.maxLength);setBusy(data.busy);setReady(true);if(data.busy)timer=setTimeout(refresh,1000);}catch(e){if(controller.signal.aborted)return;if(e.status===401)onExpired();else {setError(e.message);timer=setTimeout(refresh,3000);}}}refresh();return()=>{controller.abort();clearTimeout(timer);request.current?.abort();};},[onExpired]);
 useEffect(()=>{if(list.current)list.current.scrollTop=list.current.scrollHeight;},[messages,busy,error]);
 useEffect(()=>{if(input.current){input.current.style.height='auto';input.current.style.height=Math.min(input.current.scrollHeight,120)+'px';}},[draft]);
 useEffect(()=>{if(!menuOpen)return;const closeOnOutside=event=>{if(!menu.current?.contains(event.target))setMenuOpen(false);};const closeOnEscape=event=>{if(event.key==='Escape')setMenuOpen(false);};document.addEventListener('pointerdown',closeOnOutside);document.addEventListener('keydown',closeOnEscape);return()=>{document.removeEventListener('pointerdown',closeOnOutside);document.removeEventListener('keydown',closeOnEscape);};},[menuOpen]);
 function add(role,text){const item={id:`local-${++sequence.current}`,role,text,time:new Date().toISOString()};setMessages(prev=>[...prev,item]);}
 async function submit(){
  const text=draft.trim();if(!ready||!text||busy||request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError('');add('student',text);setDraft('');
  try{await sendMessage(text,controller.signal);if(!controller.signal.aborted){const data=await loadHistory(controller.signal);setMessages(data.messages);}}
    catch(e){if(!controller.signal.aborted){if(e.status===401){onExpired();return;}setError(e.message==='Failed to fetch'?'No se pudo conectar con el servidor.':e.message);try{const data=await loadHistory(controller.signal);if(!controller.signal.aborted)setMessages(data.messages);}catch(historyError){if(historyError.status===401)onExpired();}}}
  finally{if(!controller.signal.aborted){request.current=null;setBusy(false);}}
 }
 async function startNewConversation(){
  setMenuOpen(false);if(busy)return;setBusy(true);setError('');
  try{const data=await resetChat();setMessages(data.messages);setDraft('');}
  catch(e){if(e.status===401)onExpired();else setError(e.message);}
  finally{setBusy(false);}
 }
 const student=user?.rol==='ALUMNO',linked=student&&user.vinculadoBlackboard===true;
 return <main className="chat-page">
  <header className="chat-header">
   <button type="button" className="chat-icon back" aria-label="Volver a vinculación con Blackboard" onClick={onBack}><ChatIcon name="back"/></button>
   <span className="logo"><Icon name="chat"/></span>
   <div className="chat-brand"><h1>ManagerAI</h1><p className="chat-user-name" title={user?.nombre}>{user?.nombre||'Asistente académico'}</p><p className={'chat-link-status '+(linked?'linked':'')}>{student?(linked?'Blackboard vinculado':'Versión limitada'):'Cuenta de Bienestar'}</p></div>
   <div className="chat-menu-wrap" ref={menu}>
    <button type="button" className="chat-icon menu" aria-label="Abrir menú de conversación" aria-haspopup="menu" aria-expanded={menuOpen} onClick={()=>setMenuOpen(open=>!open)}><ChatIcon name="menu"/></button>
    {menuOpen&&<div className="chat-menu" role="menu" aria-label="Opciones de conversación">
     <button type="button" role="menuitem" disabled={busy} onClick={startNewConversation}>Nueva conversación</button>
     {student&&!linked&&<button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);onLink();}}>Vincular Blackboard</button>}
     <button type="button" role="menuitem" onClick={()=>{setMenuOpen(false);onLogout();}}>Cerrar sesión</button>
    </div>}
   </div>
  </header>
  <section className="chat-log" ref={list} role="log" aria-label="Conversación" aria-live="polite">
   {successMessage&&<p className="chat-success" role="status">{successMessage}</p>}
   {messages.map(message=><Bubble key={message.id} message={message}/>)}
   {busy&&<p className="chat-status" role="status">ManagerAI está respondiendo…</p>}
   {error&&<p className="chat-error" role="alert">{error}</p>}
  </section>
  <footer className="chat-footer"><div className="chat-composer"><textarea ref={input} rows={1} maxLength={maxLength} aria-label="Consulta" placeholder="¿Cuál es tu consulta?" value={draft} onChange={e=>setDraft(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();submit();}}}/><button type="button" className="chat-icon attach" aria-label="Adjuntar archivo (pendiente)" disabled><ChatIcon name="attach"/></button></div></footer>
 </main>;
}
