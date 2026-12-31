// The server uses the network address transiently, never transmits/stores it.
// A keyed daily sketch counts approximate distinct connections without retaining
// an IP, a full hash, a visit sequence, or a cross-day identifier.
import {isIP} from "node:net";
import {publicDomain} from "./referrer-domain.mjs";
export const slots=4096;
export const sections=new Set(["feed","challenges","schedule","seasonal-planner","stacks","ask-peco","statistics","history","favorites-by-year"]);
export const sources=new Set(["Direct / unknown","X","Google","YouTube","Reddit","MyAnimeList","Discord","Instagram","Facebook","Other site"]);
// Legacy detailed labels. Extended events may also include a minimized public domain.
export const referrers=new Set([...sources,"Facebook (l.facebook.com)","Facebook (lm.facebook.com)","Facebook (m.facebook.com)","Facebook (fb.me)","Messenger (messenger.com)","Instagram (l.instagram.com)"]);
export const browsers=new Set(["Facebook in-app","Instagram in-app","Messenger in-app","Edge","Opera","Samsung Internet","Firefox","Chrome","Safari","Other / unknown"]);
export const devices=new Set(["mobile","desktop","unknown"]);
export const offsetMs=3*60*60*1000;
export function utcDayOf(now){return now.toISOString().slice(0,10);}
export function dayOf(now){return utcDayOf(new Date(now.getTime()-offsetMs));}
export function hourOf(now){return String(new Date(now.getTime()-offsetMs).getUTCHours()).padStart(2,"0");}
// Label daily sketches by the UTC date on which the Argentine day ends.
// This preserves the sketch created shortly before local midnight on the old UTC release.
export function sketchDay(localDay){return utcDayOf(new Date(Date.parse(localDay+"T00:00:00Z")+86400000));}
function sourceOf(value,origin){
 try{
  const ref=new URL(value||"");if(!["https:","http:"].includes(ref.protocol)||ref.origin===origin)return "Direct / unknown";
  const host=ref.hostname.toLowerCase();
  for(const [name,domains] of [["X",["x.com","twitter.com","t.co"]],["Google",["google.com","google.com.ar"]],["YouTube",["youtube.com","youtu.be"]],["Reddit",["reddit.com","redd.it"]],["MyAnimeList",["myanimelist.net"]],["Discord",["discord.com","discord.gg"]],["Instagram",["instagram.com"]],["Facebook",["facebook.com","fb.com","fb.me","messenger.com"]]]){
   if(domains.some(d=>host===d||host.endsWith("."+d)))return name;
  }
  return "Other site";
 }catch{return "Direct / unknown";}
}
export function validExtendedReferrer(value,source){
 return referrers.has(value)||(source==="Other site"&&typeof value==="string"&&publicDomain(value)===value);
}
export function validRegion(value,country){
 return value==="Unknown"||(typeof value==="string"&&country!=="Unknown"&&value.startsWith(country+"-")&&/^[A-Z]{2}-[A-Z0-9]{1,3}$/.test(value));
}
function regionOf(trusted,country){
 const code=trusted?.countryRegion;
 if(typeof code!=="string")return "Unknown";
 const region=country+"-"+code.toUpperCase();
 return validRegion(region,country)?region:"Unknown";
}
function referrerDetail(value,source,extended=false){
 try{
  const host=new URL(value).hostname.toLowerCase();
  if(source==="Facebook"){
   if(["l.facebook.com","lm.facebook.com","m.facebook.com","fb.me"].includes(host))return "Facebook ("+host+")";
   if(host==="messenger.com"||host.endsWith(".messenger.com"))return "Messenger (messenger.com)";
  }
  if(source==="Instagram"&&host==="l.instagram.com")return "Instagram (l.instagram.com)";
  if(extended&&source==="Other site")return publicDomain(host)??source;
 }catch{}
 return source;
}
function browserOf(ua){
 if(/\bMessenger\b|FBAN\/Messenger|FBAN\/Orca/i.test(ua))return "Messenger in-app";
 if(/\bInstagram\b/i.test(ua))return "Instagram in-app";
 if(/FBAN\/|FBAV\/|FB_IAB\//i.test(ua))return "Facebook in-app";
 if(/\bEdg(?:e|A|iOS)?\//i.test(ua))return "Edge";
 if(/\b(?:OPR|Opera|OPT)\//i.test(ua))return "Opera";
 if(/SamsungBrowser\//i.test(ua))return "Samsung Internet";
 if(/\b(?:Firefox|FxiOS)\//i.test(ua))return "Firefox";
 if(/\b(?:Chrome|CriOS)\//i.test(ua))return "Chrome";
 if(/\bSafari\//i.test(ua))return "Safari";
 return "Other / unknown";
}
export async function dailySlot(ip,key,day){
 if(typeof ip!=="string"||!isIP(ip)||typeof key!=="string"||!(/^[0-9a-f]{64}$/i.test(key)))return null;
 // URL canonicalizes IPv6 spellings; never emit the canonicalized address.
 const canonical=isIP(ip)===6?new URL("http://["+ip+"]/").hostname:ip;
 const bytes=Uint8Array.from(key.match(/../g),x=>parseInt(x,16));
 const cryptoKey=await crypto.subtle.importKey("raw",bytes,{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const digest=new Uint8Array(await crypto.subtle.sign("HMAC",cryptoKey,new TextEncoder().encode("yojohan-visitors-sketch-v1\n"+day+"\n"+canonical)));
 // 12 bits only. Collisions are intentional. No full hash leaves this function.
 return ((digest[0]<<8)|digest[1])&(slots-1);
}
export async function classifyVisit(request,trusted,key,now=new Date(),{legacy=false,details=false,extended=false}={}){
 const url=new URL(request.url),h=request.headers;
 if(url.origin!=="https://yojohan.net"||request.method!=="GET")return null;
 if(h.get("sec-gpc")==="1"||h.get("dnt")==="1")return null;
 if((h.get("cookie")||"").split(";").some(c=>c.trim()==="yojohan-analytics-opt-out=1"))return null;
 if(/prefetch|prerender/i.test([h.get("purpose"),h.get("sec-purpose"),h.get("x-purpose")].join(" ")))return null;
 const dest=h.get("sec-fetch-dest");if(dest&&dest!=="document")return null;
 if(!/(?:^|,)\s*text\/html(?:[;,]|$)/i.test(h.get("accept")||""))return null;
 const path=url.pathname.replace(/^\/|\/$/g,"");if(path&&!sections.has(path)||trusted?.owner===true)return null;
 const ua=h.get("user-agent")||"";if(/bot|crawler|spider|slurp|facebookexternalhit|meta-externalagent|meta-externalfetcher|facebookcatalog/i.test(ua))return null;
 const device=/mobile|android|iphone/i.test(ua)?"mobile":ua?"desktop":"unknown";
 const country=/^[A-Z]{2}$/.test(trusted?.country??"")?trusted.country:"Unknown";
 const day=legacy?utcDayOf(now):dayOf(now);
 const source=sourceOf(h.get("referer"),url.origin);
 const event={day,page:path||"feed",country,source,device,slot:await dailySlot(trusted?.ip,key,legacy?day:sketchDay(day))};
 if(extended&&!legacy)return {...event,referrer:referrerDetail(h.get("referer"),source,true),browser:browserOf(ua),region:regionOf(trusted,country)};
 return details&&!legacy?{...event,referrer:referrerDetail(h.get("referer"),source),browser:browserOf(ua)}:event;
}
export function estimateConnections(occupied,measured){
 if(!occupied||!measured)return 0;
 if(occupied>=slots)return measured;
 return Math.min(measured,Math.max(occupied,Math.round(-slots*Math.log1p(-occupied/slots))));
}
