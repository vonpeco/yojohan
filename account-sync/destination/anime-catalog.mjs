const normalized=v=>typeof v==="string"?v.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().trim():"";
export function safeAnimeCover(value){
 if(typeof value!=="string")return "";
 try{const u=new URL(value);return u.protocol==="https:"&&u.hostname==="cdn.myanimelist.net"&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith("/images/anime/")&&!u.search&&!u.hash?u.href:"";}catch{return "";}
}
export function buildAnimeCatalog(projection,liveEntries=[]){
 const index=new Map();
 const add=(id,title,image,format,year,aliases=[])=>{
  if(!Number.isSafeInteger(id)||id<=0)return;
  const old=index.get(id),text=typeof title==="string"?title.trim():"",cover=safeAnimeCover(image);
  const titles=[...new Set([...(old?.aliases??[]),text,...aliases.filter(a=>typeof a==="string")].filter(Boolean))];
  index.set(id,{id,title:old?.title||text,image:old?.image||cover,format:old?.format||(typeof format==="string"?format:""),year:old?.year||(Number.isSafeInteger(year)&&year>0?year:null),aliases:titles});
 };
 for(const entry of [...liveEntries,...(projection?.workspace?.externalEntries??[])]){
  const n=entry?.node;if(!n)continue;
  add(n.id,n.title,n.main_picture?.medium??n.main_picture?.large,n.media_type??n.type,n.start_season?.year??(typeof n.start_date==="string"?Number(n.start_date.slice(0,4)):null),[n.alternative_titles?.en,n.alternative_titles?.ja,...(Array.isArray(n.alternative_titles?.synonyms)?n.alternative_titles.synonyms:[])]);
 }
 for(const {payload} of projection?.sections?.stacks??[])for(const a of Array.isArray(payload?.items)?payload.items:[])add(a?.id,a?.title,a?.image,a?.format,a?.year);
 for(const v of Object.values(projection?.workspace?.seasonalPlanner??{})){const a=v?.anime;add(a?.id,a?.title,a?.cover,a?.type,v?.year);}
 return [...index.values()].map(a=>({...a,title:a.title||"Anime MAL #"+a.id}));
}
export function searchAnimeCatalog(catalog,query,limit=20){
 const q=normalized(query);
 if(!q)return [];
 const link=q.match(/^https:\/\/(?:www\.)?myanimelist\.net\/anime\/(\d+)(?:\/[^?#]*)?(?:[?#].*)?$/);
 if(link||/^\d+$/.test(q)){const id=Number(link?.[1]??q);return catalog.filter(a=>a.id===id).slice(0,limit);}
 return catalog.filter(a=>[a.title,...a.aliases].some(t=>normalized(t).includes(q))).slice(0,limit);
}
