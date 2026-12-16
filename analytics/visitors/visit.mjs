// Pure request policy. No storage, network calls, or automatic activation.
import {isIP} from "node:net";
const sections=new Set(["feed","challenges","schedule","seasonal-planner","stacks","ask-peco","statistics","history","favorites-by-year"]);
export const retentionDays=30;
export function classifyVisit(request, trusted, now=new Date()){
 const url=new URL(request.url), h=request.headers;
 if(url.origin!=="https://yojohan.net"||request.method!=="GET")return null;
 if(h.get("sec-gpc")==="1"||h.get("dnt")==="1")return null;
 if((h.get("cookie")||"").split(";").some(c=>c.trim()==="yojohan-analytics-opt-out=1"))return null;
 if(/prefetch|prerender/i.test([h.get("purpose"),h.get("sec-purpose"),h.get("x-purpose")].join(" ")))return null;
 const dest=h.get("sec-fetch-dest");
 if(dest&&dest!=="document")return null;
 if(!/(?:^|,)\s*text\/html(?:[;,]|$)/i.test(h.get("accept")||""))return null;
 const path=url.pathname.replace(/^\/|\/$/g,"");
 if(path&&!sections.has(path))return null;
 if(trusted?.owner===true)return null;
 const ip=typeof trusted?.ip==="string"&&isIP(trusted.ip)?trusted.ip:null;
 const country=/^[A-Z]{2}$/.test(trusted?.country??"")?trusted.country:null;
 let source=null;
 try{const ref=new URL(h.get("referer")||"");if(["https:","http:"].includes(ref.protocol)&&ref.origin!==url.origin)source=ref.origin.slice(0,250);}catch{}
 const ua=h.get("user-agent")||"";
 const device=/bot|crawler|spider|slurp/i.test(ua)?"bot":/mobile|android|iphone/i.test(ua)?"mobile":ua?"desktop":"unknown";
 return {at:now.toISOString(),expiresAt:new Date(now.getTime()+retentionDays*86400000).toISOString(),page:path||"feed",ip,country,source,device};
}
export function maskIp(ip){
 if(isIP(ip)===4)return ip.split(".").slice(0,3).join(".")+".x";
 if(isIP(ip)===6)return "IPv6 · ocultada";
 return null;
}
