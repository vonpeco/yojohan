import {buildAnimeCatalog,safeAnimeCover} from "./anime-catalog.mjs";
import {canEditCriterionAssignments,canConfirmManualCriterion,canEvaluateCriterionRule} from "./account-draft.mjs";

// Same grouping as App.publishPublicSnapshot. Never publish or change the imported data.
export function projectOriginalChallenges(snapshot,published,recovered={}){
 if(snapshot?.projection?.readOnly!==true||!Array.isArray(published))throw Error("Verified account required");
 const {workspace}=snapshot.projection;
 if(!Array.isArray(workspace.challenges)||!Array.isArray(workspace.criteriaPacks)||!Array.isArray(workspace.externalEntries))throw Error("Invalid challenge workspace");
 const byId=new Map(workspace.externalEntries.filter(e=>Number.isSafeInteger(e?.node?.id)).map(e=>[e.node.id,e.node]));
 const publicAnime=new Map(),catalog=new Map(buildAnimeCatalog(snapshot.projection).map(a=>[a.id,a]));
 const validTitle=(title,id)=>typeof title==="string"&&title.trim()&&title!=="MAL #"+id&&title!=="Anime MAL #"+id;
 const safePoster=value=>{try{const u=new URL(value);if(u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password)return u.href;}catch{}};
 for(const c of published)for(const cat of c.categories??[])for(const item of cat.criteria??[])for(const a of item.anime??[]){
  if(!Number.isSafeInteger(a?.id)||a.id<=0)continue;
  const prior=publicAnime.get(a.id)??{};
  publicAnime.set(a.id,{title:validTitle(a.title,a.id)?a.title:prior.title,posterUrl:safePoster(a.posterUrl)??prior.posterUrl});
 }
 const anime=id=>{
  const node=byId.get(id),prior=publicAnime.get(id),remote=recovered[id],cached=catalog.get(id);
  const title=[node?.title,prior?.title,cached?.title,remote?.title].find(t=>validTitle(t,id))??"MAL #"+id;
  const posterUrl=safePoster(node?.main_picture?.medium)??safePoster(node?.main_picture?.large)??prior?.posterUrl??(safeAnimeCover(cached?.image)||undefined)??safePoster(remote?.posterUrl);
  return {id,title,...(posterUrl?{posterUrl}:{})};
 };
 const publicOnly=c=>({id:c.id,name:c.name,year:c.year,description:c.description,categories:c.categories.map(cat=>({id:cat.id,name:cat.name,...(cat.target!==undefined?{target:cat.target}:{}),criteria:cat.criteria.map(({id,order,title,sourceText,startDate,finishDate,status,anime})=>({id,order,title,sourceText,startDate,finishDate,status,anime}))}))});
 const publicById=new Map(published.map(c=>[c.id,publicOnly(c)])),result=[],seen=new Set(),order=workspace.challenges.map(c=>c.id);
 for(const c of workspace.challenges){
  if(typeof c.id!=="string"||typeof c.name!=="string"||seen.has(c.id))throw Error("Invalid challenge");
  seen.add(c.id);
  if(c.status==="abandoned"||c.accountArchived===true)continue;
  const existing=publicById.get(c.id);
  // Preserve already published historical cards and dates exactly.
  const managedExisting=()=>({...existing,...((snapshot.projection.managedChallengeNames??[]).includes(c.id)?{name:c.name}:{}),...(c.accountManagedDescription===true?{description:c.description}:{}),...(c.accountManagedRules===true?{rules:c.rules}:{})});
  if(c.status!=="active"&&existing){result.push(managedExisting());continue;}
  const packs=workspace.criteriaPacks.filter(p=>p.challengeId===c.id);
  const historical=packs.filter(p=>p.source==="historical_bbcode");
  const editable=c.status==="active"&&!historical.length;
  const dynamic=Array.isArray(c.groups)?c.groups:null;
  const levels=dynamic?dynamic.map(g=>g.id):historical.length?[...new Set(historical.flatMap(p=>p.criteria.map(k=>k.group)))]:["easy","medium","hard"];
  const categories=levels.map(level=>({id:c.id+"-"+level,name:dynamic?dynamic.find(g=>g.id===level).name:historical.length?level:level[0].toUpperCase()+level.slice(1),...(dynamic?{target:dynamic.find(g=>g.id===level).target}:{}),criteria:packs.flatMap(p=>p.criteria.filter(k=>!k.retired&&(dynamic||historical.length?k.group===level:Array.isArray(k.difficulty)&&k.difficulty.includes(level))).map(k=>{
   if(typeof k.id!=="string"||typeof k.notes!=="string"||!Array.isArray(k.assignedAnimeIds)||!["not_started","in_progress","completed","pending_validation"].includes(k.status))throw Error("Invalid criterion");
   const manual=(snapshot.projection.privateManualConfirmations??[]).some(v=>v.packId===p.id&&v.id===k.id);
   const rule=(snapshot.projection.privateRuleValidations??[]).some(v=>v.packId===p.id&&v.id===k.id);
   return {id:k.id,order:historical.length?Number(k.id.split("-").pop()):k.order,title:historical.length?k.title.replace(/^\\(\\d+\\)\\s*/,""):k.title||k.sourceText,status:k.status,anime:k.assignedAnimeIds.map(anime),
    ...(historical.length?{startDate:k.notes.match(/Started: (\\d{4}-\\d{2}-\\d{2})/)?.[1],finishDate:k.notes.match(/Finished: (\\d{4}-\\d{2}-\\d{2})/)?.[1]}:{}),
    ...(editable?{edit:{packId:p.id,notes:k.notes,ids:k.assignedAnimeIds,assignable:canEditCriterionAssignments(k),manual:canConfirmManualCriterion(k,c),rule:canEvaluateCriterionRule(k,c),mixed:k.validationMode==="mixed",reopenManual:manual,reopenRule:rule,...(dynamic?{sourceText:k.sourceText,manualInstructions:k.manualInstructions}: {})}}:{})};
  }))})).filter(c=>c.criteria.length);
  // If a newer published criterion is absent from the backup, don't replace the challenge.
  const privateIds=new Set(categories.flatMap(cat=>cat.criteria.map(k=>k.id)));
  if(existing?.categories.some(cat=>cat.criteria.some(k=>!privateIds.has(k.id)))){result.push(managedExisting());continue;}
  result.push({id:c.id,name:c.name,year:c.year,description:c.description,categories,...(dynamic||c.accountManagedRules===true?{rules:c.rules,warnings:c.warnings}:{}),...(editable?{editable:true}:{})});
 }
 for(const c of published)if(!seen.has(c.id))result.push(publicById.get(c.id));
 return {challenges:result,order};
}
