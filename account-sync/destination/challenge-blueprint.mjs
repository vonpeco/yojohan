// Versioned import contract. Untrusted AI output is data, never executable code.
const exact=(v,required,optional=[])=>v&&typeof v==="object"&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const str=(v,max,empty=false)=>typeof v==="string"&&v.length<=max&&(empty||v.trim().length>0);
const fields=new Set(["title","titleEnglish","animeType","animeYear","animeSeason","animeStatus","contentRating","nsfw","episodeCount","genre","studio","source","malRating","malMembers","malPopularity","malRank","malScoringUsers","averageDurationMinutes","malId","malStatus","malScore","episodesWatched","startDate","finishDate"]);
const operators=new Set(["equals","not_equals","contains","greater_than","less_than","after","before","is_present"]);
function validLogic(g,depth=0){
 return depth<8&&exact(g,["combinator","conditions"],["id"])&&["AND","OR"].includes(g.combinator)&&Array.isArray(g.conditions)&&g.conditions.length>0&&g.conditions.length<=50&&g.conditions.every(c=>Array.isArray(c?.conditions)?validLogic(c,depth+1):exact(c,["field","operator"],["id","value"])&&fields.has(c.field)&&operators.has(c.operator)&&(c.operator==="is_present"||(["string","number","boolean"].includes(typeof c.value)&&String(c.value).length>0&&String(c.value).length<=500&&(!["greater_than","less_than"].includes(c.operator)||Number.isFinite(Number(c.value))))));
}
export function validateBlueprint(b){
 if(!exact(b,["version","name","kind","description","rules","groups","warnings"],["year"])||b.version!==1||!str(b.name,200)||b.name!==b.name.trim()||!["annual","permanent"].includes(b.kind)||!str(b.description,5000,true)||!str(b.rules,20000,true)||!Array.isArray(b.warnings)||b.warnings.length>50||!b.warnings.every(w=>str(w,1000))||
 (b.kind==="annual"?!(Number.isInteger(b.year)&&b.year>=1900&&b.year<=2200):Object.hasOwn(b,"year"))||!Array.isArray(b.groups)||b.groups.length<1||b.groups.length>40)throw Error("Formato del challenge inválido.");
 let count=0;const names=new Set();
 for(const g of b.groups){
  if(!exact(g,["name","target","criteria"])||!str(g.name,200)||g.name!==g.name.trim()||names.has(g.name)||!Array.isArray(g.criteria)||!g.criteria.length||!Number.isInteger(g.target)||g.target<1||g.target>g.criteria.length)throw Error("Categoría u objetivo inválido.");
  names.add(g.name);count+=g.criteria.length;
  for(const k of g.criteria){
   if(!exact(k,["title","sourceText","validationMode","automaticRule","manualInstructions"])||!str(k.title,500)||!str(k.sourceText,2000)||!str(k.manualInstructions,2000,true)||!["manual","automatic","mixed"].includes(k.validationMode)|| (k.validationMode==="manual"?k.automaticRule!==null:!validLogic(k.automaticRule)))throw Error("Consigna o regla de validación inválida.");
  }
 }
 if(count>200||JSON.stringify(b).length>80000)throw Error("El challenge supera el límite de importación.");
 return b;
}
export function parseBlueprint(text){
 if(typeof text!=="string"||text.length>100000)throw Error("Archivo de challenge demasiado grande.");
 let b;try{b=JSON.parse(text.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,""));}catch{throw Error("Pegá un JSON válido del challenge.");}
 return validateBlueprint(b);
}
export const blueprintPrompt=`Convert the following anime challenge rules into a single JSON object, no Markdown. Schema: {"version":1,"name":"Title","kind":"annual or permanent","year":2027,"description":"","rules":"global rules verbatim","warnings":["unresolved or unsupported requirements"],"groups":[{"name":"Original category name","target":1,"criteria":[{"title":"Short requirement","sourceText":"Exact original requirement","validationMode":"manual","automaticRule":null,"manualInstructions":"Conditions and exceptions"}]}]}. Omit year for permanent challenges. Groups are arbitrary; do not invent Easy/Medium/Hard when absent. When the source defines named difficulty levels, preserve EACH as a distinct group with its exact target. If levels select different counts from one explicitly shared pool, copy the complete pool into each level, retain the original targets, and preserve the source's rules on which levels must be completed; do not infer that all levels are mandatory or mutually exclusive, and do not transfer progress automatically. Preserve any cross-level anime reuse prohibition in warnings and level-specific eligibility in manual instructions. Do not arbitrarily partition the pool. Example only: Easy 15, Medium 25, Hard 35 from 51 criteria yields three groups of 51 criteria each, with targets 15, 25 and 35. Each target must be between 1 and the number of criteria in that group. This first format tracks each group independently; put cross-group choices, shared pools, dates, special scoring and any uncertain interpretation in warnings. Never invent missing rules or silently treat a partial interpretation as complete. Preserve original wording. Use manual validation unless explicitly asked for a supported automatic rule. No private account data or anime list is needed. Rules follow:\n\n`;
