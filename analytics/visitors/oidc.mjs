// Validate Vercel workload identity; never trust decoded claims alone.
const slug="madcapsoru-5271", team="team_7HEZyQbiTebUX4YS3mLRkzEW", project="prj_slIr1d1qJoqV32dz9z48gffo2ud0";
const issuers=new Set(["https://oidc.vercel.com","https://oidc.vercel.com/"+slug]);
// Only these two issuer endpoints are trusted. The relay belongs to the exact
// production project whose identity is already required below; no token or caller
// headers are sent to the relay, and signature verification remains mandatory.
const relayOrigin="https://yojohan.vercel.app";
const issuerModes=new Map([["global","https://oidc.vercel.com"],["team","https://oidc.vercel.com/"+slug]]);
const publicFetch=(url,options)=>fetch(url,options);
async function publicKeys(url,fetcher,timeoutMs){
 try{
  const response=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(timeoutMs),headers:{Accept:"application/json"}});
  if(!response.ok)return null;
  const raw=await response.text();
  if(raw.length>65536)return null;
  const data=JSON.parse(raw);
  if(!Array.isArray(data.keys)||data.keys.length>32)return null;
  const keys=data.keys.filter(k=>k&&k.kty==="RSA"&&typeof k.kid==="string"&&k.kid.length<=256&&k.kid.length>0&&typeof k.n==="string"&&/^[A-Za-z0-9_-]{256,1400}$/.test(k.n)&&typeof k.e==="string"&&/^[A-Za-z0-9_-]{1,16}$/.test(k.e)&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig")&&k.d===undefined&&k.p===undefined&&k.q===undefined).map(k=>({kty:k.kty,kid:k.kid,n:k.n,e:k.e,alg:"RS256",use:"sig"}));
  return keys.length?keys:null;
 }catch{return null;}
}
export async function relayVercelKeys(mode,fetcher=publicFetch){
 const issuer=issuerModes.get(mode);
 if(!issuer)return null;
 return publicKeys(issuer+"/.well-known/jwks",fetcher,3000);
}
const utf8=new TextEncoder();
function bytes(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid encoding");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),x=>x.charCodeAt(0));}
function obj(s){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes(s)));}
// Fixed diagnostics are used only by the production server-side probe.
export async function checkVercel(header,{fetcher=publicFetch,now=new Date(),allowRelay=false}={}){
 try{
  if(typeof header!=="string"||header.length>12000||!header.startsWith("Bearer "))return "malformed";
  const parts=header.slice(7).split(".");if(parts.length!==3)return "malformed";
  const [h,p,s]=parts,meta=obj(h),claims=obj(p),t=Math.floor(now.getTime()/1000);
  if(meta.alg!=="RS256"||typeof meta.kid!=="string"||!meta.kid||meta.crit!==undefined)return "header";
  if(!issuers.has(claims.iss))return "issuer";
  if(claims.aud!=="https://vercel.com/"+slug)return "audience";
  if(claims.sub!=="owner:"+slug+":project:yojohan:environment:production"||claims.owner_id!==team||claims.project_id!==project||claims.environment!=="production")return "scope";
  if(!Number.isSafeInteger(claims.exp)||!Number.isSafeInteger(claims.nbf)||!Number.isSafeInteger(claims.iat))return "time-claims";
  if(claims.exp<=t||claims.nbf>t+30||claims.iat>t+30||claims.exp<=claims.iat||claims.exp-claims.iat>86400)return "time-window";
  let allKeys=await publicKeys(claims.iss+"/.well-known/jwks",fetcher,allowRelay?1000:3500);
  if(!allKeys&&allowRelay){
   const mode=claims.iss===issuerModes.get("team")?"team":"global";
   allKeys=await publicKeys(relayOrigin+"/api/visitors/oidc-keys/"+mode,fetcher,3500);
  }
  if(!allKeys)return "keys-unavailable";
  const keys=allKeys.filter(k=>k.kid===meta.kid);
  if(keys.length!==1)return "key-mismatch";
  const key=await crypto.subtle.importKey("jwk",keys[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(s),utf8.encode(h+"."+p))?"verified":"signature";
 }catch{return "verification-error";}
}
export async function verifyVercel(header,options){return (await checkVercel(header,options))==="verified";}
