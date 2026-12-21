// Public X metadata only. Never store workspace records, credentials, or media blobs here.
const KEY="yojohan:public-x-preview:v1";
const TTL=30*60*1000, MAX_ENTRIES=80, MAX_ENTRY_CHARS=60_000, MAX_CHARS=1_200_000;
export type PublicXPreview={kind:"native"|"alternate";data:unknown};
type Entry=PublicXPreview&{at:number};
const entries=new Map<string,Entry>();
let hydrated=false, timer:ReturnType<typeof setTimeout>|undefined;
const validId=(id:string)=>/^[0-9]{1,25}$/.test(id);
function current(row:Entry|undefined):row is Entry{
 return !!row&&Number.isFinite(row.at)&&row.at<=Date.now()&&Date.now()-row.at<TTL&&(row.kind==="native"||row.kind==="alternate")&&!!row.data&&typeof row.data==="object";
}
function hydrate(){
 if(hydrated)return;hydrated=true;
 try{
  const raw=localStorage.getItem(KEY);
  if(raw&&raw.length<=MAX_CHARS){
   const rows=JSON.parse(raw);
   if(rows&&typeof rows==="object"&&!Array.isArray(rows)){
    for(const [id,value] of Object.entries(rows).slice(-MAX_ENTRIES)){
     const row=value as Entry;
     if(validId(id)&&current(row)&&JSON.stringify(row).length<=MAX_ENTRY_CHARS)entries.set(id,row);
    }
   }
  }
 }catch{/* Local caching is optional. */}
 if(typeof window!=="undefined")window.addEventListener("pagehide",()=>{if(timer!==undefined)flush()});
}
function flush(){
 if(timer!==undefined)clearTimeout(timer);timer=undefined;
 try{
  for(const [id,row] of entries)if(!current(row))entries.delete(id);
  while(entries.size>MAX_ENTRIES)entries.delete(entries.keys().next().value!);
  let raw=JSON.stringify(Object.fromEntries(entries));
  while(raw.length>MAX_CHARS&&entries.size){entries.delete(entries.keys().next().value!);raw=JSON.stringify(Object.fromEntries(entries));}
  localStorage.setItem(KEY,raw);
 }catch{/* Network results remain usable without disk storage. */}
}
function scheduleFlush(){if(timer!==undefined)clearTimeout(timer);timer=setTimeout(flush,150)}
export function readPublicXPreview(id:string):PublicXPreview|null{
 hydrate();
 const row=entries.get(id);
 return current(row)?{kind:row.kind,data:row.data}:null;
}
export function rememberPublicXPreview(id:string,preview:PublicXPreview){
 if(!validId(id))return;hydrate();
 const row={...preview,at:Date.now()};
 try{if(!current(row)||JSON.stringify(row).length>MAX_ENTRY_CHARS)return;}catch{return;}
 entries.delete(id);entries.set(id,row);
 while(entries.size>MAX_ENTRIES)entries.delete(entries.keys().next().value!);
 scheduleFlush();
}
export function forgetPublicXPreview(id:string){
 hydrate();if(entries.delete(id))scheduleFlush();
}
