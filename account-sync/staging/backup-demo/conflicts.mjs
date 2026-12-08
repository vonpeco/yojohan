// Isolated, synthetic conflict comparison; uses the actual encrypted review engine.
import {createAccountKey} from "../record-crypto.mjs";
import {createOfflineOutbox} from "../offline-outbox.mjs";
import {createConflictReview} from "../conflict-resolution.mjs";
const $=id=>document.getElementById(id);
async function setup(){
 const owner="00000000-0000-4000-8000-000000000004",{key}=await createAccountKey(owner);
 const rows=new Map(),archive=[];
 const storage={
  async list(o){return [...rows.values()].filter(r=>r.owner===o).map(r=>structuredClone(r));},
  async add(r){rows.set(r.id,structuredClone(r));},
  async remove(o,id){if(rows.get(id)?.owner===o)rows.delete(id);},
  async resolve(o,id,old,archiveId,replacement){
   const row=rows.get(id);
   if(!row||row.owner!==o||JSON.stringify(row.envelope)!==JSON.stringify(old))return false;
   archive.push({owner:o,id,archiveId,envelope:structuredClone(old)});
   if(replacement)rows.set(id,{owner:o,id,envelope:structuredClone(replacement)});else rows.delete(id);
   return true;
  },
  async resolved(o){return archive.filter(r=>r.owner===o).map(r=>structuredClone(r));}
 };
 let revision=2,deletedAt=null,snapshot=null,decision=null,busy=false;
 const client={async history(){return {record:{id:"example-post",revision,deletedAt,payload:{text:"Edición de prueba desde la PC · versión "+revision}}};}};
 const outbox=createOfflineOutbox({owner,key,storage,client}),review=createConflictReview({owner,key,storage,client});
 const buttons=["conflict-new","conflict-refresh","conflict-advance","conflict-delete","conflict-remote","conflict-local","conflict-confirm","conflict-cancel"];
 const status=text=>{$("conflict-status").textContent=text;};
 function controls(){
  for(const id of buttons)$(id).disabled=busy;
  $("conflict-new").disabled=busy||snapshot!==null;
  for(const id of ["conflict-refresh","conflict-advance","conflict-delete","conflict-remote"])$(id).disabled=busy||!snapshot;
  $("conflict-local").disabled=busy||!snapshot?.canRetry;
  $("conflict-confirm").disabled=busy||!decision;
  $("conflict-cancel").disabled=busy||!decision;
 }
 function resetDecision(){decision=null;$("conflict-confirmation").hidden=true;}
 function show(value){
  snapshot=value;resetDecision();$("conflict-comparison").hidden=!value;
  $("conflict-local-text").textContent=value?.local.payload?.text??"";
  $("conflict-local-version").textContent=value?"Basada en versión "+value.local.expectedRevision:"";
  $("conflict-remote-text").textContent=value?.remote.payload.text??"";
  $("conflict-remote-version").textContent=value?"Versión "+value.remote.revision+(value.remote.deletedAt?" · En papelera":""):"";
 }
 async function run(fn){
  if(busy)return;busy=true;controls();
  try{await fn();}catch{status("No se completó la operación. La edición pendiente se conserva.");}
  finally{busy=false;controls();}
 }
 $("conflict-new").addEventListener("click",()=>run(async()=>{
  const pending=await outbox.pending();
  if(pending.length)throw Error("Pending operation already exists");
  revision=2;deletedAt=null;
  const {id}=await outbox.enqueue({action:"save",collection:"feedPosts",recordId:"example-post",expectedRevision:1,payload:{text:"Edición de prueba desde el celular"}});
  show(await review.review(id));status("Compará las versiones antes de elegir.");
 }));
 $("conflict-refresh").addEventListener("click",()=>run(async()=>{show(await review.review(snapshot.id));status("Versiones actualizadas.");}));
 $("conflict-advance").addEventListener("click",()=>{if(!busy){revision++;status("La nube recibió otra edición. Actualizá la comparación.");}});
 $("conflict-delete").addEventListener("click",()=>run(async()=>{revision++;deletedAt=new Date().toISOString();show(await review.review(snapshot.id));status("El registro está en papelera. Recuperalo antes de reenviar la edición local.");}));
 for(const [id,choice] of [["conflict-remote","keepRemote"],["conflict-local","retryLocal"]])$(id).addEventListener("click",()=>{
  if(busy||!snapshot)return;decision=choice;$("conflict-confirmation").hidden=false;
  $("conflict-explanation").textContent=choice==="keepRemote"?"Conservar la nube y archivar la edición local cifrada.":"Archivar la edición original y preparar el reenvío sobre la versión revisada. No se envía todavía.";
  controls();
 });
 $("conflict-cancel").addEventListener("click",()=>{resetDecision();controls();status("Decisión cancelada.");});
 $("conflict-confirm").addEventListener("click",()=>run(async()=>{
  const result=await review.resolve({id:snapshot.id,reviewToken:snapshot.reviewToken,reviewedRevision:snapshot.remote.revision,decision,confirmed:true});
  resetDecision();
  if(!result.ok){status(result.stale?"La versión cambió. Actualizá la comparación antes de decidir.":"Otra pestaña está sincronizando. Reintentá.");return;}
  const archived=await review.archived();
  $("conflict-archive").textContent=archived.length+" ediciones originales archivadas.";
  show(null);
  status(result.requeued?"Edición local preparada para reenviar. Original archivado.":"Versión de la nube conservada. Edición local archivada.");
  // Keep the requeued operation visible as pending; reset only by reloading the demo.
  if(result.requeued)$("conflict-new").hidden=true;
 }));
 controls();
}
setup().catch(()=>{$("conflict-status").textContent="Comparación no disponible.";});
