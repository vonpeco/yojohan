// Validate Vercel workload identity; never trust decoded claims alone.
const slug="madcapsoru-5271", team="team_7HEZyQbiTebUX4YS3mLRkzEW", project="prj_slIr1d1qJoqV32dz9z48gffo2ud0";
const issuers=new Set(["https://oidc.vercel.com","https://oidc.vercel.com/"+slug]);
const utf8=new TextEncoder();
function bytes(s){if(!/^[A-Za-z0-9_-]+$/.test(s))throw Error("Invalid encoding");return Uint8Array.from(atob(s.replace(/-/g,"+").replace(/_/g,"/").padEnd(Math.ceil(s.length/4)*4,"=")),x=>x.charCodeAt(0));}
function obj(s){return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes(s)));}
export async function verifyVercel(header,{fetcher=fetch,now=new Date()}={}){
 try{
  if(typeof header!=="string"||header.length>12000||!header.startsWith("Bearer "))return false;
  const parts=header.slice(7).split(".");if(parts.length!==3)return false;
  const [h,p,s]=parts,meta=obj(h),claims=obj(p),t=Math.floor(now.getTime()/1000);
  if(meta.alg!=="RS256"||typeof meta.kid!=="string"||!meta.kid||meta.crit!==undefined||!issuers.has(claims.iss)||claims.aud!=="https://vercel.com/"+slug||claims.sub!=="owner:"+slug+":project:yojohan:environment:production"||claims.owner_id!==team||claims.project_id!==project||claims.environment!=="production")return false;
  if(!Number.isSafeInteger(claims.exp)||!Number.isSafeInteger(claims.nbf)||!Number.isSafeInteger(claims.iat)||claims.exp<=t||claims.nbf>t+30||claims.iat>t+30||claims.exp<=claims.iat||claims.exp-claims.iat>86400)return false;
  const response=await fetcher(claims.iss+"/.well-known/jwks",{redirect:"error",signal:AbortSignal.timeout(3500)});
  if(!response.ok)return false;
  const data=await response.json(),keys=Array.isArray(data.keys)?data.keys.filter(k=>k.kid===meta.kid&&k.kty==="RSA"&&(!k.alg||k.alg==="RS256")&&(!k.use||k.use==="sig")):[];
  if(keys.length!==1)return false;
  const key=await crypto.subtle.importKey("jwk",keys[0],{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["verify"]);
  return await crypto.subtle.verify("RSASSA-PKCS1-v1_5",key,bytes(s),utf8.encode(h+"."+p));
 }catch{return false;}
}
