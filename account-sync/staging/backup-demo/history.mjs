// Synthetic history/trash demonstration. Memory only; no production connection.
const initial=[
 {id:"feed-demo",collection:"Feed",title:"Publicación de prueba",versions:[{revision:1,text:"Texto original",deleted:false},{revision:2,text:"Texto actualizado",deleted:false}]},
 {id:"stack-demo",collection:"Stacks",title:"Lista de prueba",versions:[{revision:1,text:"Lista original: 3 animes",deleted:false},{revision:2,text:"Lista ampliada: 5 animes",deleted:false},{revision:3,text:"Lista ampliada: 5 animes",deleted:true}]},
 {id:"challenge-demo",collection:"Challenges",title:"Challenge de prueba",versions:[{revision:1,text:"2 consignas completadas",deleted:false},{revision:2,text:"4 consignas completadas",deleted:false}]}
];
const records=structuredClone(initial);
const $=id=>document.getElementById(id);
let view="active",selected=null,pending=null;
const current=r=>r.versions.at(-1);
function element(tag,text){const n=document.createElement(tag);n.textContent=text;return n;}
function button(text,action){const n=element("button",text);n.type="button";n.addEventListener("click",action);return n;}
function clearSelection(){selected=null;pending=null;$("history-details").replaceChildren();$("history-details").hidden=true;$("restore-confirmation").hidden=true;}
function render(){
 $("show-active").setAttribute("aria-pressed",String(view==="active"));
 $("show-trash").setAttribute("aria-pressed",String(view==="trash"));
 const filtered=records.filter(r=>current(r).deleted===(view==="trash")&&($("history-category").value==="all"||r.collection===$("history-category").value));
 $("history-records").replaceChildren();
 for(const r of filtered){
  const li=document.createElement("li");
  li.append(element("strong",r.title),element("p",r.collection+" · Versión "+current(r).revision),button("Ver historial de "+r.title,()=>showHistory(r)));
  $("history-records").append(li);
 }
 if(!filtered.length)$("history-records").append(element("li","No hay registros en esta vista."));
}
function showHistory(r){
 clearSelection();selected=r;
 const details=$("history-details");details.hidden=false;
 details.append(element("h3",r.title),element("p","Versión actual: "+current(r).revision+(current(r).deleted?" · En papelera":" · Activa")));
 const list=document.createElement("ol");
 for(const version of [...r.versions].reverse()){
  const li=document.createElement("li");
  li.append(element("strong","Versión "+version.revision+(version.revision===current(r).revision?" (actual)":"")+(version.deleted?" · Eliminada":"")),element("p",version.text));
  if(!version.deleted&&version.revision<current(r).revision)li.append(button("Recuperar versión "+version.revision,()=>prepare(r,version)));
  list.append(li);
 }
 details.append(list);
}
function prepare(r,version){
 pending={id:r.id,expected:current(r).revision,revision:version.revision};
 $("restore-description").textContent="Se recuperará la versión "+version.revision+" de "+r.title+" como una nueva versión. El historial previo se conserva.";
 $("restore-confirmation").hidden=false;
}
function announce(text){$("history-status").textContent=text;}
$("restore-cancel").addEventListener("click",()=>{pending=null;$("restore-confirmation").hidden=true;announce("Recuperación cancelada.");});
$("restore-accept").addEventListener("click",()=>{
 if(!pending)return;
 const {id,expected,revision}=pending;pending=null;$("restore-confirmation").hidden=true;
 const r=records.find(x=>x.id===id),source=r?.versions.find(x=>x.revision===revision&&!x.deleted);
 if(!r||!source||current(r).revision!==expected){announce("Conflicto: el registro cambió. Revisá el historial.");render();return;}
 r.versions.push({revision:expected+1,text:source.text,deleted:false});
 view="active";$("history-category").value=r.collection;
 render();showHistory(r);announce("Registro recuperado como versión "+(expected+1)+". Las versiones anteriores se conservaron.");
});
for(const [id,next] of [["show-active","active"],["show-trash","trash"]])$(id).addEventListener("click",()=>{view=next;clearSelection();render();});
$("history-category").addEventListener("change",()=>{clearSelection();render();});
render();
