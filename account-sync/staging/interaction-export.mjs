// Staging-only SQL export primitive; no HTTP route and no production database binding.
// Caller MUST independently verify Google identity AND legacy workspace ownership before calling.
// Never accept a workspace ID directly from an untrusted request as authorization.
const specs=[
 ["askQuestions","ask_questions","r.id,r.slug,r.question,r.answer,r.status,r.created_at,r.answered_at","r.id"],
 ["askSettings","ask_settings","r.slug,r.accepting","r.slug"],
 ["feedLikes","feed_likes","r.slug,r.post_id,r.visitor","r.slug,r.post_id,r.visitor"],
 ["feedComments","feed_comments","r.id,r.slug,r.post_id,r.name,r.body,r.created_at,r.status","r.id"],
 ["feedCommentSettings","feed_comment_settings","r.slug,r.post_id,r.accepting","r.slug,r.post_id"]
];
const LIMIT=2000;
export async function readInteractionSnapshot(db,verifiedLegacyWorkspaceId){
 if(typeof verifiedLegacyWorkspaceId!=="string"||!/^[a-f0-9]{32}$/.test(verifiedLegacyWorkspaceId))throw Error("Verified legacy workspace required");
 if(!db||typeof db.batch!=="function")throw Error("Backup database unavailable");
 const id=verifiedLegacyWorkspaceId;
 // One transaction per snapshot; see Cloudflare D1 Database batch API.
 const statements=[db.prepare("SELECT slug FROM awc_publications WHERE workspace_id=?").bind(id)];
 for(const [,table,fields,order] of specs){
  const from=" FROM "+table+" r JOIN awc_publications p ON p.slug=r.slug WHERE p.workspace_id=?";
  statements.push(db.prepare("SELECT COUNT(*) AS count"+from).bind(id));
  statements.push(db.prepare("SELECT "+fields+from+" ORDER BY "+order+" LIMIT ?").bind(id,LIMIT+1));
 }
 const responses=await db.batch(statements);
 if(!Array.isArray(responses)||responses.length!==statements.length||responses.some(r=>r?.success!==true||!Array.isArray(r.results)))throw Error("Incomplete interaction snapshot");
 const publications=responses[0].results;
 if(publications.length!==1||typeof publications[0].slug!=="string")throw Error("Legacy publication not verified");
 const slug=publications[0].slug;
 const snapshot={};
 for(let i=0;i<specs.length;i++){
  const [source]=specs[i];
  const countRows=responses[i*2+1].results,rows=responses[i*2+2].results;
  const count=countRows[0]?.count;
  if(countRows.length!==1||!Number.isSafeInteger(count)||count<0||count>LIMIT||rows.length!==count||rows.some(r=>r.slug!==slug))throw Error("Incomplete or oversized "+source);
  snapshot[source]={complete:true,recordCount:count,rows};
 }
 return snapshot;
}
