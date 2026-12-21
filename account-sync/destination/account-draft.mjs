// Pilot: private challenge-name edits live in a single encrypted, revisioned draft.
// The verified imported records and their digest never change.
import {NINETIES_CRITERIA,NINETIES_TARGETS} from "../../src/ninetyCatalogue.mjs";
import {validateBlueprint} from "./challenge-blueprint.mjs";
import {readAccountWithOrder} from "./account-order.mjs";
import {evaluateAutomaticRule,evaluateMixedRule} from "../../src/rules.js";
const format="yojohan-account-draft";
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validOrder=(ids,rows)=>Array.isArray(ids)&&ids.length===rows.length&&new Set(ids).size===ids.length&&ids.every(id=>typeof id==="string"&&rows.some(r=>r.id===id));
const sameOrder=(a,b)=>a.length===b.length&&a.every((v,i)=>v===b[i]);
const validNotes=n=>typeof n==="string"&&n.length<=5000;
const findCriterion=(projection,packId,id)=>{
 const packs=projection.sections.criteriaPacks.filter(r=>r.id===packId);
 if(packs.length!==1||!Array.isArray(packs[0].payload.criteria))return null;
 const rows=packs[0].payload.criteria.filter(c=>c?.id===id);
 return rows.length===1&&typeof rows[0].notes==="string"&&rows[0].retired!==true?rows[0]:null;
};
const validAnimeIds=ids=>Array.isArray(ids)&&ids.length<=500&&new Set(ids).size===ids.length&&ids.every(id=>Number.isSafeInteger(id)&&id>0);
export function canEditCriterionAssignments(c){
 return !!c&&c.retired!==true&&["not_started","in_progress"].includes(c.status)&&c.validationResult==null&&validAnimeIds(c.assignedAnimeIds)&&(c.candidateAnimeIds===undefined||validAnimeIds(c.candidateAnimeIds));
}
export function canConfirmManualCriterion(c,challenge){
 return challenge?.status==="active"&&canEditCriterionAssignments(c)&&c.validationMode==="manual"&&c.assignedAnimeIds.length>0;
}
const ruleFields=new Set(["title","titleEnglish","animeType","animeYear","animeSeason","animeStatus","contentRating","nsfw","episodeCount","genre","studio","source","malRating","malMembers","malPopularity","malRank","malScoringUsers","averageDurationMinutes","malId","malStatus","malScore","episodesWatched","startDate","finishDate"]);
const operators=new Set(["equals","not_equals","contains","greater_than","less_than","after","before","is_present"]);
function validRuleGroup(group,depth=0){
 return depth<12&&group&&["AND","OR"].includes(group.combinator)&&Array.isArray(group.conditions)&&group.conditions.length>0&&group.conditions.length<=100&&group.conditions.every(c=>c&&typeof c==="object"&&(Array.isArray(c.conditions)?validRuleGroup(c,depth+1):ruleFields.has(c.field)&&operators.has(c.operator)&&(c.operator==="is_present"||(["string","number","boolean"].includes(typeof c.value)&&String(c.value).trim().length>0&&(!["greater_than","less_than"].includes(c.operator)||Number.isFinite(Number(c.value)))))));
}
export function canEvaluateCriterionRule(c,challenge){
 return challenge?.status==="active"&&canEditCriterionAssignments(c)&&["automatic","mixed"].includes(c.validationMode)&&c.assignedAnimeIds.length>0&&validRuleGroup(c.automaticRule);
}
function evaluateSnapshotRule(c,projection,manualConfirmed,checkedAt){
 const rule={id:c.id,name:c.title,mode:c.validationMode,logic:c.automaticRule};
 const entries=projection.workspace.externalEntries??[],dates=projection.workspace.dateOverrides??{};
 const result=c.validationMode==="mixed"?evaluateMixedRule(rule,c.assignedAnimeIds,{manualConfirmed},entries,dates):evaluateAutomaticRule(rule,c.assignedAnimeIds,entries,dates);
 return {...result,checkedAt};
}
const validTimestamp=t=>typeof t==="string"&&Number.isFinite(Date.parse(t))&&new Date(t).toISOString()===t;
const validDescription=d=>typeof d==="string"&&d.length<=5000;
const validReply=text=>typeof text==="string"&&text.length<=4000;
const pendingQuestion=p=>p?.status==="pending"&&typeof p.question==="string"&&p.question.trim().length>0;
const validChoice=c=>["planning","considering","skipping"].includes(c);
const supportedChoice=(id,v)=>typeof id==="string"&&v&&validChoice(v.choice)&&Number.isSafeInteger(v.anime?.id)&&v.anime.id>0&&Number.isInteger(v.year)&&v.year>=1960&&v.year<=2100&&["winter","spring","summer","fall"].includes(v.season)&&id===v.year+"-"+v.season+"-"+v.anime.id;
const seasonalId=id=>typeof id==="string"&&/^(19[6-9][0-9]|20[0-9][0-9]|2100)-(winter|spring|summer|fall)-[1-9][0-9]{0,15}$/.test(id);
function validSeasonalOverride(id,v){
 if(!seasonalId(id))return false;
 if(v===null)return true;
 if(!exact(v,["anime","choice","year","season"])||!supportedChoice(id,v))return false;
 const a=v.anime;
 const fields=["id","title","cover","type","episodes","studios","source","synopsis","date","genres"];
 if(!exact(a,[...fields,...["continuing","members"].filter(k=>Object.hasOwn(a,k))]))return false;
 if(!["title","cover","type","studios","source","synopsis","date","genres"].every(k=>typeof a[k]==="string"&&a[k].length<=(k==="synopsis"?3000:500)))return false;
 if(!a.title.trim()||!(a.episodes===null||Number.isSafeInteger(a.episodes)&&a.episodes>0))return false;
 if(a.cover){try{const u=new URL(a.cover);if(u.protocol!=="https:"||u.hostname!=="cdn.myanimelist.net"||u.username||u.password)return false;}catch{return false;}}
 return (a.continuing===undefined||typeof a.continuing==="boolean")&&(a.members===undefined||Number.isSafeInteger(a.members)&&a.members>0);
}
const validPrivatePostId=id=>typeof id==="string"&&/^private-feed:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
const validFeedText=t=>typeof t==="string"&&t.length<=5000&&t.trim().length>0;
const validName=n=>typeof n==="string"&&n===n.trim()&&n.length>0&&n.length<=200;
const stackId=id=>typeof id==="string"&&/^[a-f0-9-]{36}$/.test(id);
function validStackOverride(id,v){
 if(!stackId(id))return false;
 if(v===null)return true;
 if(!exact(v,["id","title","description","items",...["cover","published"].filter(k=>Object.hasOwn(v,k))])||v.id!==id||!validName(v.title)||!validDescription(v.description)||!Array.isArray(v.items)||v.items.length>500)return false;
 if(!validAnimeIds(v.items.map(x=>x?.id))||v.cover!==undefined&&!v.items.some(x=>x.id===v.cover)||v.published!==undefined&&typeof v.published!=="boolean")return false;
 return v.items.every(x=>{
  if(!exact(x,["id","title","image","note",...["format","year","completed"].filter(k=>Object.hasOwn(x,k))])||typeof x.title!=="string"||!x.title.trim()||x.title.length>500||!validNotes(x.note)||typeof x.image!=="string"||x.image.length>2048)return false;
  if(x.image){try{const u=new URL(x.image);if(u.protocol!=="https:"||u.hostname!=="cdn.myanimelist.net"||u.username||u.password)return false;}catch{return false;}}
  return (x.format===undefined||typeof x.format==="string"&&x.format.length<=100)&&(x.year===undefined||Number.isInteger(x.year)&&x.year>=1900&&x.year<=2100)&&(x.completed===undefined||typeof x.completed==="boolean");
 });
}
const feedDraftId=id=>typeof id==="string"&&(validPrivatePostId(id)||/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id));
const feedUrl=v=>{try{const u=new URL(v);return typeof v==="string"&&v.length<=2048&&u.protocol==="https:"&&!u.username&&!u.password;}catch{return false;}};
export function validAccountFeedDraft(id,v){
 if(!feedDraftId(id)||!v||!exact(v,["id","text","createdAt","visibility","spoiler","draft",...["customDate","tags","gallery","animeId","animeTitle","episode","media","cloudGallery","pinned"].filter(k=>Object.hasOwn(v,k))])||v.id!==id||v.visibility!=="private"||v.draft!==true||typeof v.spoiler!=="boolean"||!validTimestamp(v.createdAt)||typeof v.text!=="string"||v.text.length>4000)return false;
 if(v.pinned!==undefined&&v.pinned!==false||v.customDate!==undefined&&typeof v.customDate!=="boolean")return false;
 if(v.tags!==undefined&&(!Array.isArray(v.tags)||v.tags.length>10||v.tags.some(t=>typeof t!=="string"||!t.trim()||t.length>30)))return false;
 if(v.gallery!==undefined&&(!Array.isArray(v.gallery)||v.gallery.length<2||v.gallery.length>4||!v.gallery.every(feedUrl)||v.media!==undefined))return false;
 const cloud=m=>exact(m,["kind","mediaId","format"])&&m.kind==="cloudinary"&&typeof m.mediaId==="string"&&/^feed\/[a-f0-9]{32}\/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(m.mediaId)&&["jpg","png","gif","webp"].includes(m.format);
 if(v.media!==undefined&&!(cloud(v.media)||exact(v.media,["kind","url"])&&["image","video"].includes(v.media.kind)&&feedUrl(v.media.url)))return false;
 if(v.cloudGallery!==undefined&&(v.media?.kind!=="cloudinary"||!Array.isArray(v.cloudGallery)||v.cloudGallery.length>3||!v.cloudGallery.every(cloud)))return false;
 if(v.animeId!==undefined&&(!Number.isSafeInteger(v.animeId)||v.animeId<=0)||v.animeTitle!==undefined&&(typeof v.animeTitle!=="string"||v.animeTitle.length>500)||v.episode!==undefined&&(!Number.isSafeInteger(v.episode)||v.episode<=0))return false;
 return !!(v.text.trim()||v.media||v.gallery?.length);
}
const newChallengeId=id=>typeof id==="string"&&/^custom-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id);
function validNewChallenge(c){
 if(c?.blueprint!==undefined){try{validateBlueprint(c.blueprint);return exact(c,["id","createdAt","blueprint"])&&newChallengeId(c.id)&&validTimestamp(c.createdAt);}catch{return false;}}
 return exact(c,["id","name","kind","description","createdAt","criteria",...(c?.kind==="annual"?["year"]:[])])&&newChallengeId(c.id)&&validName(c.name)&&validDescription(c.description)&&validTimestamp(c.createdAt)&&["annual","permanent"].includes(c.kind)&&
 (c.kind==="annual"?Number.isInteger(c.year)&&c.year>=1900&&c.year<=2200:!Object.hasOwn(c,"year"))&&Array.isArray(c.criteria)&&c.criteria.length>=1&&c.criteria.length<=200&&c.criteria.every(k=>exact(k,["title","difficulty"])&&typeof k.title==="string"&&k.title===k.title.trim()&&k.title.length>0&&k.title.length<=500&&["easy","medium","hard"].includes(k.difficulty));
}
function withNewChallenges(projection,payload){
 const list=payload.newChallenges??[];
 if(!Array.isArray(list)||list.length>30||Object.hasOwn(payload,"newChallenges")&&payload.newChallenges===null)throw Error("Invalid new challenges");
 for(const c of list){
  if(!validNewChallenge(c)||projection.sections.challenges.some(r=>r.id===c.id)||projection.sections.criteriaPacks.some(r=>r.id===c.id+"-pack"))throw Error("Invalid new challenge");
  if(c.blueprint){
   const b=c.blueprint,groups=b.groups.map((g,i)=>({id:"g-"+(i+1),name:g.name,target:g.target}));
   const info={id:c.id,name:b.name,kind:b.kind,description:b.description,...(b.kind==="annual"?{year:b.year}:{}),groups,rules:b.rules,warnings:b.warnings,status:"active",createdAt:c.createdAt,updatedAt:c.createdAt};
   let order=0;
   const criteria=b.groups.flatMap((g,i)=>g.criteria.map(k=>{order++;return {...structuredClone(k),id:c.id+"-c-"+order,order,group:groups[i].id,difficulty:[],notes:"",assignedAnimeIds:[],candidateAnimeIds:[],status:"not_started",validationResult:null};}));
   projection.sections.challenges.push({id:c.id,payload:info});
   projection.sections.criteriaPacks.push({id:c.id+"-pack",payload:{id:c.id+"-pack",challengeId:c.id,source:"custom",criteria}});
   continue;
  }
  const {criteria,...info}=c;
  projection.sections.challenges.push({id:c.id,payload:{...info,status:"active",updatedAt:c.createdAt}});
  projection.sections.criteriaPacks.push({id:c.id+"-pack",payload:{id:c.id+"-pack",challengeId:c.id,source:"custom",criteria:criteria.map((k,i)=>({id:c.id+"-c-"+(i+1),title:k.title,sourceText:k.title,order:i+1,group:"Main",difficulty:[k.difficulty],notes:"",assignedAnimeIds:[],candidateAnimeIds:[],status:"not_started",validationMode:"manual",validationResult:null}))}});
 }
 return projection;
}
function withNinetiesSelections(projection,payload){
 const list=payload.ninetiesSelections??[];
 if(!Array.isArray(list)||list.length>75||Object.hasOwn(payload,"ninetiesSelections")&&payload.ninetiesSelections===null)throw Error("Invalid nineties selection");
 if(!list.length)return projection;
 const challenge=projection.sections.challenges.find(r=>r.id==="90s-decade")?.payload;
 if(challenge?.status!=="active")throw Error("Inactive nineties challenge");
 for(const item of list){
  if(!exact(item,["level","criterionId"])||!Object.hasOwn(NINETIES_TARGETS,item.level)||!Number.isSafeInteger(item.criterionId))throw Error("Invalid nineties selection");
  const source=NINETIES_CRITERIA.find(k=>k.id===item.criterionId);
  if(!source)throw Error("Unknown official criterion");
  const level=item.level,title="90's Decade — "+level[0].toUpperCase()+level.slice(1),id="90s-"+source.id;
  const packs=projection.sections.criteriaPacks.filter(r=>r.payload.challengeId==="90s-decade");
  const current=packs.flatMap(r=>r.payload.criteria.filter(k=>!k.retired&&k.difficulty?.includes(level)));
  if(current.length>=NINETIES_TARGETS[level]||current.some(k=>k.id===id||k.title===source.title))throw Error("Difficulty full or criterion already selected");
  const matching=packs.filter(r=>r.payload.source==="official_90s_catalog"&&(r.payload.title===title||r.id==="90s-"+level));
  if(matching.length>1)throw Error("Ambiguous official pack");
  let pack=matching[0];
  if(!pack){
   const packId="90s-"+level;
   if(projection.sections.criteriaPacks.some(r=>r.id===packId))throw Error("Conflicting official pack");
   pack={id:packId,payload:{id:packId,challengeId:"90s-decade",title,source:"official_90s_catalog",criteria:[]}};
   projection.sections.criteriaPacks.push(pack);
  }
  if(pack.payload.criteria.some(k=>k.id===id))throw Error("Protected criterion");
  pack.payload.criteria.push({id,order:source.id-1,sourceText:source.title,title:source.title,group:source.group,difficulty:[level],validationMode:"manual",automaticRule:null,manualInstructions:source.detail??"",status:"not_started",validationResult:null,assignedAnimeIds:[],notes:"",evidenceIds:[]});
 }
 return projection;
}
function challengeBaseline(state,payload){
 return withNinetiesSelections(withNewChallenges(structuredClone(state.projection),payload),payload);
}
export function projectDraft(state){
 if(!state?.projection||!state.metadata)throw Error("Verified account required");
 const draft=state.draft;
 const payload=draft?.payload??{format,version:1,baseSha256:state.metadata.sha256,challengeNames:[]};
 if(!exact(payload,["format","version","baseSha256","challengeNames",...["stackMetadata","feedText","seasonalChoices","askReplies","challengeOrder","criterionNotes","criterionAssignments","criterionManualValidations","criterionRuleValidations","newFeedDrafts","seasonalOverrides","stackOverrides","feedDraftOverrides","newChallenges","challengeManagement","favoriteYears","ninetiesSelections"].filter(k=>Object.hasOwn(payload,k))])||payload.format!==format||payload.version!==1||payload.baseSha256!==state.metadata.sha256||!Array.isArray(payload.challengeNames))throw Error("Invalid draft baseline");
 const projection=challengeBaseline(state,payload),byId=new Map(projection.sections.challenges.map(r=>[r.id,r])),seen=new Set();
 for(const change of payload.challengeNames){
  if(!exact(change,["id","name"])||!byId.has(change.id)||seen.has(change.id)||!validName(change.name))throw Error("Invalid draft edit");
  seen.add(change.id);
  const target=byId.get(change.id).payload;
  if(typeof target.name!=="string")throw Error("Unsupported challenge");
  target.name=change.name;
 }
 if(Object.hasOwn(payload,"challengeOrder")){
  if(!validOrder(payload.challengeOrder,projection.sections.challenges))throw Error("Invalid challenge order");
  projection.sections.challenges=payload.challengeOrder.map(id=>byId.get(id));
 }
 const stackEdits=Object.hasOwn(payload,"stackMetadata")?payload.stackMetadata:[];
 if(!Array.isArray(stackEdits))throw Error("Invalid stack edits");
 const stacks=new Map(projection.sections.stacks.map(r=>[r.id,r.payload])),stackSeen=new Set();
 for(const change of stackEdits){
  if(!exact(change,["id","title","description"])||!stacks.has(change.id)||stackSeen.has(change.id)||!validName(change.title)||!validDescription(change.description))throw Error("Invalid stack edit");
  stackSeen.add(change.id);const target=stacks.get(change.id);
  if(typeof target.title!=="string"||typeof target.description!=="string"||!Array.isArray(target.items))throw Error("Unsupported stack");
  target.title=change.title;target.description=change.description;
 }
 const stackOverrides=payload.stackOverrides??[];
 if(!Array.isArray(stackOverrides)||stackOverrides.length>200||Object.hasOwn(payload,"stackOverrides")&&payload.stackOverrides===null)throw Error("Invalid stack overrides");
 const overriddenStacks=new Set();
 for(const change of stackOverrides){
  if(!exact(change,["id","value"])||overriddenStacks.has(change.id)||!validStackOverride(change.id,change.value))throw Error("Invalid stack override");
  overriddenStacks.add(change.id);
  const index=projection.sections.stacks.findIndex(r=>r.id===change.id);
  if(change.value===null){if(index>=0)projection.sections.stacks.splice(index,1);}
  else if(index>=0)projection.sections.stacks[index].payload=structuredClone(change.value);
  else projection.sections.stacks.push({id:change.id,payload:structuredClone(change.value)});
 }
 const feedEdits=payload.feedText??[];
 if(!Array.isArray(feedEdits)||(Object.hasOwn(payload,"feedText")&&payload.feedText===null))throw Error("Invalid feed edits");
 const posts=new Map(projection.sections.feedPosts.map(r=>[r.id,r.payload])),feedSeen=new Set();
 for(const change of feedEdits){
  if(!exact(change,["id","text"])||!posts.has(change.id)||feedSeen.has(change.id)||!validFeedText(change.text))throw Error("Invalid feed edit");
  feedSeen.add(change.id);const target=posts.get(change.id);
  if(typeof target.text!=="string"||!target.text.trim()||target.text.length>5000)throw Error("Unsupported post");
  target.text=change.text;
 }
 const newPosts=Object.hasOwn(payload,"newFeedDrafts")?payload.newFeedDrafts:[];
 if(!Array.isArray(newPosts)||newPosts.length>100)throw Error("Invalid new feed drafts");
 const newIds=new Set();
 for(const p of newPosts){
  if(!exact(p,["id","text","createdAt"])||!validPrivatePostId(p.id)||posts.has(p.id)||newIds.has(p.id)||!validFeedText(p.text)||!validTimestamp(p.createdAt))throw Error("Invalid private feed draft");
  newIds.add(p.id);
 }
 projection.sections.feedPosts=[...newPosts.slice().reverse().map(p=>({id:p.id,payload:{...p,visibility:"private",draft:true,spoiler:false}})),...projection.sections.feedPosts];
 const feedDraftOverrides=payload.feedDraftOverrides??[];
 if(!Array.isArray(feedDraftOverrides)||feedDraftOverrides.length>100||Object.hasOwn(payload,"feedDraftOverrides")&&payload.feedDraftOverrides===null)throw Error("Invalid feed draft overrides");
 const draftSeen=new Set();
 for(const change of feedDraftOverrides){
  if(!exact(change,["id","value"])||!feedDraftId(change.id)||draftSeen.has(change.id)||change.value!==null&&!validAccountFeedDraft(change.id,change.value))throw Error("Invalid feed draft override");
  draftSeen.add(change.id);
  const index=projection.sections.feedPosts.findIndex(r=>r.id===change.id);
  if(index>=0&&!validAccountFeedDraft(change.id,projection.sections.feedPosts[index].payload))throw Error("Protected feed post");
  if(change.value===null){if(index>=0)projection.sections.feedPosts.splice(index,1);}
  else if(index>=0)projection.sections.feedPosts[index].payload=structuredClone(change.value);
  else if(validPrivatePostId(change.id))projection.sections.feedPosts.unshift({id:change.id,payload:structuredClone(change.value)});
  else throw Error("Unknown feed draft");
 }
 const choices=Object.hasOwn(payload,"seasonalChoices")?payload.seasonalChoices:[];
 if(!Array.isArray(choices))throw Error("Invalid seasonal edits");
 const choiceSeen=new Set(),planner=projection.workspace.seasonalPlanner;
 for(const change of choices){
  if(!exact(change,["id","choice"])||!Object.hasOwn(planner,change.id)||choiceSeen.has(change.id)||!validChoice(change.choice)||!supportedChoice(change.id,planner[change.id]))throw Error("Invalid seasonal edit");
  choiceSeen.add(change.id);planner[change.id].choice=change.choice;
 }
 const overrides=Object.hasOwn(payload,"seasonalOverrides")?payload.seasonalOverrides:[];
 if(!Array.isArray(overrides)||overrides.length>500)throw Error("Invalid planner overrides");
 const overrideSeen=new Set();
 for(const change of overrides){
  if(!exact(change,["id","value"])||overrideSeen.has(change.id)||!validSeasonalOverride(change.id,change.value))throw Error("Invalid planner override");
  overrideSeen.add(change.id);
  if(change.value===null)delete planner[change.id];else planner[change.id]=structuredClone(change.value);
 }
 const replies=Object.hasOwn(payload,"askReplies")?payload.askReplies:[];
 if(!Array.isArray(replies))throw Error("Invalid reply drafts");
 const questions=new Map(projection.sections.askPeco.map(r=>[r.id,r.payload])),replySeen=new Set();
 for(const reply of replies){
  if(!exact(reply,["id","text"])||!pendingQuestion(questions.get(reply.id))||replySeen.has(reply.id)||!validReply(reply.text)||!reply.text.trim())throw Error("Invalid reply draft");
  replySeen.add(reply.id);
 }
 projection.privateAskReplies=Object.fromEntries(replies.map(({id,text})=>[id,text]));
 const notes=Object.hasOwn(payload,"criterionNotes")?payload.criterionNotes:[];
 if(!Array.isArray(notes))throw Error("Invalid criterion notes");
 const noteSeen=new Set();
 for(const edit of notes){
  if(!exact(edit,["packId","id","notes"])||typeof edit.packId!=="string"||typeof edit.id!=="string"||!validNotes(edit.notes))throw Error("Invalid criterion note");
  const key=JSON.stringify([edit.packId,edit.id]),target=findCriterion(projection,edit.packId,edit.id);
  if(!target||noteSeen.has(key))throw Error("Invalid criterion note");
  noteSeen.add(key);target.notes=edit.notes;
 }
 const assignments=Object.hasOwn(payload,"criterionAssignments")?payload.criterionAssignments:[];
 if(!Array.isArray(assignments))throw Error("Invalid criterion assignments");
 const assignmentSeen=new Set(),edited=[];
 for(const edit of assignments){
  if(!exact(edit,["packId","id","ids"])||typeof edit.packId!=="string"||typeof edit.id!=="string"||!validAnimeIds(edit.ids))throw Error("Invalid criterion assignment");
  const key=JSON.stringify([edit.packId,edit.id]),target=findCriterion(projection,edit.packId,edit.id),pack=projection.sections.criteriaPacks.find(r=>r.id===edit.packId)?.payload;
  if(!canEditCriterionAssignments(target)||assignmentSeen.has(key)||typeof pack?.challengeId!=="string"||!pack.challengeId)throw Error("Unsupported criterion assignment");
  assignmentSeen.add(key);target.assignedAnimeIds=[...edit.ids];target.status=edit.ids.length?"in_progress":"not_started";
  if(target.candidateAnimeIds!==undefined)target.candidateAnimeIds=target.candidateAnimeIds.filter(id=>!edit.ids.includes(id));
  edited.push({pack,target});
 }
 for(const {pack,target} of edited){
  for(const {payload:other} of projection.sections.criteriaPacks){
   if(other.challengeId!==pack.challengeId)continue;
   if(!Array.isArray(other.criteria))throw Error("Unsupported challenge criteria");
   for(const c of other.criteria){
    if(c===target)continue;
    if(!Array.isArray(c?.assignedAnimeIds))throw Error("Unsupported challenge assignments");
    if(c.assignedAnimeIds.some(id=>target.assignedAnimeIds.includes(id)))throw Error("Duplicate anime assignment");
   }
  }
 }
 const validations=Object.hasOwn(payload,"criterionManualValidations")?payload.criterionManualValidations:[];
 if(!Array.isArray(validations))throw Error("Invalid manual validations");
 const validationSeen=new Set();
 for(const edit of validations){
  if(!exact(edit,["packId","id","ids","checkedAt"])||typeof edit.packId!=="string"||typeof edit.id!=="string"||!validAnimeIds(edit.ids)||!validTimestamp(edit.checkedAt))throw Error("Invalid manual validation");
  const key=JSON.stringify([edit.packId,edit.id]),target=findCriterion(projection,edit.packId,edit.id),pack=projection.sections.criteriaPacks.find(r=>r.id===edit.packId)?.payload;
  if(!canConfirmManualCriterion(target,byId.get(pack?.challengeId)?.payload)||validationSeen.has(key)||!sameOrder(edit.ids,target.assignedAnimeIds))throw Error("Unsupported manual validation");
  validationSeen.add(key);target.validationResult={ruleId:edit.id,status:"passed",manualConfirmed:true,message:"Validación manual confirmada por el usuario.",checkedAt:edit.checkedAt};target.status="completed";
 }
 projection.privateManualConfirmations=validations.map(({packId,id})=>({packId,id}));
 const ruleValidations=Object.hasOwn(payload,"criterionRuleValidations")?payload.criterionRuleValidations:[];
 if(!Array.isArray(ruleValidations))throw Error("Invalid rule validations");
 const ruleSeen=new Set();
 for(const edit of ruleValidations){
  if(!exact(edit,["packId","id","ids","manualConfirmed","checkedAt"])||typeof edit.packId!=="string"||typeof edit.id!=="string"||!validAnimeIds(edit.ids)||typeof edit.manualConfirmed!=="boolean"||!validTimestamp(edit.checkedAt))throw Error("Invalid rule validation");
  const key=JSON.stringify([edit.packId,edit.id]),target=findCriterion(projection,edit.packId,edit.id),pack=projection.sections.criteriaPacks.find(r=>r.id===edit.packId)?.payload;
  if(!canEvaluateCriterionRule(target,byId.get(pack?.challengeId)?.payload)||ruleSeen.has(key)||!sameOrder(edit.ids,target.assignedAnimeIds)||(target.validationMode==="automatic"&&edit.manualConfirmed))throw Error("Unsupported rule validation");
  ruleSeen.add(key);
  target.validationResult=evaluateSnapshotRule(target,projection,edit.manualConfirmed,edit.checkedAt);
  target.status=target.validationResult.status==="passed"?"completed":"pending_validation";
 }
 projection.privateRuleValidations=ruleValidations.map(({packId,id,manualConfirmed})=>({packId,id,manualConfirmed}));
 const management=payload.challengeManagement??[];
 if(!Array.isArray(management)||management.length>200||Object.hasOwn(payload,"challengeManagement")&&payload.challengeManagement===null)throw Error("Invalid challenge management");
 const managed=new Set();
 for(const edit of management){
  if(!exact(edit,["id",...["description","rules","archived"].filter(k=>Object.hasOwn(edit,k))])||!byId.has(edit.id)||managed.has(edit.id)||Object.hasOwn(edit,"description")&&!validDescription(edit.description)||Object.hasOwn(edit,"rules")&&(typeof edit.rules!=="string"||edit.rules.length>20000)||Object.hasOwn(edit,"archived")&&typeof edit.archived!=="boolean")throw Error("Invalid challenge management");
  managed.add(edit.id);const target=byId.get(edit.id).payload;
  if(Object.hasOwn(edit,"description")){target.description=edit.description;target.accountManagedDescription=true;}
  if(Object.hasOwn(edit,"rules")){target.rules=edit.rules;target.accountManagedRules=true;}
  if(edit.archived===true)target.accountArchived=true;
 }
 const favoriteEdits=payload.favoriteYears??[];
 if(!Array.isArray(favoriteEdits)||favoriteEdits.length>300||Object.hasOwn(payload,"favoriteYears")&&payload.favoriteYears===null)throw Error("Invalid favorite edits");
 const favoriteSeen=new Set();
 for(const edit of favoriteEdits){
  if(!exact(edit,["year","value"])||!validFavoriteYear(edit.year,edit.value)||favoriteSeen.has(edit.year))throw Error("Invalid favorite year");
  favoriteSeen.add(edit.year);
  projection.workspace.favorites??={};
  projection.workspace.favorites[String(edit.year)]=structuredClone(edit.value);
 }
 projection.managedChallengeNames=payload.challengeNames.map(r=>r.id);
 projection.workspace.criteriaPacks=projection.sections.criteriaPacks.map(r=>r.payload);
 projection.workspace.feedPosts=projection.sections.feedPosts.map(r=>r.payload);
 projection.workspace.stacks=projection.sections.stacks.map(r=>r.payload);
 projection.workspace.challenges=projection.sections.challenges.map(r=>r.payload);
 return {projection,revision:draft?.revision??0,payload:structuredClone(payload)};
}
export async function saveChallengeNameDraft({client,id,name,expectedRevision}){
 if(!validName(name)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid draft request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.challenges.find(r=>r.id===id);
 if(!target||typeof target.payload.name!=="string")throw Error("Unknown challenge");
 const base=challengeBaseline(state,current.payload).sections.challenges.find(r=>r.id===id).payload.name;
 const next={...current.payload,challengeNames:current.payload.challengeNames.filter(r=>r.id!==id)};
 if(name!==base)next.challengeNames.push({id,name});
 if(name===target.payload.name)return {ok:true,unchanged:true,...current};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveStackMetadataDraft({client,id,title,description,expectedRevision}){
 if(!validName(title)||!validDescription(description)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid stack request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.stacks.find(r=>r.id===id)?.payload,base=state.projection.sections.stacks.find(r=>r.id===id)?.payload;
 if(!target||typeof target.title!=="string"||typeof target.description!=="string"||!Array.isArray(target.items))throw Error("Unknown stack");
 if(title===target.title&&description===target.description)return {ok:true,unchanged:true,...current};
 if(current.payload.stackOverrides?.some(r=>r.id===id))return saveStackOverrideDraft({client,id,value:{...target,title,description},expectedRevision});
 const edits=(current.payload.stackMetadata??[]).filter(r=>r.id!==id);
 if(title!==base.title||description!==base.description)edits.push({id,title,description});
 const next={...current.payload,stackMetadata:edits};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveStackOverrideDraft({client,id,value,expectedRevision}){
 if(!validStackOverride(id,value)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid stack request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const find=p=>p.projection.sections.stacks.find(r=>r.id===id)?.payload??null;
 if(JSON.stringify(find(current))===JSON.stringify(value))return {ok:true,unchanged:true,...current};
 const overrides=(current.payload.stackOverrides??[]).filter(r=>r.id!==id);
 const without=projectDraft({...state,draft:{revision:expectedRevision,payload:{...current.payload,stackOverrides:overrides}}});
 if(JSON.stringify(find(without))!==JSON.stringify(value)){const index=(current.payload.stackOverrides??[]).findIndex(r=>r.id===id);overrides.splice(index<0?overrides.length:index,0,{id,value});}
 const next={...current.payload,stackOverrides:overrides};
 projectDraft({...state,draft:{revision:expectedRevision,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision);
}
export async function saveFeedTextDraft({client,id,text,expectedRevision}){
 if(!validFeedText(text)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid feed request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.feedPosts.find(r=>r.id===id)?.payload,base=state.projection.sections.feedPosts.find(r=>r.id===id)?.payload;
 if(current.payload.feedDraftOverrides?.some(p=>p.id===id)){if(!target)throw Error("Unknown or unsupported post");return saveAccountFeedDraft({client,id,value:{...target,text},expectedRevision});}
 if(!base&&current.payload.newFeedDrafts?.some(p=>p.id===id)){
  if(text===target?.text)return {ok:true,unchanged:true,...current};
  const next={...current.payload,newFeedDrafts:current.payload.newFeedDrafts.map(p=>p.id===id?{...p,text}:p)};
  return commitNewFeedDraft(client,current,next,expectedRevision);
 }
 if(typeof target?.text!=="string"||!validFeedText(base?.text))throw Error("Unknown or unsupported post");
 if(text===target.text)return {ok:true,unchanged:true,...current};
 const edits=(current.payload.feedText??[]).filter(r=>r.id!==id);
 if(text!==base.text)edits.push({id,text});
 const next={...current.payload,feedText:edits};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

async function commitNewFeedDraft(client,current,next,expectedRevision,readOptions){
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client,readOptions));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}
export async function saveAccountFeedDraft({client,id,value,expectedRevision}){
 if(!feedDraftId(id)||value!==null&&!validAccountFeedDraft(id,value)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid feed draft request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const find=p=>p.projection.sections.feedPosts.find(r=>r.id===id)?.payload??null;
 const target=find(current);
 if(target&&!validAccountFeedDraft(id,target))throw Error("Protected feed post");
 if(JSON.stringify(target)===JSON.stringify(value))return {ok:true,unchanged:true,...current};
 const overrides=(current.payload.feedDraftOverrides??[]).filter(r=>r.id!==id);
 const without=projectDraft({...state,draft:{revision:expectedRevision,payload:{...current.payload,feedDraftOverrides:overrides}}});
 if(JSON.stringify(find(without))!==JSON.stringify(value))overrides.push({id,value});
 const next={...current.payload,feedDraftOverrides:overrides};
 projectDraft({...state,draft:{revision:expectedRevision,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision);
}
export async function createFeedTextDraft({client,text,expectedRevision}){
 if(!validFeedText(text)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid private feed request");
 const current=projectDraft(await readAccountWithOrder(client));
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const drafts=current.payload.newFeedDrafts??[];
 if(drafts.length>=100)throw Error("Private draft limit");
 const id="private-feed:"+globalThis.crypto.randomUUID();
 if(current.projection.sections.feedPosts.some(p=>p.id===id))throw Error("Duplicate private post");
 const next={...current.payload,newFeedDrafts:[...drafts,{id,text,createdAt:new Date().toISOString()}]};
 return commitNewFeedDraft(client,current,next,expectedRevision);
}
export async function saveSeasonalChoiceDraft({client,id,choice,expectedRevision}){
 if(!validChoice(choice)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid seasonal request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const override=current.payload.seasonalOverrides?.find(r=>r.id===id);
 if(override){if(override.value===null)throw Error("Unknown or unsupported selection");return saveSeasonalOverrideDraft({client,id,value:{...override.value,choice},expectedRevision});}
 const planner=state.projection.workspace.seasonalPlanner;
 if(!Object.hasOwn(planner,id)||!supportedChoice(id,planner[id]))throw Error("Unknown or unsupported selection");
 const base=planner[id],target=current.projection.workspace.seasonalPlanner[id];
 if(choice===target.choice)return {ok:true,unchanged:true,...current};
 const edits=(current.payload.seasonalChoices??[]).filter(r=>r.id!==id);
 if(choice!==base.choice)edits.push({id,choice});
 const next={...current.payload,seasonalChoices:edits};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

// New selections and removals are reversible overlays; baseline and earlier choice edits stay intact.
// Explicit import adds missing selections only; existing account choices win.
export async function importSeasonalChoicesDraft({client,selections,expectedRevision}){
 if(!selections||typeof selections!=="object"||Array.isArray(selections)||Object.keys(selections).length>500||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||Object.entries(selections).some(([id,value])=>value===null||!validSeasonalOverride(id,value)))throw Error("Invalid planner import");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const planner=current.projection.workspace.seasonalPlanner;
 const missing=Object.entries(selections).filter(([id])=>!Object.hasOwn(planner,id));
 if(!missing.length)return {ok:true,unchanged:true,...current};
 const ids=new Set(missing.map(([id])=>id));
 const overrides=[...(current.payload.seasonalOverrides??[]).filter(r=>!ids.has(r.id)),...missing.map(([id,value])=>({id,value}))];
 const next={...current.payload,seasonalOverrides:overrides};
 projectDraft({...state,draft:{revision:expectedRevision,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision);
}
export async function saveSeasonalOverrideDraft({client,id,value,expectedRevision}){
 return saveSeasonalBatchDraft({client,changes:{[id]:value},expectedRevision});
}
// Apply a group of explicit status changes in one revision-checked encrypted draft.
// The imported snapshot and all other sections are preserved.
export async function saveSeasonalBatchDraft({client,changes,expectedRevision}){
 if(!changes||typeof changes!=="object"||Array.isArray(changes)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid planner request");
 const entries=Object.entries(changes);
 if(!entries.length||entries.length>100||entries.some(([id,value])=>!validSeasonalOverride(id,value)))throw Error("Invalid planner request");
 const options={pageSize:50};
 const state=await readAccountWithOrder(client,options),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const planner=current.projection.workspace.seasonalPlanner;
 const changed=entries.filter(([id,value])=>JSON.stringify(planner[id]??null)!==JSON.stringify(value));
 if(!changed.length)return {ok:true,unchanged:true,...current};
 const ids=new Set(changed.map(([id])=>id));
 const overrides=(current.payload.seasonalOverrides??[]).filter(r=>!ids.has(r.id));
 const basePayload={...current.payload,seasonalOverrides:overrides};
 const without=projectDraft({...state,draft:{revision:expectedRevision,payload:basePayload}});
 for(const [id,value] of changed)if(JSON.stringify(without.projection.workspace.seasonalPlanner[id]??null)!==JSON.stringify(value))overrides.push({id,value});
 const next={...current.payload,seasonalOverrides:overrides};
 projectDraft({...state,draft:{revision:expectedRevision,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision,options);
}
export async function saveAskReplyDraft({client,id,text,expectedRevision}){
 if(!validReply(text)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid reply request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.askPeco.find(r=>r.id===id)?.payload;
 if(!pendingQuestion(target))throw Error("Unknown or non-pending question");
 const reply=text.trim()?text:"";
 const edits=(current.payload.askReplies??[]).filter(r=>r.id!==id);
 if(reply===(current.payload.askReplies??[]).find(r=>r.id===id)?.text||(!reply&&edits.length===(current.payload.askReplies??[]).length))return {ok:true,unchanged:true,...current};
 if(reply)edits.push({id,text:reply});
 const next={...current.payload,askReplies:edits};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveChallengeOrderDraft({client,ids,expectedRevision}){
 if(!Array.isArray(ids)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid order request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const base=challengeBaseline(state,current.payload).sections.challenges,rows=current.projection.sections.challenges;
 if(!validOrder(ids,base))throw Error("Invalid challenge order");
 if(sameOrder(ids,rows.map(r=>r.id)))return {ok:true,unchanged:true,...current};
 const next={...current.payload};
 if(sameOrder(ids,base.map(r=>r.id)))delete next.challengeOrder;
 else next.challengeOrder=[...ids];
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveCriterionNotesDraft({client,packId,id,notes,expectedRevision}){
 if(typeof packId!=="string"||typeof id!=="string"||!validNotes(notes)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid criterion request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const base=findCriterion(challengeBaseline(state,current.payload),packId,id),target=findCriterion(current.projection,packId,id);
 if(!base||!target)throw Error("Unknown or unsupported criterion");
 if(notes===target.notes)return {ok:true,unchanged:true,...current};
 const edits=(current.payload.criterionNotes??[]).filter(r=>r.packId!==packId||r.id!==id);
 if(notes!==base.notes)edits.push({packId,id,notes});
 const next={...current.payload,criterionNotes:edits};
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function selectNinetiesCriterionDraft({client,level,criterionId,ids,expectedRevision}){
 if(!Object.hasOwn(NINETIES_TARGETS,level)||!Number.isSafeInteger(criterionId)||!validAnimeIds(ids)||ids.length!==1||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid official criterion request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const next={...current.payload,ninetiesSelections:[...(current.payload.ninetiesSelections??[]),{level,criterionId}]};
 const base=challengeBaseline(state,next);
 const id="90s-"+criterionId;
 const matches=base.sections.criteriaPacks.filter(r=>r.payload.challengeId==="90s-decade"&&r.payload.criteria.some(k=>k.id===id&&k.difficulty?.includes(level)));
 if(matches.length!==1)throw Error("Unverified official criterion");
 next.criterionAssignments=[...(current.payload.criterionAssignments??[]),{packId:matches[0].id,id,ids:[...ids]}];
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveCriterionAssignmentsDraft({client,packId,id,ids,expectedRevision}){
 if(typeof packId!=="string"||typeof id!=="string"||!validAnimeIds(ids)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid assignment request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const base=findCriterion(challengeBaseline(state,current.payload),packId,id),target=findCriterion(current.projection,packId,id);
 if(!canEditCriterionAssignments(base)||!canEditCriterionAssignments(target))throw Error("Unknown or protected criterion");
 if(sameOrder(ids,target.assignedAnimeIds))return {ok:true,unchanged:true,...current};
 const edits=(current.payload.criterionAssignments??[]).filter(r=>r.packId!==packId||r.id!==id);
 if(!sameOrder(ids,base.assignedAnimeIds))edits.push({packId,id,ids:[...ids]});
 const next={...current.payload,criterionAssignments:edits};
 try{projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});}
 catch(error){if(error.message==="Duplicate anime assignment")return {ok:false,invalid:true};throw error;}
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveCriterionManualValidationDraft({client,packId,id,confirmed,expectedRevision}){
 if(typeof packId!=="string"||typeof id!=="string"||typeof confirmed!=="boolean"||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid manual request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const pack=current.projection.sections.criteriaPacks.find(r=>r.id===packId)?.payload,challenge=current.projection.sections.challenges.find(r=>r.id===pack?.challengeId)?.payload;
 const target=findCriterion(current.projection,packId,id);
 const previous=current.payload.criterionManualValidations??[],existing=previous.find(r=>r.packId===packId&&r.id===id);
 if(challenge?.status!=="active"||!target||(!existing&&!canConfirmManualCriterion(target,challenge)))throw Error("Unknown or protected criterion");
 if(confirmed===!!existing)return {ok:true,unchanged:true,...current};
 const edits=previous.filter(r=>r.packId!==packId||r.id!==id);
 if(confirmed)edits.push({packId,id,ids:[...target.assignedAnimeIds],checkedAt:new Date().toISOString()});
 const next={...current.payload,criterionManualValidations:edits};
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveCriterionRuleValidationDraft({client,packId,id,evaluate,manualConfirmed=false,expectedRevision}){
 if(typeof packId!=="string"||typeof id!=="string"||typeof evaluate!=="boolean"||typeof manualConfirmed!=="boolean"||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid rule request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const pack=current.projection.sections.criteriaPacks.find(r=>r.id===packId)?.payload,challenge=current.projection.sections.challenges.find(r=>r.id===pack?.challengeId)?.payload;
 const target=findCriterion(current.projection,packId,id);
 const previous=current.payload.criterionRuleValidations??[],existing=previous.find(r=>r.packId===packId&&r.id===id);
 if(challenge?.status!=="active"||!target||(!existing&&!canEvaluateCriterionRule(target,challenge))||(target.validationMode==="automatic"&&manualConfirmed))throw Error("Unknown or protected criterion");
 if(!evaluate&&!existing)return {ok:true,unchanged:true,...current};
 const edits=previous.filter(r=>r.packId!==packId||r.id!==id);
 if(evaluate)edits.push({packId,id,ids:[...target.assignedAnimeIds],manualConfirmed,checkedAt:new Date().toISOString()});
 const next={...current.payload,criterionRuleValidations:edits};
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function createAccountChallengeDraft({client,id,name,kind,year,description,criteria,blueprint,expectedRevision}){
 const c=blueprint!==undefined?{id,createdAt:new Date().toISOString(),blueprint}:{id,name,kind,description,createdAt:new Date().toISOString(),criteria,...(kind==="annual"?{year}:{})};
 if(!validNewChallenge(c)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid new challenge request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 if(current.projection.sections.challenges.some(r=>r.id===id))throw Error("Challenge already exists");
 const next={...current.payload,newChallenges:[...(current.payload.newChallenges??[]),c]};
 if(Object.hasOwn(next,"challengeOrder"))next.challengeOrder=[...next.challengeOrder,id];
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 const saved=await client.saveDraft(expectedRevision,next);
 if(saved?.conflict===true)return {ok:false,conflict:true};
 if(saved?.ok!==true||saved.revision!==expectedRevision+1)throw Error("Unconfirmed draft save");
 const after=projectDraft(await readAccountWithOrder(client));
 if(after.revision!==saved.revision||JSON.stringify(after.payload)!==JSON.stringify(next))return {ok:false,conflict:true};
 return {ok:true,...after};
}

export async function saveChallengeManagementDraft({client,id,name,description,rules,archived,expectedRevision}){
 if(typeof id!=="string"||!Number.isSafeInteger(expectedRevision)||expectedRevision<0||name===undefined&&description===undefined&&rules===undefined&&archived===undefined||name!==undefined&&!validName(name)||description!==undefined&&!validDescription(description)||rules!==undefined&&(typeof rules!=="string"||rules.length>20000)||archived!==undefined&&typeof archived!=="boolean")throw Error("Invalid challenge management request");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const target=current.projection.sections.challenges.find(r=>r.id===id)?.payload;
 if(!target)throw Error("Unknown challenge");
 if((name===undefined||name===target.name)&&(description===undefined||description===(target.description??""))&&(rules===undefined||rules===(target.rules??""))&&(archived===undefined||archived===(target.accountArchived===true)))return {ok:true,unchanged:true,...current};
 const previous=current.payload.challengeManagement??[],prior=previous.find(r=>r.id===id)??{id};
 const change={...prior,...(description===undefined?{}:{description}),...(rules===undefined?{}:{rules}),...(archived===undefined?{}:{archived})};
 const next={...current.payload,challengeManagement:[...previous.filter(r=>r.id!==id),change]};
 if(name!==undefined){const base=challengeBaseline(state,current.payload).sections.challenges.find(r=>r.id===id).payload.name;next.challengeNames=current.payload.challengeNames.filter(r=>r.id!==id);if(name!==base)next.challengeNames.push({id,name});}
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision);
}

function validFavoriteYear(year,value){
 return Number.isInteger(year)&&year>=1900&&year<=2200&&exact(value,["candidateIds","winnerId"])&&validAnimeIds(value.candidateIds)&&(value.winnerId===null||value.candidateIds.includes(value.winnerId));
}
export async function saveFavoriteYearDraft({client,year,value,expectedRevision}){
 if(!validFavoriteYear(year,value)||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid favorite year");
 const state=await readAccountWithOrder(client),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 if(JSON.stringify(current.projection.workspace.favorites?.[String(year)])===JSON.stringify(value))return {ok:true,unchanged:true,...current};
 const next={...current.payload,favoriteYears:[...(current.payload.favoriteYears??[]).filter(r=>r.year!==year),{year,value:structuredClone(value)}]};
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision);
}

export async function saveFavoriteYearsDraft({client,edits,expectedRevision}){
 if(!Array.isArray(edits)||!edits.length||edits.length>300||new Set(edits.map(e=>e?.year)).size!==edits.length||!edits.every(e=>exact(e,["year","value"])&&validFavoriteYear(e.year,e.value))||!Number.isSafeInteger(expectedRevision)||expectedRevision<0)throw Error("Invalid favorite years");
 const state=await readAccountWithOrder(client,{pageSize:50}),current=projectDraft(state);
 if(current.revision!==expectedRevision)return {ok:false,conflict:true};
 const changes=edits.filter(e=>JSON.stringify(current.projection.workspace.favorites?.[String(e.year)])!==JSON.stringify(e.value));
 if(!changes.length)return {ok:true,unchanged:true,...current};
 const years=new Set(changes.map(e=>e.year));
 const next={...current.payload,favoriteYears:[...(current.payload.favoriteYears??[]).filter(r=>!years.has(r.year)),...structuredClone(changes)]};
 projectDraft({...state,draft:{revision:expectedRevision+1,payload:next}});
 return commitNewFeedDraft(client,current,next,expectedRevision,{pageSize:50});
}
