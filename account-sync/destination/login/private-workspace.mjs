import {classifyFeedMedia,mountFeedMedia} from "./feed-media-preview.mjs";
import {findXPost,mountXFrame} from "./x-embed.mjs";
import {buildAnimeCatalog,searchAnimeCatalog,safeAnimeCover} from "../anime-catalog.mjs";
import {evaluateAutomaticRule,evaluateMixedRule} from "../../../src/rules.js";
import {canEditCriterionAssignments,canConfirmManualCriterion,canEvaluateCriterionRule} from "../account-draft.mjs";
// Private account UI. MAL refresh is explicit, in-memory, and read-only.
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
export function mountPrivateWorkspace(root,projection,{editor=null,loadCatalog=null,profile=null}={}){
 const doc=root.ownerDocument;let catalog=buildAnimeCatalog(projection),liveEntries=null,refreshController=null;
 const element=(tag,text,cls)=>{const e=doc.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const row=(list,title,detail)=>{const li=element("li",undefined,"account-workspace-row");li.append(element("strong",title));if(detail)li.append(element("small",detail));list.append(li);return li;};
 const list=()=>element("ol",undefined,"account-workspace-list");
 const nav=element("nav",undefined,"account-workspace-nav"),body=element("div",undefined,"account-workspace-body");
 nav.setAttribute("aria-label","Secciones privadas");
 const buttons=new Map();let disposed=false,saving=false,revision=editor?.revision??0,blocked=false;const dynamicHandlers=[],mediaDisposers=[];const note=element("p",projection.recordCount+" registros · "+(editor?"Edición piloto privada":"Solo lectura"),"note");
 let selectedChallenge=null;
 const heading=element("h3","Feed","account-section-title");
 let editPanelSerial=0;
 function foldEditor(parent,controls,title){
  const toggle=element("button",title,"account-edit-toggle");
  const panelId="account-edit-panel-"+(++editPanelSerial);
  controls.setAttribute("id",panelId);controls.hidden=true;
  toggle.type="button";toggle.setAttribute("aria-controls",panelId);toggle.setAttribute("aria-expanded","false");
  toggle.onclick=()=>{
   if(disposed||saving)return;
   controls.hidden=!controls.hidden;
   toggle.textContent=controls.hidden?title:"Ocultar · "+title;
   toggle.setAttribute("aria-expanded",String(!controls.hidden));
  };
  dynamicHandlers.push(toggle);parent.append(toggle,controls);
 }
 function select(id){
  if(disposed||saving)return;
  for(const dispose of mediaDisposers.splice(0))dispose();
  for(const b of dynamicHandlers.splice(0))b.onclick=null;
  body.replaceChildren();
  heading.textContent=tabs.find(([key])=>key===id)?.[1]??"Más";
  for(const [key,button] of buttons)button.setAttribute("aria-pressed",String(key===id));
  if(id==="stacks"){
   for(const {id:stackId,payload:p} of projection.sections.stacks){
    const card=element("article",undefined,"account-stack account-stack-card");
    card.append(element("h4",label(p,stackId)),element("p",p.items.length+" animes","note"));
    if(p.description)card.append(element("p",p.description));
    const known=p.items.filter(a=>typeof a.completed==="boolean"),completed=known.filter(a=>a.completed).length;
    if(p.items.length&&known.length===p.items.length){
     const progress=element("progress");progress.max=p.items.length;progress.value=completed;progress.setAttribute("aria-label","Progreso importado de "+label(p,stackId));card.append(element("small",completed+"/"+p.items.length+" vistos · "+Math.round(completed/p.items.length*100)+"% (importado)"),progress);
    }
    const covers=p.items.slice(0,4).map(a=>({title:animeLabel(a),url:safeAnimeCover(a.image)||catalog.find(item=>item.id===a.id)?.image})).filter(a=>a.url);
    if(covers.length){
     const mosaic=element("div",undefined,"account-cover-mosaic"),show=element("button","Ver portadas");
     show.type="button";dynamicHandlers.push(show);show.onclick=()=>{if(disposed||!show.onclick)return;for(const a of covers){const image=element("img");image.alt=a.title;image.referrerPolicy="no-referrer";image.loading="lazy";image.src=a.url;mosaic.append(image);}show.disabled=true;show.onclick=null;};card.append(show,mosaic);
    }
    const items=list();items.className="account-workspace-list account-stack-items";
    for(const item of p.items)row(items,animeLabel(item),[item.format,item.year,item.completed===true?"Visto":item.completed===false?"Pendiente":null,item.note].filter(Boolean).join(" · "));
    if(editor?.saveStack&&typeof p.title==="string"&&typeof p.description==="string"){
     const controls=element("div",undefined,"account-draft-controls"),title=element("input"),description=element("textarea"),save=element("button","Guardar Stack"),status=element("small","");
     title.value=p.title;title.maxLength=200;title.setAttribute("aria-label","Título del Stack "+p.title);title.setAttribute("autocomplete","off");
     description.value=p.description;description.maxLength=5000;description.setAttribute("aria-label","Descripción del Stack "+p.title);description.rows=3;
     save.type="button";status.setAttribute("role","status");save.disabled=title.disabled=description.disabled=blocked;dynamicHandlers.push(save);
     save.onclick=async()=>{
      if(disposed||saving||blocked)return;
      const name=title.value.trim(),detail=description.value;
      if(!name||name.length>200||detail.length>5000){status.textContent="Revisá el título y la descripción.";return;}
      saving=true;save.disabled=title.disabled=description.disabled=true;status.textContent="Verificando y guardando…";
      for(const b of buttons.values())b.disabled=true;
      try{
       const result=await editor.saveStack({id:stackId,title:name,description:detail,expectedRevision:revision});
       if(disposed)return;
       if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá tus cambios y volvé a Leer espacio desde mi cuenta.";return;}
       if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
       projection=result.projection;revision=result.revision;
       note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
       saving=false;select("stacks");
      }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
      finally{saving=false;if(!disposed){save.disabled=title.disabled=description.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
     };
     controls.append(title,description,save,status);foldEditor(card,controls,"Editar Stack");
    }
    card.append(items);body.append(card);
   }
  }else if(id==="feedPosts"){
   const items=list();items.className="account-workspace-list account-feed-list";
   for(const r of projection.sections.feedPosts){
    const p=r.payload,li=row(items,label(p,r.id),typeof p.text==="string"&&label(p,r.id)!==p.text.trim()?p.text:"");
    li.className="account-workspace-row account-feed-post";
    const date=typeof p.createdAt==="string"&&Number.isFinite(Date.parse(p.createdAt))?new Date(p.createdAt).toLocaleDateString("es-AR"):"";
    const meta=["VonPeco",date,p.pinned===true?"Publicación fijada":"",p.draft===true?"Borrador":p.visibility==="private"?"Privada":p.visibility==="public"?"Pública (importada)":"",p.spoiler===true?"Spoiler":""].filter(Boolean).join(" · ");
    const heading=element("small",meta,"account-feed-meta");li.append(heading);
    if(typeof p.animeTitle==="string"&&p.animeTitle.trim())li.append(element("p",p.animeTitle+(Number.isSafeInteger(p.episode)&&p.episode>0?" · Episodio "+p.episode:""),"account-feed-anime"));
    if(Array.isArray(p.tags)&&p.tags.some(t=>typeof t==="string"&&t.trim()))li.append(element("small",p.tags.filter(t=>typeof t==="string"&&t.trim()).map(t=>"#"+t).join(" "),"account-feed-tags"));
    const media=classifyFeedMedia(p);
    if(media.protectedCount)li.append(element("small",media.protectedCount+" adjuntos protegidos · requieren recuperación autenticada","account-feed-media-note"));
    if(media.unavailableCount)li.append(element("small",media.unavailableCount+" adjuntos sin vista previa segura","account-feed-media-note"));
    if(media.available.length){
     const group=element("div",undefined,"account-feed-media"),toggle=element("button","Mostrar multimedia ("+media.available.length+")"),frame=element("div",undefined,"account-feed-media-grid");toggle.type="button";toggle.setAttribute("aria-expanded","false");
     let close=null;
     toggle.onclick=()=>{
      if(disposed||saving)return;
      if(close){close();close=null;toggle.textContent="Mostrar multimedia ("+media.available.length+")";toggle.setAttribute("aria-expanded","false");return;}
      close=mountFeedMedia(frame,media.available);toggle.textContent="Ocultar multimedia";toggle.setAttribute("aria-expanded","true");
     };
     mediaDisposers.push(()=>{close?.();close=null;});dynamicHandlers.push(toggle);
     group.append(toggle,frame);li.append(group);
    }
    const xPost=findXPost(p.text);
    if(xPost){
     const a=element("a","Abrir publicación en X","account-feed-link");a.href=xPost.url;a.target="_blank";a.rel="noopener noreferrer";li.append(a);
     const group=element("div",undefined,"account-x-embed"),toggle=element("button","Mostrar publicación de X"),frame=element("div",undefined,"account-x-viewport");toggle.type="button";
     let close=null;
     toggle.onclick=()=>{
      if(disposed||saving)return;
      if(close){close();close=null;toggle.textContent="Mostrar publicación de X";return;}
      close=mountXFrame(frame,xPost.id);toggle.textContent="Ocultar publicación de X";
     };
     mediaDisposers.push(()=>{close?.();close=null;});dynamicHandlers.push(toggle);
     group.append(toggle,frame);li.append(group);
    }
    if(!editor?.saveFeed||typeof p.text!=="string"||!p.text.trim()||p.text.length>5000)continue;
    const controls=element("div",undefined,"account-draft-controls"),input=element("textarea"),save=element("button","Guardar texto"),status=element("small","");
    input.value=p.text;input.maxLength=5000;input.rows=3;input.setAttribute("aria-label","Texto de publicación "+r.id);
    save.type="button";status.setAttribute("role","status");save.disabled=input.disabled=blocked;dynamicHandlers.push(save);
    save.onclick=async()=>{
     if(disposed||saving||blocked)return;
     const text=input.value;
     if(!text.trim()||text.length>5000){status.textContent="Escribí un texto de hasta 5000 caracteres.";return;}
     saving=true;save.disabled=input.disabled=true;status.textContent="Verificando y guardando…";
     for(const b of buttons.values())b.disabled=true;
     try{
      const result=await editor.saveFeed({id:r.id,text,expectedRevision:revision});
      if(disposed)return;
      if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá tu texto y volvé a Leer espacio desde mi cuenta antes de reintentar.";return;}
      if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
      projection=result.projection;revision=result.revision;
      note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
      saving=false;select("feedPosts");
     }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
     finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
    };
    controls.append(input,save,status);foldEditor(li,controls,"Editar publicación");
   }
   body.append(items);
   if(editor?.createFeed){
    const composer=element("div",undefined,"account-feed-composer"),controls=element("div",undefined,"account-draft-controls"),input=element("textarea"),save=element("button","Guardar borrador privado"),status=element("small","");
    input.maxLength=5000;input.rows=4;input.setAttribute("aria-label","Nueva publicación privada");input.placeholder="Qué estás viendo?";
    save.type="button";save.disabled=input.disabled=blocked;status.setAttribute("role","status");dynamicHandlers.push(save);
    save.onclick=async()=>{
     if(disposed||saving||blocked)return;
     const text=input.value;
     if(!text.trim()||text.length>5000){status.textContent="Escribí un texto de hasta 5000 caracteres.";return;}
     saving=true;save.disabled=input.disabled=true;status.textContent="Guardando borrador cifrado…";
     for(const b of buttons.values())b.disabled=true;
     try{
      const result=await editor.createFeed({text,expectedRevision:revision});
      if(disposed)return;
      if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá el texto y volvé a Leer espacio desde mi cuenta.";return;}
      if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Unconfirmed save");
      projection=result.projection;revision=result.revision;note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
      buttons.get("feedPosts").textContent="Feed · "+projection.sections.feedPosts.length;
      saving=false;select("feedPosts");
     }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Conservá tu texto y volvé a Leer espacio desde mi cuenta antes de reintentar.";}}
     finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
    };
    controls.append(element("small","Solo para vos. No se publica en el Feed público."),input,save,status);foldEditor(composer,controls,"Nueva publicación");body.append(composer);
   }
  }else if(id==="seasonalPlanner"){
   const items=list();items.className="account-workspace-list account-seasonal-grid";
   const choices={planning:"Plan to Watch",considering:"Considering",skipping:"Not Interested"};
   for(const [key,v] of Object.entries(projection.workspace.seasonalPlanner)){
    const li=row(items,animeLabel(v?.anime),[v?.year,v?.season,Object.hasOwn(choices,v?.choice)?choices[v.choice]:v?.choice].filter(Boolean).join(" · ")||key);
    li.className="account-workspace-row account-seasonal-card";
    const a=v?.anime,details=[typeof a?.type==="string"?a.type:"",Number.isSafeInteger(a?.episodes)&&a.episodes>0?a.episodes+" episodios":"",a?.continuing===true?"Leftover":""].filter(Boolean).join(" · ");
    if(details)li.append(element("small",details,"account-seasonal-type"));
    const cover=safeAnimeCover(a?.cover)||catalog.find(item=>item.id===a?.id)?.image;
    if(cover){
     const show=element("button","Ver portada","account-seasonal-cover-toggle"),frame=element("div",undefined,"account-seasonal-cover");show.type="button";dynamicHandlers.push(show);
     show.onclick=()=>{if(disposed||!show.onclick)return;const img=element("img");img.alt=animeLabel(a);img.loading="lazy";img.referrerPolicy="no-referrer";img.src=cover;frame.append(img);show.disabled=true;show.onclick=null;};li.append(show,frame);
    }
    if(!editor?.saveSeasonal||!Object.hasOwn(choices,v?.choice)||!Number.isSafeInteger(v.anime?.id)||v.anime.id<=0||!Number.isInteger(v.year)||v.year<1960||v.year>2100||!["winter","spring","summer","fall"].includes(v.season)||key!==v.year+"-"+v.season+"-"+v.anime.id)continue;
    const controls=element("div",undefined,"account-draft-controls"),input=element("select"),save=element("button","Guardar selección"),status=element("small","");
    for(const [value,name] of Object.entries(choices)){const option=element("option",name);option.value=value;input.append(option);}
    input.value=v.choice;input.setAttribute("aria-label","Selección de "+animeLabel(v.anime));save.type="button";status.setAttribute("role","status");save.disabled=input.disabled=blocked;dynamicHandlers.push(save);
    save.onclick=async()=>{
     if(disposed||saving||blocked)return;
     const choice=input.value;
     if(!Object.hasOwn(choices,choice)){status.textContent="Selección inválida.";return;}
     saving=true;save.disabled=input.disabled=true;status.textContent="Verificando y guardando…";
     for(const b of buttons.values())b.disabled=true;
     try{
      const result=await editor.saveSeasonal({id:key,choice,expectedRevision:revision});
      if(disposed)return;
      if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Volvé a Leer espacio desde mi cuenta antes de reintentar.";return;}
      if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
      projection=result.projection;revision=result.revision;
      note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
      saving=false;select("seasonalPlanner");
     }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
     finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
    };
    controls.append(input,save,status);foldEditor(li,controls,"Cambiar selección");
   }
   body.append(items);
   }else if(id==="askPeco"){
   const items=list();items.className="account-workspace-list account-ask-list";
   const filters=element("div",undefined,"account-ask-filters"),questionRows=[];
   const states=[["all","Todas"],["pending","Pendientes"],["answered","Respondidas"],["archived","Archivadas"]];
   let filter="all";const filterButtons=[];
   for(const [value,title] of states){const b=element("button",title+(value==="all"?"":" · "+projection.sections.askPeco.filter(r=>r.payload.status===value).length));b.type="button";b.setAttribute("aria-pressed",String(value==="all"));filterButtons.push([value,b]);dynamicHandlers.push(b);filters.append(b);b.onclick=()=>{if(disposed||saving)return;filter=value;for(const [status,row] of questionRows)row.hidden=filter!=="all"&&filter!==status;for(const [id,button] of filterButtons)button.setAttribute("aria-pressed",String(id===filter));};}
   for(const r of projection.sections.askPeco){
    const p=r.payload,li=row(items,label(p,r.id),"");
    li.className="account-workspace-row account-ask-card";questionRows.push([p.status,li]);
    const date=typeof p.created_at==="string"&&Number.isFinite(Date.parse(p.created_at))?new Date(p.created_at).toLocaleDateString("es-AR"):"";
    li.append(element("small",["Anónimo",date,({pending:"Pendiente",answered:"Respondida",archived:"Archivada"})[p.status]??p.status].filter(Boolean).join(" · "),"account-ask-meta"));
    if(typeof p.answer==="string"&&p.answer.trim())li.append(element("p","Respuesta: "+p.answer,"account-ask-answer"));
    if(p.status!=="pending"||typeof p.question!=="string"||!p.question.trim())continue;
    const draft=projection.privateAskReplies?.[r.id]??"";
    if(!editor?.saveAsk){if(draft)li.append(element("p","Borrador privado: "+draft));continue;}
    const controls=element("div",undefined,"account-draft-controls"),input=element("textarea"),save=element("button","Guardar borrador privado"),status=element("small","");
    input.value=draft;input.maxLength=4000;input.rows=4;input.setAttribute("aria-label","Borrador de respuesta privada "+r.id);
    save.type="button";status.setAttribute("role","status");save.disabled=input.disabled=blocked;dynamicHandlers.push(save);
    controls.append(element("small","No se publica ni cambia el estado de la pregunta."));
    save.onclick=async()=>{
     if(disposed||saving||blocked)return;
     const text=input.value;
     if(text.length>4000){status.textContent="Máximo 4000 caracteres.";return;}
     saving=true;save.disabled=input.disabled=true;status.textContent="Verificando y guardando…";
     for(const b of buttons.values())b.disabled=true;
     try{
      const result=await editor.saveAsk({id:r.id,text,expectedRevision:revision});
      if(disposed)return;
      if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá tu borrador y volvé a Leer espacio desde mi cuenta antes de reintentar.";return;}
      if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
      projection=result.projection;revision=result.revision;
      note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
      saving=false;select("askPeco");
     }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
     finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
    };
    controls.append(input,save,status);foldEditor(li,controls,"Editar borrador de respuesta");
   }
   body.append(items,filters);
  }else if(id==="other"){
   if(selectedChallenge!==null){
    const back=element("button","Volver a Challenges");back.type="button";dynamicHandlers.push(back);back.onclick=()=>{if(disposed||saving)return;selectedChallenge=null;select("challenges");};body.append(back);
   }
   for(const pack of projection.sections.criteriaPacks??[]){
    if(selectedChallenge!==null&&pack.payload.challengeId!==selectedChallenge)continue;
    const p=pack.payload;if(!Array.isArray(p.criteria))continue;
    body.append(element("h4",label(p,pack.id)+" · Consignas"));
    const items=list();
    for(const c of p.criteria){
     if(!c||typeof c.id!=="string")continue;
     const li=row(items,label(c,c.id),[c.status,Array.isArray(c.assignedAnimeIds)?c.assignedAnimeIds.map(id=>"MAL #"+id).join(", "):"",c.retired===true?"Retirada":""].filter(Boolean).join(" · "));
     if(typeof c.notes==="string"&&c.notes)li.append(element("p",c.notes));
     if(editor?.saveAssignments&&canEditCriterionAssignments(c)&&typeof c.notes==="string"&&p.criteria.filter(item=>item?.id===c.id).length===1&&typeof p.challengeId==="string"&&p.challengeId){
      const controls=element("div",undefined,"account-draft-controls"),input=element("input"),save=element("button","Guardar animes asignados"),status=element("small","");
      input.value=c.assignedAnimeIds.join(", ");input.setAttribute("aria-label","IDs MAL asignados a "+label(c,c.id));input.setAttribute("autocomplete","off");input.setAttribute("placeholder","IDs MAL separados por comas");save.type="button";status.setAttribute("role","status");save.disabled=input.disabled=blocked;dynamicHandlers.push(save);
      controls.append(element("small","IDs MAL separados por comas. Solo consignas sin validación."));
      save.onclick=async()=>{
       if(disposed||saving||blocked)return;
       const tokens=input.value.trim()?input.value.trim().split(/[,\s]+/):[],ids=tokens.map(Number);
       if(tokens.some(t=>!/^\d+$/.test(t))||ids.length>500||ids.some(id=>!Number.isSafeInteger(id)||id<=0)||new Set(ids).size!==ids.length){status.textContent="Revisá los IDs MAL: deben ser números positivos sin repetir.";return;}
       saving=true;save.disabled=input.disabled=true;status.textContent="Verificando y guardando…";for(const b of buttons.values())b.disabled=true;
       try{
        const result=await editor.saveAssignments({packId:pack.id,id:c.id,ids,expectedRevision:revision});
        if(disposed)return;
        if(result?.invalid){status.textContent="Un anime ya está asignado a otra consigna de este Challenge.";return;}
        if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá los IDs y volvé a Leer espacio desde mi cuenta.";return;}
        if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
        projection=result.projection;revision=result.revision;
        note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";saving=false;select("other");
       }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
       finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
      };controls.append(input,save,status);
      const search=element("input"),find=element("button","Buscar anime"),results=element("div",undefined,"account-anime-results");
      search.setAttribute("aria-label","Buscar anime para "+label(c,c.id));search.setAttribute("placeholder","Título, ID o enlace MAL");search.setAttribute("autocomplete","off");find.type="button";find.disabled=search.disabled=blocked;dynamicHandlers.push(find);
      let resultHandlers=[];
      find.onclick=()=>{
       if(disposed||saving||blocked)return;
       for(const b of resultHandlers)b.onclick=null;
       resultHandlers=[];results.replaceChildren();
       const matches=searchAnimeCatalog(catalog,search.value);
       if(!matches.length){results.append(element("small","Sin coincidencias en el catálogo disponible. Podés introducir el ID MAL manualmente."));return;}
       for(const anime of matches){
        const result=element("div",undefined,"account-anime-result"),add=element("button","Agregar "+anime.title);
        add.type="button";add.disabled=blocked;add.setAttribute("aria-label","Agregar "+anime.title+" (MAL #"+anime.id+")");
        result.append(element("strong",anime.title),element("small",["MAL #"+anime.id,anime.format,anime.year].filter(Boolean).join(" · ")));
        if(anime.image){
         const cover=element("button","Ver portada");cover.type="button";
         cover.onclick=()=>{if(disposed||saving||blocked||!cover.onclick)return;const img=element("img");img.src=anime.image;img.alt="Portada de "+anime.title;img.width=56;img.height=80;img.loading="lazy";img.referrerPolicy="no-referrer";result.append(img);cover.disabled=true;cover.onclick=null;};resultHandlers.push(cover);dynamicHandlers.push(cover);result.append(cover);
        }
        add.onclick=()=>{
         if(disposed||saving||blocked)return;
         const tokens=input.value.trim()?input.value.trim().split(/[,\s]+/):[];
         if(tokens.some(t=>!/^\d+$/.test(t)||!Number.isSafeInteger(Number(t))||Number(t)<=0)){status.textContent="Revisá primero los IDs MAL introducidos.";return;}
         const ids=tokens.map(Number);
         if(ids.includes(anime.id)){status.textContent="Este anime ya está en la selección.";return;}
         if(ids.length>=500){status.textContent="Máximo 500 IDs.";return;}
         input.value=[...ids,anime.id].join(", ");status.textContent="Anime añadido a la selección. Guardá para aplicar el cambio.";
        };resultHandlers.push(add);dynamicHandlers.push(add);result.append(add);results.append(result);
       }
      };
      if(catalog.length||loadCatalog){controls.append(element("small",loadCatalog?"Buscar en el catálogo importado o actualizado":"Buscar en los títulos importados"),search,find,results);}
      foldEditor(li,controls,"Asignar animes");
     }
     const challenge=projection.sections.challenges.find(r=>r.id===p.challengeId)?.payload;
     const ruleCheck=projection.privateRuleValidations?.find(v=>v.packId===pack.id&&v.id===c.id);
     if(editor?.saveRuleValidation&&typeof c.notes==="string"&&p.criteria.filter(item=>item?.id===c.id).length===1&&(ruleCheck||canEvaluateCriterionRule(c,challenge))){
      const controls=element("div",undefined,"account-draft-controls"),save=element("button","Comprobar con datos importados"),status=element("small","");
      controls.append(element("small","Datos MAL de la copia importada, no actualizados en vivo."));
      if(ruleCheck&&c.validationResult)controls.append(element("p",c.validationResult.message??c.validationResult.status));
      const manual=element("input");manual.type="checkbox";manual.checked=ruleCheck?.manualConfirmed===true;manual.setAttribute("aria-label","Confirmación manual de "+label(c,c.id));
      if(c.validationMode==="mixed"){const l=element("label","Confirmo la parte manual de esta consigna.");l.append(manual);controls.append(l);}
      const reopen=element("button","Reabrir comprobación privada");
      save.type=reopen.type="button";status.setAttribute("role","status");save.disabled=reopen.disabled=manual.disabled=blocked;dynamicHandlers.push(save,reopen);
      const submit=async evaluate=>{
       if(disposed||saving||blocked)return;
       saving=true;save.disabled=reopen.disabled=manual.disabled=true;status.textContent="Verificando y guardando…";for(const b of buttons.values())b.disabled=true;
       try{
        const result=await editor.saveRuleValidation({packId:pack.id,id:c.id,evaluate,manualConfirmed:evaluate&&c.validationMode==="mixed"&&manual.checked===true,expectedRevision:revision});
        if(disposed)return;
        if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Volvé a Leer espacio desde mi cuenta.";return;}
        if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
        projection=result.projection;revision=result.revision;
        note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";saving=false;select("other");
       }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
       finally{saving=false;if(!disposed){save.disabled=reopen.disabled=manual.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
      };
      save.onclick=()=>submit(true);reopen.onclick=()=>submit(false);controls.append(save);if(ruleCheck)controls.append(reopen);controls.append(status);
      if(loadCatalog){
       const preview=element("button","Comprobar con MAL actualizado (vista previa)"),previewStatus=element("small","");
       preview.type="button";previewStatus.setAttribute("role","status");dynamicHandlers.push(preview);
       preview.onclick=()=>{
        if(disposed||saving||blocked)return;
        if(!liveEntries){previewStatus.textContent="Actualizá primero el catálogo MAL.";return;}
        const rule={id:c.id,name:c.title,mode:c.validationMode,logic:c.automaticRule};
        const entries=liveEntries;
        const dates=projection.workspace.dateOverrides??{};
        try{const r=c.validationMode==="mixed"?evaluateMixedRule(rule,c.assignedAnimeIds,{manualConfirmed:manual.checked===true},entries,dates):evaluateAutomaticRule(rule,c.assignedAnimeIds,entries,dates);
         previewStatus.textContent="Vista previa sin guardar · lista MAL actualizada + fechas editadas importadas · "+r.status+" · "+r.message;
        }catch{previewStatus.textContent="No se pudo comprobar esta regla.";}
       };controls.append(preview,previewStatus);
      }
      foldEditor(li,controls,"Comprobar consigna");
     }
     const confirmedHere=projection.privateManualConfirmations?.some(v=>v.packId===pack.id&&v.id===c.id)===true;
     if(editor?.saveManualValidation&&typeof c.notes==="string"&&p.criteria.filter(item=>item?.id===c.id).length===1&&(confirmedHere||canConfirmManualCriterion(c,challenge))){
      const controls=element("div",undefined,"account-draft-controls"),save=element("button",confirmedHere?"Reabrir validación privada":"Confirmar validación manual"),status=element("small","");
      controls.append(element("small",confirmedHere?"Confirmación privada guardada.":"Confirmá solo si comprobaste que se cumple la consigna."));
      save.type="button";status.setAttribute("role","status");save.disabled=blocked;dynamicHandlers.push(save);
      save.onclick=async()=>{
       if(disposed||saving||blocked)return;
       saving=true;save.disabled=true;status.textContent="Verificando y guardando…";for(const b of buttons.values())b.disabled=true;
       try{
        const result=await editor.saveManualValidation({packId:pack.id,id:c.id,confirmed:!confirmedHere,expectedRevision:revision});
        if(disposed)return;
        if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Volvé a Leer espacio desde mi cuenta.";return;}
        if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
        projection=result.projection;revision=result.revision;
        note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";saving=false;select("other");
       }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
       finally{saving=false;if(!disposed){save.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
      };controls.append(save,status);foldEditor(li,controls,"Validación manual");
     }
     if(!editor?.saveCriterionNotes||typeof c.notes!=="string"||c.retired===true||p.criteria.filter(item=>item?.id===c.id).length!==1)continue;
     const controls=element("div",undefined,"account-draft-controls"),input=element("textarea"),save=element("button","Guardar notas"),status=element("small","");
     input.value=c.notes;input.maxLength=5000;input.rows=3;input.setAttribute("aria-label","Notas de "+label(c,c.id));save.type="button";status.setAttribute("role","status");save.disabled=input.disabled=blocked;dynamicHandlers.push(save);
     save.onclick=async()=>{
      if(disposed||saving||blocked)return;
      const notes=input.value;if(notes.length>5000){status.textContent="Máximo 5000 caracteres.";return;}
      saving=true;save.disabled=input.disabled=true;status.textContent="Verificando y guardando…";for(const b of buttons.values())b.disabled=true;
      try{
       const result=await editor.saveCriterionNotes({packId:pack.id,id:c.id,notes,expectedRevision:revision});
       if(disposed)return;
       if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá tus notas y volvé a Leer espacio desde mi cuenta.";return;}
       if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
       projection=result.projection;revision=result.revision;
       note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";saving=false;select("other");
      }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
      finally{saving=false;if(!disposed){save.disabled=input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
     };controls.append(input,save,status);foldEditor(li,controls,"Editar notas");
    }
    body.append(items);
   }
   for(const [kind,title] of [["activityLog","Actividad"],["profiles","Perfiles"],["commands","Comandos"],["externalEntries","Entradas externas"],["feedComments","Comentarios"],["publications","Publicaciones"],["categories","Categorías"],["missions","Misiones"],["ruleTemplates","Reglas"]]){
    const rows=projection.sections[kind];if(!rows.length)continue;body.append(element("h4",title+" ("+rows.length+")"));const items=list();for(const r of rows)row(items,label(r.payload,r.id),r.payload.at??"");body.append(items);
   }
   body.append(element("p","Fechas: "+Object.keys(projection.workspace.dateOverrides).length));
  }else if(id==="challenges"){
   const items=list();
   for(const r of projection.sections.challenges){
    const li=row(items,typeof r.payload.name==="string"?r.payload.name:label(r.payload,r.id),[r.payload.year,r.payload.status].filter(Boolean).join(" · "));
    li.className="account-workspace-row account-challenge-card";
    const criteria=(projection.sections.criteriaPacks??[]).filter(pack=>pack.payload.challengeId===r.id).flatMap(pack=>Array.isArray(pack.payload.criteria)?pack.payload.criteria:[]).filter(c=>c&&c.retired!==true);
    if(criteria.length){
     const done=criteria.filter(c=>c.status==="completed").length,progress=element("progress"),open=element("button","Ver consignas");
     progress.max=criteria.length;progress.value=done;progress.setAttribute("aria-label","Progreso de consignas de "+label(r.payload,r.id));
     const detail=element("div",undefined,"account-challenge-progress");detail.append(element("small",done+"/"+criteria.length+" consignas completadas"),progress,open);li.append(detail);
     open.type="button";dynamicHandlers.push(open);open.onclick=()=>{if(disposed||saving)return;selectedChallenge=r.id;select("other");};
    }
    if(editor?.saveOrder){
     const ids=projection.sections.challenges.map(c=>c.id),index=ids.indexOf(r.id);
     const orderControls=element("div",undefined,"account-draft-controls"),up=element("button","Subir"),down=element("button","Bajar"),orderStatus=element("small","");
     up.type=down.type="button";up.setAttribute("aria-label","Subir "+label(r.payload,r.id));down.setAttribute("aria-label","Bajar "+label(r.payload,r.id));orderStatus.setAttribute("role","status");
     up.disabled=blocked||index===0;down.disabled=blocked||index===ids.length-1;dynamicHandlers.push(up,down);
     const move=async delta=>{
      if(disposed||saving||blocked||index+delta<0||index+delta>=ids.length)return;
      const next=[...ids];[next[index],next[index+delta]]=[next[index+delta],next[index]];
      saving=true;up.disabled=down.disabled=true;orderStatus.textContent="Verificando y guardando…";
      for(const b of buttons.values())b.disabled=true;
      try{
       const result=await editor.saveOrder({ids:next,expectedRevision:revision});
       if(disposed)return;
       if(result?.conflict){blocked=true;orderStatus.textContent="Hay una versión más reciente. Volvé a Leer espacio desde mi cuenta antes de reintentar.";return;}
       if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
       projection=result.projection;revision=result.revision;
       note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
       saving=false;select("challenges");
      }catch{if(!disposed){blocked=true;orderStatus.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
      finally{saving=false;if(!disposed){up.disabled=blocked||index===0;down.disabled=blocked||index===ids.length-1;for(const b of buttons.values())b.disabled=false;}}
     };
     up.onclick=()=>move(-1);down.onclick=()=>move(1);orderControls.append(up,down,orderStatus);foldEditor(li,orderControls,"Cambiar orden");
    }
    if(!editor?.save||typeof r.payload.name!=="string")continue;
    const controls=element("div",undefined,"account-draft-controls"),input=element("input"),save=element("button","Guardar nombre"),status=element("small","");
    input.value=r.payload.name;input.maxLength=200;input.setAttribute("aria-label","Nombre de "+r.payload.name);input.setAttribute("autocomplete","off");save.type="button";status.setAttribute("role","status");
    save.disabled=blocked;input.disabled=blocked;
    dynamicHandlers.push(save);
    save.onclick=async()=>{
     if(disposed||saving||blocked)return;
     const name=input.value.trim();
     if(!name||name.length>200){status.textContent="Escribí un nombre de hasta 200 caracteres.";return;}
     saving=true;save.disabled=true;input.disabled=true;status.textContent="Verificando y guardando…";
     for(const b of buttons.values())b.disabled=true;
     try{
      const result=await editor.save({id:r.id,name,expectedRevision:revision});
      if(disposed)return;
      if(result?.conflict){blocked=true;status.textContent="Hay una versión más reciente. Copiá tu texto y volvé a Leer espacio desde mi cuenta antes de reintentar.";return;}
      if(result?.ok!==true||result.projection?.readOnly!==true)throw Error("Save unavailable");
      projection=result.projection;revision=result.revision;
      note.textContent=projection.recordCount+" registros originales · Borrador privado v"+revision+" · Guardado verificado";
      saving=false;select("challenges");
     }catch{if(!disposed){blocked=true;status.textContent="No se pudo confirmar el guardado. Volvé a Leer espacio desde mi cuenta para verificarlo antes de reintentar.";}}
     finally{saving=false;if(!disposed){save.disabled=blocked;input.disabled=blocked;for(const b of buttons.values())b.disabled=false;}}
    };
    controls.append(input,save,status);foldEditor(li,controls,"Cambiar nombre");
   }
   body.append(items);
  }else{
   const items=list();for(const r of projection.sections[id])row(items,label(r.payload,r.id),id==="challenges"?[r.payload.year,r.payload.status].filter(Boolean).join(" · "):id==="askPeco"?[r.payload.status,r.payload.answer].filter(Boolean).join(" · "):"");body.append(items);
  }
  if(!body.children.length||!body.textContent.trim())body.append(element("p","No hay registros en esta sección."));
 }
 for(const tab of workspaceTabs(projection)){
  const b=element("button",tab.title+(tab.count===null?"":" · "+tab.count));b.type="button";b.onclick=()=>{if(disposed||saving)return;selectedChallenge=null;select(tab.id);};buttons.set(tab.id,b);nav.append(b);
 }
 const refreshControls=element("div",undefined,"account-draft-controls");
 const refresh=element("button","Actualizar catálogo MAL"),refreshStatus=element("small","Catálogo importado · actualización opcional");
 refresh.type="button";refreshStatus.setAttribute("role","status");refreshControls.append(refresh,refreshStatus);
 if(loadCatalog){
  refresh.onclick=async()=>{
   if(disposed||saving||refreshController)return;
   const controller=new AbortController();refreshController=controller;refresh.disabled=true;refreshStatus.textContent="Consultando MAL en modo lectura…";
   const timeout=setTimeout(()=>controller.abort(),45000);
   try{
    const entries=await loadCatalog({signal:controller.signal});
    if(disposed||controller.signal.aborted)return;
    const merged=buildAnimeCatalog(projection,entries);
    liveEntries=entries;catalog=merged;
    refreshStatus.textContent=entries.length+" animes de MAL · "+new Date().toLocaleString("es-AR")+" · solo esta sesión";
   }catch{if(!disposed)refreshStatus.textContent="No se pudo actualizar MAL. Conservamos el catálogo disponible.";}
   finally{clearTimeout(timeout);refreshController=null;if(!disposed){refresh.disabled=false;if(controller.signal.aborted)refreshStatus.textContent="Consulta cancelada o agotada. Conservamos el catálogo disponible.";}}
  };
  root.replaceChildren(profile?heading:element("h3","Mi espacio privado"),note,nav,refreshControls,body);
 }else root.replaceChildren(profile?heading:element("h3","Mi espacio privado"),note,nav,body);
 if(profile){const sidebar=element("aside",undefined,"public-sidebar account-public-sidebar");sidebar.append(profile,nav);root.append(sidebar);root.classList.add("account-public-layout");}
 select("feedPosts");
 return ()=>{disposed=true;for(const dispose of mediaDisposers.splice(0))dispose();refreshController?.abort();refresh.onclick=null;liveEntries=null;catalog=[];for(const b of [...buttons.values(),...dynamicHandlers])b.onclick=null;dynamicHandlers.length=0;if(profile)root.classList.remove("account-public-layout");root.replaceChildren();};
}
