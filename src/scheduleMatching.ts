export type MalEntry = {node?:{id:number;title:string;alternative_titles?:{en?:string;ja?:string;synonyms?:string[]}};list_status?:{status?:string}};
const normalize=(s:string)=>s.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
export type Airing = {malId?:number;title:string; route:string; romaji?:string; english?:string; episodeDate:string; episodeNumber:number; imageVersionRoute?:string; airingStatus?:string; delayedUntil?:string; delayedText?:string; donghua?:boolean; airType?:string};
export function scheduleStatusFor(x:Airing,filterEntries:readonly MalEntry[]){
 const id=Number(x.malId);
 if(Number.isSafeInteger(id)&&id>0)return filterEntries.find(e=>e.node?.id===id)?.list_status?.status;
 const canonical=(s:string)=>normalize(s).replace(/(\d+)(?:st|nd|rd|th)\s+season\b/g,"season $1").replace(/[^\p{L}\p{N}]+/gu," ").trim();
 const titles=[x.title,x.romaji,x.english,x.route].filter((t):t is string=>typeof t==="string"&&!!t).map(t=>canonical(t.replace(/-/g," "))).filter(Boolean);
 const matches=filterEntries.filter(e=>e.node&&[e.node.title,e.node.alternative_titles?.en,e.node.alternative_titles?.ja,...(e.node.alternative_titles?.synonyms??[])].some(t=>typeof t==="string"&&titles.includes(canonical(t))));
 return matches.length===1?matches[0].list_status?.status:undefined;
}
