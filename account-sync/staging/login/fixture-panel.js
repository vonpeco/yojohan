import {createFixtureKeyClient,createFixtureRecordClient} from "./fixture-client-bundle.mjs";
const uiOrigin="https://yojohan-auth-staging.vercel.app";
const workerOrigin="https://yojohan-account-staging.madcapsoru.workers.dev";
const recordId="fixture-encrypted-post-v1",collection="feedPosts";
const $=id=>document.getElementById(id);
export function mountFixturePanel({owner,getAccessToken,request=fetch}){
 if(window.location.origin!==uiOrigin)throw Error("Wrong staging origin");
 let closed=false,busy=false,draft=null,records=null,record=null,loaded=false;
 const buttons=["fixture-check","fixture-prepare","fixture-enroll","fixture-unlock","fixture-refresh","fixture-save","fixture-trash","fixture-restore","fixture-lock"];
 const transport=(url,opts)=>{
  const parsed=new URL(url);
  if(closed||parsed.origin!==uiOrigin||!["/api/keys/fixture","/api/records/fixture"].includes(parsed.pathname)||parsed.search)throw Error("Invalid staging request");
  return request(workerOrigin+parsed.pathname,{...opts,signal:AbortSignal.timeout(15000)});
 };
 const keys=createFixtureKeyClient({origin:uiOrigin,owner,getAccessToken,request:transport});
 const say=s=>{if(!closed)$("fixture-status").textContent=s;};
 const controls=()=>{if(closed)return;for(const id of buttons)$(id).disabled=busy;
  $("fixture-enroll").disabled=busy||!draft||$("fixture-confirm").value.trim()!==draft.recoveryCode;
  $("fixture-save").disabled=busy||!records||!loaded||record?.deletedAt!=null;
  $("fixture-trash").disabled=busy||!records||!loaded||!record||record.deletedAt!==null;
  $("fixture-restore").disabled=busy||!records||!loaded||!record||record.deletedAt===null||!record.restoreRevision;
 };
 const run=async(fn)=>{if(closed||busy)return;busy=true;controls();try{await fn();}catch{if(!closed){loaded=false;say("No se pudo completar la operación. Verificá la conexión y volvé a consultar el estado antes de reintentar.");}}finally{busy=false;controls();}};
 function clearDraft(){draft=null;$("fixture-code").textContent="";$("fixture-confirm").value="";$("fixture-enrollment").hidden=true;}
 function clearRecords(){records?.lock();records=null;record=null;loaded=false;$("fixture-records").hidden=true;$("fixture-current").textContent="";$("fixture-history").replaceChildren();}
 async function load(){
  loaded=false;record=null;
  const active=await records.list(collection),trash=await records.list(collection,{view:"trash"});
  if(closed)return;
  if(active.nextCursor!==null||trash.nextCursor!==null||[...active.records,...trash.records].some(r=>r.id!==recordId))throw Error("Unexpected fixture data");
  const matches=[...active.records,...trash.records];
  if(matches.length>1)throw Error("Duplicate fixture");
  let history=[];
  if(matches.length){const snapshot=await records.history(collection,recordId);if(closed)return;
   record={...snapshot.record,restoreRevision:snapshot.history.find(r=>r.deletedAt===null)?.revision};history=snapshot.history;
  }
  $("fixture-current").textContent=record?"Versión "+record.revision+" · "+(record.deletedAt?"Papelera":"Activa")+" · "+String(record.payload.text):"Todavía no hay un registro de prueba.";
  $("fixture-history").replaceChildren(...history.map(r=>{const li=document.createElement("li");li.textContent="Versión "+r.revision+" · "+String(r.payload.text);return li;}));
  loaded=true;say("Lectura cifrada verificada desde D1.");
 }
 async function unlocked(key){
  if(closed)return;
  clearDraft();$("fixture-recovery").value="";$("fixture-setup").hidden=true;$("fixture-unlock-area").hidden=true;
  records=createFixtureRecordClient({origin:uiOrigin,owner,key,getAccessToken,request:transport});$("fixture-records").hidden=false;
  await load();
 }
 const listeners=[];
 function on(id,event,fn){$(id).addEventListener(event,fn);listeners.push(()=>$(id).removeEventListener(event,fn));}
 on("fixture-check","click",()=>run(async()=>{
  const existing=await keys.read();if(closed)return;
  clearDraft();clearRecords();$("fixture-setup").hidden=existing!==null;$("fixture-unlock-area").hidden=existing===null;
  say(existing===null?"No hay clave de prueba. Podés crear una.":"Clave cifrada encontrada. Recuperala con tu código de prueba.");
 }));
 on("fixture-prepare","click",()=>run(async()=>{const next=await keys.prepare();if(closed)return;draft=next;$("fixture-code").textContent=draft.recoveryCode;$("fixture-enrollment").hidden=false;say("Guardá este código de prueba por separado y volvé a ingresarlo.");}));
 on("fixture-confirm","input",controls);
 on("fixture-enroll","click",()=>run(async()=>{if(!draft||$("fixture-confirm").value.trim()!==draft.recoveryCode)throw Error("Confirm recovery");await unlocked(await keys.enroll({draft,recoveryCodeConfirmed:true}));}));
 on("fixture-unlock","click",()=>run(async()=>{const code=$("fixture-recovery").value.trim();$("fixture-recovery").value="";await unlocked(await keys.unlock(code));}));
 on("fixture-refresh","click",()=>run(load));
 on("fixture-save","click",()=>run(async()=>{if(!loaded||record?.deletedAt!=null)throw Error("Refresh first");const expected=record?.revision??0;const result=await records.save(collection,recordId,expected,{text:"Publicación ficticia · versión "+(expected+1)});if(!result.ok)throw Error("Conflict");await load();}));
 on("fixture-trash","click",()=>run(async()=>{if(!loaded||!record||record.deletedAt!==null)throw Error("Refresh first");if(!window.confirm("Enviar únicamente el registro ficticio a la papelera?"))return;if(!(await records.remove(collection,recordId,record.revision)).ok)throw Error("Conflict");await load();}));
 on("fixture-restore","click",()=>run(async()=>{if(!loaded||!record?.restoreRevision||record.deletedAt===null)throw Error("Refresh first");if(!window.confirm("Recuperar la versión anterior del registro ficticio?"))return;if(!(await records.restore(collection,recordId,record.revision,record.restoreRevision)).ok)throw Error("Conflict");await load();}));
 on("fixture-lock","click",()=>{if(busy)return;clearDraft();clearRecords();$("fixture-setup").hidden=true;$("fixture-unlock-area").hidden=true;$("fixture-recovery").value="";say("Clave bloqueada. Consultá el estado para volver a abrir.");controls();});
 $("fixture-panel").hidden=false;controls();
 return ()=>{closed=true;keys.lock();clearDraft();clearRecords();$("fixture-recovery").value="";$("fixture-setup").hidden=true;$("fixture-unlock-area").hidden=true;$("fixture-panel").hidden=true;$("fixture-status").textContent="";for(const remove of listeners)remove();};
}
