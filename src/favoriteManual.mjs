export function parseFavoriteMalId(raw){
 const text=typeof raw==="string"?raw.trim():"";
 let id;
 if(/^\d+$/.test(text))id=Number(text);
 else try{
  const u=new URL(text);
  if(u.protocol!=="https:"||!["myanimelist.net","www.myanimelist.net"].includes(u.hostname)||u.username||u.password||u.port)return null;
  const match=/^\/anime\/(\d+)(?:\/|$)/.exec(u.pathname);
  if(match)id=Number(match[1]);
 }catch{return null;}
 return Number.isSafeInteger(id)&&id>0?id:null;
}
export function includeFavorite(value,id){
 if(!Number.isSafeInteger(id)||id<=0)throw Error("Invalid MAL ID");
 if(value.candidateIds.includes(id))return value;
 if(value.candidateIds.length>=500)throw Error("Límite de 500 candidatas por año.");
 return {...value,candidateIds:[...value.candidateIds,id]};
}
export function favoriteManualYear(raw){
 const s=typeof raw==="string"?raw.trim():"";
 return /^\d{4}$/.test(s)&&Number(s)>=1900&&Number(s)<=2200?Number(s):null;
}
