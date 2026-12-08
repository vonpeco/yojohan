// Browser-only demonstration of the actual record client. Synthetic encrypted
// rows and a local fake HTTP transport; no network, persistent data or real account.
import {createAccountKey,encryptRecord} from "../record-crypto.mjs";
import {createFixtureRecordClient} from "../record-client.mjs";
const owner="00000000-0000-4000-8000-000000000001",origin="https://yojohan-auth-staging.vercel.app";
const categories={Feed:"feedPosts",Stacks:"stacks",Challenges:"challenges"};
const initial=[
 ["feed-demo","Feed","Publicación de prueba",["Texto original","Texto actualizado"],false],
 ["stack-demo","Stacks","Lista de prueba",["Lista original: 3 animes","Lista ampliada: 5 animes","Lista ampliada: 5 animes"],true],
 ["challenge-demo","Challenges","Challenge de prueba",["2 consignas completadas","4 consignas completadas"],false]
];
async function fixture(){
 const {key}=await createAccountKey(owner),rows=new Map();
 for(const [id,category,title,texts,deleted] of initial){
  const collection=categories[category],versions=[];
  for(let i=0;i<texts.length;i++){
   const now=new Date().toISOString();
   versions.push({record_id:id,revision:i+1,payload:JSON.stringify(await encryptRecord(key,owner,collection,id,{title,text:texts[i]})),updated_at:now,deleted_at:deleted&&i===texts.length-1?now:null});
  }
  rows.set(collection+":"+id,{collection,versions});
 }
 const request=async(url,opts)=>{
  if(url!==origin+"/api/records/fixture"||opts.method!=="POST"||opts.headers.Authorization!=="Bearer demo.fixture.token")return Response.json({}, {status:403});
  const b=JSON.parse(opts.body),r=rows.get(b.collection+":"+b.recordId);
  if(b.action==="list"){
   const all=[...rows.values()].filter(x=>x.collection===b.collection).map(x=>x.versions.at(-1)).filter(x=>(x.deleted_at!==null)===(b.view==="trash")&&(b.after===null||x.record_id>b.after)).sort((a,b)=>a.record_id.localeCompare(b.record_id));
   const records=all.slice(0,b.limit);return Response.json({records,nextCursor:all.length>b.limit?records.at(-1).record_id:null});
  }
  if(!r)return Response.json({}, {status:404});
  const record=r.versions.at(-1);
  if(b.action==="history")return Response.json({record,history:r.versions.slice(0,-1).reverse().filter(x=>b.beforeRevision===null||x.revision<b.beforeRevision).slice(0,50)});
  if(b.action==="restore"){
   const previous=r.versions.find(x=>x.revision===b.sourceRevision&&x.deleted_at===null);
   if(!previous||record.revision!==b.expectedRevision||b.sourceRevision>=record.revision)return Response.json({ok:false,conflict:true},{status:409});
   const revision=record.revision+1;r.versions.push({...previous,revision,updated_at:new Date().toISOString(),deleted_at:null});
   return Response.json({ok:true,revision});
  }
  return Response.json({}, {status:400});
 };
 return createFixtureRecordClient({origin,owner,key,getAccessToken:async()=>"demo.fixture.token",request});
}
const $=id=>document.getElementById(id);
let view="active",pending=null,busy=false,client;
function element(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function button(text,action){const n=element("button",text);n.type="button";n.addEventListener("click",action);return n;}
function announce(text){$("history-status").textContent=text;}
function clearSelection(){pending=null;$("history-details").replaceChildren();$("history-details").hidden=true;$("restore-confirmation").hidden=true;}
function controls(){
 for(const id of ["show-active","show-trash","history-category","restore-accept","restore-cancel"])$(id).disabled=busy||!client;
 for(const n of document.querySelectorAll("#history-records button,#history-details button"))n.disabled=busy||!client;
}
async function run(action){
 if(busy||!client)return;busy=true;controls();
 try{await action();}catch{clearSelection();announce("No se pudo consultar o recuperar el registro. Volvé a intentar.");}
 finally{busy=false;controls();}
}
async function render(){
 $("show-active").setAttribute("aria-pressed",String(view==="active"));
 $("show-trash").setAttribute("aria-pressed",String(view==="trash"));
 const selected=$("history-category").value;
 const categoriesToRead=selected==="all"?Object.keys(categories):[selected];
 $("history-records").replaceChildren();
 const filtered=[];
 for(const category of categoriesToRead){
  const {records}=await client.list(categories[category],{view});
  for(const record of records)filtered.push({category,...record});
 }
 for(const r of filtered){
  const li=document.createElement("li");
  li.append(element("strong",r.payload.title),element("p",r.category+" · Versión "+r.revision),button("Ver historial de "+r.payload.title,()=>run(()=>showHistory(r.category,r.id))));
  $("history-records").append(li);
 }
 if(!filtered.length)$("history-records").append(element("li","No hay registros en esta vista."));
}
async function showHistory(category,id){
 clearSelection();
 const {record,history}=await client.history(categories[category],id);
 const details=$("history-details");details.hidden=false;
 details.append(element("h3",record.payload.title),element("p","Versión actual: "+record.revision+(record.deletedAt?" · En papelera":" · Activa")));
 const list=document.createElement("ol");
 for(const v of [record,...history]){
  const li=document.createElement("li");
  li.append(element("strong","Versión "+v.revision+(v.revision===record.revision?" (actual)":"")+(v.deletedAt?" · Eliminada":"")),element("p",v.payload.text));
  if(!v.deletedAt&&v.revision<record.revision)li.append(button("Recuperar versión "+v.revision,()=>prepare(category,record,v)));
  list.append(li);
 }
 details.append(list);
}
function prepare(category,record,v){
 if(busy)return;
 pending={category,id:record.id,expected:record.revision,revision:v.revision};
 $("restore-description").textContent="Se recuperará la versión "+v.revision+" de "+record.payload.title+" como una nueva versión. El historial previo se conserva.";
 $("restore-confirmation").hidden=false;
}
$("restore-cancel").addEventListener("click",()=>{pending=null;$("restore-confirmation").hidden=true;announce("Recuperación cancelada.");});
$("restore-accept").addEventListener("click",()=>run(async()=>{
 if(!pending)return;
 const {category,id,expected,revision}=pending;pending=null;$("restore-confirmation").hidden=true;
 const result=await client.restore(categories[category],id,expected,revision);
 if(!result.ok){announce("Conflicto: el registro cambió. Revisá el historial.");await render();await showHistory(category,id);return;}
 view="active";$("history-category").value=category;
 await render();await showHistory(category,id);announce("Registro recuperado como versión "+result.revision+". Las versiones anteriores se conservaron.");
}));
for(const [id,next] of [["show-active","active"],["show-trash","trash"]])$(id).addEventListener("click",()=>run(async()=>{view=next;clearSelection();await render();}));
$("history-category").addEventListener("change",()=>run(async()=>{clearSelection();await render();}));
controls();
fixture().then(c=>{client=c;return run(render);}).catch(()=>announce("No se pudo inicializar el entorno de prueba."));
