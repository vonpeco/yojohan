// Isolated staging-only identity gate. No legacy or production data bindings.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function config(env) {
  const project=String(env.SUPABASE_URL??"").replace(/\/$/,"");
  const key=String(env.SUPABASE_PUBLISHABLE_KEY??"");
  const allowed=String(env.ACCOUNT_ALLOWED_SUBJECTS??"").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
  if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(project)||!key.startsWith("sb_publishable_")||!allowed.length||!allowed.every(x=>uuid.test(x)))return null;
  return {project,key,allowed:new Set(allowed)};
}
function result(status,userId=null){return {status,userId};}

// Verify the bearer token with the project's Auth server; never trust a
// locally decoded token or an identity supplied in a request body.
export async function verifyAccount(request,env,fetcher=fetch){
  const cfg=config(env);
  if(!cfg)return result(503);
  const header=request.headers.get("Authorization")??"";
  if(header.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(header))return result(401);
  try{
    const response=await fetcher(cfg.project+"/auth/v1/user",{
      method:"GET",headers:{apikey:cfg.key,Authorization:header,Accept:"application/json"},
      redirect:"manual",signal:AbortSignal.timeout(5000)
    });
    // Never follow redirects with an Authorization header. Manual mode also works on older Workers.
    if(response.status>=300&&response.status<400)return result(503);
    if(response.status===401||response.status===403)return result(401);
    if(!response.ok)return result(503);
    const user=await response.json();
    const id=typeof user?.id==="string"?user.id.toLowerCase():"";
    if(!uuid.test(id)||user.role!=="authenticated"||user.is_anonymous===true)return result(401);
    if(!cfg.allowed.has(id))return result(403);
    return result(200,id);
  }catch{return result(503);}
}

function json(data,status,origin){
  const headers={"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","Vary":"Origin","X-Content-Type-Options":"nosniff"};
  if(origin)headers["Access-Control-Allow-Origin"]=origin;
  return new Response(JSON.stringify(data),{status,headers});
}

export async function handleRequest(request,env,fetcher=fetch){
  // Fail closed unless explicitly enabled on the isolated staging Worker.
  if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_AUTH_ENABLED!=="true")return json({error:"Disabled"},503);
  const origin=request.headers.get("Origin");
  const allowedOrigin=env.ACCOUNT_STAGING_ORIGIN;
  // Never allow the existing production site to access this staging API.
  if(typeof allowedOrigin!=="string"||!(/^https:\/\/[a-z0-9-]+\.pages\.dev$/.test(allowedOrigin)||allowedOrigin==="https://yojohan-auth-staging.vercel.app")||origin&&origin!==allowedOrigin)return json({error:"Forbidden"},403);
  const url=new URL(request.url);
  if(url.pathname!=="/api/session"||url.search)return json({error:"Not found"},404,origin);
  if(request.method==="OPTIONS"){
    return new Response(null,{status:204,headers:{
      "Access-Control-Allow-Origin":allowedOrigin,"Access-Control-Allow-Methods":"GET, OPTIONS",
      "Access-Control-Allow-Headers":"Authorization","Access-Control-Max-Age":"300",
      "Cache-Control":"no-store","Vary":"Origin"
    }});
  }
  if(request.method!=="GET")return json({error:"Method not allowed"},405,origin);
  const auth=await verifyAccount(request,env,fetcher);
  if(auth.status!==200)return json({error:auth.status===503?"Authentication unavailable":"Access denied"},auth.status,origin);
  return json({userId:auth.userId},200,origin);
}

export default {fetch(request,env){return handleRequest(request,env);}};
