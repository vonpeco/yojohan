// A dedicated P-256 signing key is held only by the Vercel production environment.
// This pinned verification key is public; no network lookup or shared secret is needed.
// Rotation: deploy a new public key and update VISITORS_SIGNING_KEY_V1 together, while collection is disabled.
export const VISITORS_PUBLIC_KEY="MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEUdwUjEMTpyToq7X8+egVz62XSi8+AsFnE1+Zht4gFGGejwpRGmTC+gD2iRB4DLekHFr6h/hQwh+QywLmAxNk4Q==";
const encoder=new TextEncoder();
const curve={name:"ECDSA",namedCurve:"P-256"};
const algorithm={name:"ECDSA",hash:"SHA-256"};
const allowed=(method,path)=>method==="GET"&&path==="/internal/connection-check"||method==="POST"&&(path==="/internal/aggregate"||path==="/internal/aggregate-local"||path==="/internal/aggregate-detail"||path==="/internal/aggregate-v2");
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const b64url=bytes=>b64(bytes).replace(/=/g,"").replace(/\+/g,"-").replace(/\//g,"_");
function decode(value){return Uint8Array.from(atob(value),c=>c.charCodeAt(0));}
function unurl(value){return decode(value.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(value.length/4)*4,"="));}
const epoch=now=>Math.floor(now.getTime()/1000);
async function message(timestamp,nonce,method,path,body){
 const digest=b64url(await crypto.subtle.digest("SHA-256",encoder.encode(body)));
 return encoder.encode(["yojohan-visitors-production","v1",timestamp,nonce,method,path,digest].join("\n"));
}
export function parseVisitorSignature(header){
 if(typeof header!=="string")return null;
 const match=/^Yojohan-Signature v1\.(\d{10})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{86})$/.exec(header);
 if(!match)return null;
 return {timestamp:match[1],nonce:match[2],signature:match[3]};
}
export async function signVisitorRequest(privateKey,method,path,body="",now=new Date()){
 if(typeof privateKey!=="string"||privateKey.length<80||privateKey.length>512||!allowed(method,path)||typeof body!=="string"||encoder.encode(body).byteLength>2048||method==="GET"&&body!=="")throw Error("Signing unavailable");
 const timestamp=String(epoch(now));
 const nonce=b64url(crypto.getRandomValues(new Uint8Array(16)));
 const key=await crypto.subtle.importKey("pkcs8",decode(privateKey),curve,false,["sign"]);
 const signature=await crypto.subtle.sign(algorithm,key,await message(timestamp,nonce,method,path,body));
 return "Yojohan-Signature v1."+timestamp+"."+nonce+"."+b64url(signature);
}
export async function checkVisitorSignature(header,method,path,body="",{now=new Date(),publicKey=VISITORS_PUBLIC_KEY}={}){
 try{
  const parsed=parseVisitorSignature(header);
  if(!parsed||!allowed(method,path)||typeof body!=="string"||encoder.encode(body).byteLength>2048||method==="GET"&&body!=="")return "malformed";
  const time=Number(parsed.timestamp),current=epoch(now);
  if(!Number.isSafeInteger(time)||!Number.isFinite(current)||time>current+10||time<current-45)return "time-window";
  const signature=unurl(parsed.signature);
  if(signature.length!==64||b64url(signature)!==parsed.signature||b64url(unurl(parsed.nonce))!==parsed.nonce)return "malformed";
  const key=await crypto.subtle.importKey("spki",decode(publicKey),curve,false,["verify"]);
  return await crypto.subtle.verify(algorithm,key,signature,await message(parsed.timestamp,parsed.nonce,method,path,body))?"verified":"signature";
 }catch{return "verification-error";}
}
