// Validate Vercel workload identity; never trust decoded claims alone.
const slug="madcapsoru-5271", team="team_7HEZyQbiTebUX4YS3mLRkzEW", project="prj_slIr1d1qJoqV32dz9z48gffo2ud0";
const issuers=new Set(["https://oidc.vercel.com","https://oidc.vercel.com/"+slug]);
const utf8=new TextEncoder();
function bytes(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid encoding");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),x=>x.charCodeAt(0));}
function obj(s){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes(s)));}
// Fixed diagnostics are used only by the production server-side probe.
export async function checkVercel(header,{fetcher=fetch,now=new Date()}={}){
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
  let response;
  try{response=await fetcher(claims.iss+"/.well-known/jwks",{redirect:"error",signal:AbortSignal.timeout(3500)});}catch{return "keys-unavailable";}
  if(!response.ok)return "keys-unavailable";
  const data=await response.json(),keys=Array.isArray(data.keys)?data.keys.filter(k=>k.kid===meta.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig")):[];
  if(keys.length!==1)return "key-mismatch";
  const key=await crypto.subtle.importKey("jwk",keys[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(s),utf8.encode(h+"."+p))?"verified":"signature";
 }catch{return "verification-error";}
}
export async function verifyVercel(header,options){return (await checkVercel(header,options))==="verified";}
