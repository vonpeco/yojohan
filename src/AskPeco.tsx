import {useEffect,useState} from "react";
import { AskIcon } from "./NavigationIcons";
import AskInbox from "./AskInbox";
import {useGoogleAccount} from "./GoogleAccount";
import avatar from "../avatar.png";
import "./anime-feed.css";

const answerDateOptions = { day: "numeric", month: "short", year: "numeric" } as const;
import "./ask-public.css";
type Answer={id:string;question:string;answer:string;answered_at:string};
export default function AskPeco({api,slug}:{api:string;slug:string}){
 const endpoint=api+"/api/ask?slug="+encodeURIComponent(slug);
 const account=useGoogleAccount(),[refreshVersion,setRefreshVersion]=useState(0);
 const [accepting,setAccepting]=useState(false),[answers,setAnswers]=useState<Answer[]>([]),[question,setQuestion]=useState(""),[website,setWebsite]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true);
 useEffect(()=>{let active=true;fetch(endpoint).then(async r=>{if(!r.ok)throw Error();return r.json()}).then(d=>{if(active){setAccepting(d.accepting===true);setAnswers(d.questions??[])}}).catch(()=>{if(active)setMessage("Ask Peco no está disponible por el momento.")}).finally(()=>{if(active)setLoading(false)});return()=>{active=false}},[endpoint,refreshVersion]);
 return <section className="feed-shell ask-public"><header className="public-section-heading"><div><h2>Ask Peco</h2><p>Preguntame lo que quieras</p></div><AskIcon size={22} aria-hidden="true"/></header><form className="ask-compose" onSubmit={async e=>{e.preventDefault();if(busy||!accepting||!question.trim())return;setBusy(true);setMessage("");try{const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"submit",question,website})});const d=await r.json();if(!r.ok)throw Error(d.error);setQuestion("");setMessage("Pregunta enviada ♡")}catch(e){setMessage(e instanceof Error?e.message:"No se pudo enviar la pregunta.")}finally{setBusy(false)}}}>
   {accepting?<><textarea aria-label="Pregunta anónima" placeholder="Escribí tu pregunta anónima" value={question} onChange={e=>setQuestion(e.target.value)} maxLength={1000} required/><div hidden><input tabIndex={-1} autoComplete="off" value={website} onChange={e=>setWebsite(e.target.value)}/></div><div className="ask-compose-toolbar"><small>{question.length}/1000 · No necesitás registrarte.</small><button className="ask-compose-send" disabled={busy||!question.trim()}>{busy?"Enviando":"Enviar pregunta"}</button></div></>:<p>{loading?"Cargando…":"Las preguntas están cerradas por el momento."}</p>}<p className="ask-compose-status" role="status">{message}</p>
  </form>
  {account.snapshot&&account.verified&&<AskInbox api={api} slug={slug} syncCode="" accountMode onUpdated={()=>setRefreshVersion(v=>v+1)}/>}
  <h3>Preguntas respondidas</h3>
  {answers.map(answer => (
   <article className="ask-answer" key={answer.id}>
    <div className="ask-question">
     <small>Anónimo</small>
     <h4>{answer.question}</h4>
    </div>
    <div className="ask-answer-author">
     <img className="feed-avatar" src={avatar} alt="" loading="lazy"/>
     <div className="feed-post-content">
      <div className="feed-byline">
       <strong>vonpeco</strong>
       <time dateTime={answer.answered_at}>{new Date(answer.answered_at).toLocaleDateString("es-AR", answerDateOptions)}</time>
      </div>
      <p className="feed-text">{answer.answer}</p>
     </div>
    </div>
   </article>
  ))}
  {!answers.length && !loading && <p className="feed-empty">Todavía no hay respuestas publicadas.</p>}
 </section>;
}
