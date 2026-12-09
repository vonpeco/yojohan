// In-memory, read-only account UI. No legacy storage, network calls, or mutations.
export function animeLabel(item){
 const title=typeof item?.title==="string"?item.title.trim():"";
 return title||(Number.isSafeInteger(item?.id)&&item.id>0?"Anime MAL #"+item.id:"Título no disponible");
}
const label=(p,id)=>[p?.title,p?.name,p?.node?.title,p?.text,p?.content,p?.question,p?.body].find(v=>typeof v==="string"&&v.trim())?.trim()??String(id);
const tabs=[["feedPosts","Feed"],["challenges","Challenges"],["stacks","Stacks"],["seasonalPlanner","Seasonal Planner"],["askPeco","Ask Peco"],["other","Más"]];
export function workspaceTabs(projection){
 if(projection?.readOnly!==true)throw Error("Read-only projection required");
 return tabs.map(([id,title])=>({id,title,count:id==="seasonalPlanner"?Object.keys(projection.workspace.seasonalPlanner).length:id==="other"?null:projection.sections[id].length}));
}
export function mountPrivateWorkspace(root,projection){
 const doc=root.ownerDocument;
 const element=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const row=(list,title,detail)=>{const li=element("li",undefined,"account-workspace-row");li.append(element("strong",title));if(detail)li.append(element("small",detail));list.append(li);return li;};
 const list=()=>element("ol",undefined,"account-workspace-list");
 const nav=element("nav",undefined,"account-workspace-nav"),body=element("div",undefined,"account-workspace-body");
 nav.setAttribute("aria-label","Secciones privadas");
 const buttons=new Map();
 function select(id){
  body.replaceChildren();
  for(const [key,button] of buttons)button.setAttribute("aria-pressed",String(key===id));
  if(id==="stacks"){
   for(const {id:stackId,payload:p} of projection.sections.stacks){
    const card=element("article",undefined,"account-stack");
    card.append(element("h4",label(p,stackId)),element("p",p.items.length+" animes","note"));
    if(p.description)card.append(element("p",p.description));
    const items=list();
    for(const item of p.items)row(items,animeLabel(item),[item.format,item.year,item.completed===true?"Visto":null,item.note].filter(Boolean).join(" · "));
    card.append(items);body.append(card);
   }
  }else if(id==="seasonalPlanner"){
   const items=list();
   for(const [key,v] of Object.entries(projection.workspace.seasonalPlanner))row(items,animeLabel(v?.anime),[v?.year,v?.season,v?.choice].filter(Boolean).join(" · ")||key);
   body.append(items);
  }else if(id==="other"){
   for(const [kind,title] of [["criteriaPacks","Consignas"],["activityLog","Actividad"],["profiles","Perfiles"],["commands","Comandos"],["externalEntries","Entradas externas"],["feedComments","Comentarios"],["publications","Publicaciones"],["categories","Categorías"],["missions","Misiones"],["ruleTemplates","Reglas"]]){
    const rows=projection.sections[kind];if(!rows.length)continue;body.append(element("h4",title+" ("+rows.length+")"));const items=list();for(const r of rows)row(items,label(r.payload,r.id),r.payload.at??"");body.append(items);
   }
   body.append(element("p","Fechas: "+Object.keys(projection.workspace.dateOverrides).length));
  }else{
   const items=list();for(const r of projection.sections[id])row(items,label(r.payload,r.id),id==="challenges"?[r.payload.year,r.payload.status].filter(Boolean).join(" · "):id==="askPeco"?[r.payload.status,r.payload.answer].filter(Boolean).join(" · "):"");body.append(items);
  }
  if(!body.children.length||!body.textContent.trim())body.append(element("p","No hay registros en esta sección."));
 }
 for(const tab of workspaceTabs(projection)){
  const b=element("button",tab.title+(tab.count===null?"":" · "+tab.count));b.type="button";b.onclick=()=>select(tab.id);buttons.set(tab.id,b);nav.append(b);
 }
 root.replaceChildren(element("h3","Mi espacio privado"),element("p",projection.recordCount+" registros · Solo lectura","note"),nav,body);
 select("feedPosts");
 return ()=>{for(const b of buttons.values())b.onclick=null;root.replaceChildren();};
}
