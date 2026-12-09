// Server-side staging prototype only; never import into browser code.
// The caller must verify account identity AND legacy ownership before supplying workspaceId.
// No HTTP route is enabled here. Use isolated Cloudinary test credentials only.
const formats=new Set(["jpg","png","gif","webp"]);
const uuid="[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}";
export async function listHostedFixtureAssets(env,verifiedWorkspaceId,request=fetch){
 if(env.ACCOUNT_ENV!=="staging"||env.ACCOUNT_MEDIA_FIXTURES_ENABLED!=="true")throw Error("Media inventory disabled");
 if(typeof verifiedWorkspaceId!=="string"||!/^[a-f0-9]{32}$/.test(verifiedWorkspaceId))throw Error("Verified workspace required");
 const {CLOUDINARY_FIXTURE_CLOUD_NAME:cloud,CLOUDINARY_FIXTURE_API_KEY:key,CLOUDINARY_FIXTURE_API_SECRET:secret}=env;
 if(typeof cloud!=="string"||!/^[a-zA-Z0-9_-]+$/.test(cloud)||typeof key!=="string"||!key||typeof secret!=="string"||!secret||! /^[!-~]+$/.test(key)||! /^[!-~]+$/.test(secret)||key.includes(":"))throw Error("Fixture credentials unavailable");
 const prefix="feed/"+verifiedWorkspaceId+"/",pattern=new RegExp("^"+prefix+uuid+"$");
 const assets=new Map(),assetIds=new Set(),cursors=new Set();
 let cursor;
 for(let page=0;page<20;page++){
  const url=new URL("https://api.cloudinary.com/v1_1/"+cloud+"/resources/image/authenticated");
  url.searchParams.set("prefix",prefix);
  url.searchParams.set("max_results","100");
  if(cursor)url.searchParams.set("next_cursor",cursor);
  let response;
  try{response=await request(url,{method:"GET",headers:{Authorization:"Basic "+btoa(key+":"+secret),Accept:"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});}
  catch{throw Error("Media inventory unavailable");}
  if(!response.ok)throw Error("Media inventory unavailable");
  const data=await response.json();
  if(!Array.isArray(data?.resources)||data.resources.length>100)throw Error("Invalid inventory page");
  for(const r of data.resources){
   if(typeof r?.public_id!=="string"||!pattern.test(r.public_id)||r.type!=="authenticated"||r.resource_type!=="image"||!formats.has(r.format)||typeof r.asset_id!=="string"||!r.asset_id||assets.has(r.public_id)||assetIds.has(r.asset_id))throw Error("Unexpected or duplicate asset");
   assets.set(r.public_id,{kind:"cloudinary",mediaId:r.public_id,format:r.format});
   assetIds.add(r.asset_id);
  }
  if(!Object.hasOwn(data,"next_cursor")||data.next_cursor===null){
   return {complete:true,assets:[...assets.values()].sort((a,b)=>a.mediaId.localeCompare(b.mediaId))};
  }
  cursor=data.next_cursor;
  if(typeof cursor!=="string"||!cursor||cursor.length>2048||cursors.has(cursor)||!data.resources.length)throw Error("Invalid inventory cursor");
  cursors.add(cursor);
 }
 throw Error("Inventory exceeds staging page limit");
}
