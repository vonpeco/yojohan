// Staging-only repository. Callers must pass an already verified owner subject.
// No HTTP route, key recovery, or migration is enabled by this module.
const collections=new Set(["challenges","categories","missions","criteriaPacks","feedPosts","favorites","stacks","seasonalPlanner","settings","profiles","commands","dateOverrides","ruleTemplates","activityLog","externalEntries","media","askPeco","askSettings","feedLikes","feedComments","feedCommentSettings","publications"]);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function identity(owner,collection,id){
  if(typeof owner!=="string"||!uuid.test(owner)||!collections.has(collection)||typeof id!=="string"||!id.trim()||id.length>200)throw Error("Invalid record identity");
  return [owner.toLowerCase(),collection,id];
}
function revision(value,min=0){
  if(!Number.isSafeInteger(value)||value<min||value>=Number.MAX_SAFE_INTEGER)throw Error("Invalid revision");
  return value;
}
// Experimental opaque envelope only; the production key design remains undecided.
// Validate shape, never accept plaintext or keys as extra fields.
function envelope(value){
  if(!value||typeof value!=="object"||Array.isArray(value)||Object.keys(value).sort().join(",")!=="ciphertext,iv,version"||value.version!==1||
    typeof value.iv!=="string"||!/^[A-Za-z0-9+/]{16}$/.test(value.iv)||
    typeof value.ciphertext!=="string"||value.ciphertext.length<24||value.ciphertext.length>500000||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value.ciphertext))throw Error("Invalid encrypted envelope");
  return JSON.stringify({version:1,iv:value.iv,ciphertext:value.ciphertext});
}
const where="user_id=? AND collection=? AND record_id=?";
const now="strftime('%Y-%m-%dT%H:%M:%fZ','now')";
async function mutation(db,sql,args,next){
  // D1 mutation metadata may count trigger side effects (history/journal).
  // RETURNING identifies the changed account record itself, not auxiliary rows.
  const result=await db.prepare(sql+" RETURNING revision").bind(...args).all();
  if(result.success!==true||!Array.isArray(result.results))throw Error("Storage confirmation unavailable");
  if(result.results.length===0)return {ok:false,conflict:true};
  if(result.results.length!==1||result.results[0].revision!==next)throw Error("Unexpected mutation confirmation");
  return {ok:true,revision:next};
}
export async function saveRecord(db,owner,collection,id,expected,payload){
  const key=identity(owner,collection,id);
  revision(expected);
  const encrypted=envelope(payload);
  if(expected===0)return mutation(db,"INSERT INTO account_records(user_id,collection,record_id,payload) VALUES(?,?,?,?) ON CONFLICT(user_id,collection,record_id) DO NOTHING",[...key,encrypted],1);
  return mutation(db,`UPDATE account_records SET payload=?,revision=revision+1,updated_at=${now} WHERE ${where} AND revision=? AND deleted_at IS NULL`,[encrypted,...key,expected],expected+1);
}
export async function deleteRecord(db,owner,collection,id,expected){
  const key=identity(owner,collection,id);revision(expected,1);
  return mutation(db,`UPDATE account_records SET revision=revision+1,updated_at=${now},deleted_at=${now} WHERE ${where} AND revision=? AND deleted_at IS NULL`,[...key,expected],expected+1);
}
export async function restoreRecord(db,owner,collection,id,expected,sourceRevision){
  const key=identity(owner,collection,id);revision(expected,1);revision(sourceRevision,1);
  if(sourceRevision>=expected)throw Error("Restore requires a historical revision");
  // Copy a historical encrypted envelope into a NEW revision atomically.
  // Future encryption design must support restoration without binding the ciphertext to the mutable revision.
  const historic=`SELECT payload FROM account_record_history WHERE ${where} AND revision=? AND deleted_at IS NULL`;
  const source=[...key,sourceRevision];
  return mutation(db,`UPDATE account_records SET payload=(${historic}),revision=revision+1,updated_at=${now},deleted_at=NULL WHERE ${where} AND revision=? AND EXISTS (${historic})`,[...source,...key,expected,...source],expected+1);
}
export async function readRecord(db,owner,collection,id){
  return db.prepare(`SELECT record_id,revision,payload,updated_at,deleted_at FROM account_records WHERE ${where}`).bind(...identity(owner,collection,id)).first();
}
export async function readHistory(db,owner,collection,id,beforeRevision=Number.MAX_SAFE_INTEGER){
  if(!Number.isSafeInteger(beforeRevision)||beforeRevision<1)throw Error("Invalid history cursor");
  const result=await db.prepare(`SELECT revision,payload,updated_at,deleted_at FROM account_record_history WHERE ${where} AND revision<? ORDER BY revision DESC LIMIT 50`).bind(...identity(owner,collection,id),beforeRevision).all();
  if(result.success!==true||!Array.isArray(result.results))throw Error("History unavailable");
  return result.results;
}

// Read-only collection listing for history and trash navigation. Encrypted payloads
// remain opaque until decrypted on the client. Cursors are scoped by caller context.
export async function listRecords(db,owner,collection,{view="active",after=null,limit=25}={}){
 const [user,kind]=identity(owner,collection,"list");
 if(!["active","trash"].includes(view)||!Number.isSafeInteger(limit)||limit<1||limit>50||
   after!==null&&(typeof after!=="string"||!after.trim()||after.length>200))throw Error("Invalid record listing");
 const condition=view==="trash"?"deleted_at IS NOT NULL":"deleted_at IS NULL";
 const cursor=after===null?"":" AND record_id>?";
 const args=after===null?[user,kind,limit+1]:[user,kind,after,limit+1];
 const result=await db.prepare("SELECT record_id,revision,payload,updated_at,deleted_at FROM account_records WHERE user_id=? AND collection=? AND "+condition+cursor+" ORDER BY record_id COLLATE BINARY LIMIT ?").bind(...args).all();
 if(result.success!==true||!Array.isArray(result.results)||result.results.length>limit+1)throw Error("Record listing unavailable");
 const records=result.results.slice(0,limit);
 return {records,nextCursor:result.results.length>limit?records[records.length-1].record_id:null};
}

// Ordered, owner-scoped feed of exact historical revisions. Never advance a
// cursor if a journal entry cannot be resolved, or if the page is incomplete.
export async function readChanges(db,owner,{after=0,limit=25}={}){
 const [user]=identity(owner,"settings","journal");
 if(!Number.isSafeInteger(after)||after<0||!Number.isSafeInteger(limit)||limit<1||limit>50)throw Error("Invalid change cursor");
 const result=await db.prepare(`SELECT j.sequence,j.collection,j.record_id,j.revision,
 CASE WHEN r.revision=j.revision THEN r.payload ELSE h.payload END AS payload,
 CASE WHEN r.revision=j.revision THEN r.updated_at ELSE h.updated_at END AS updated_at,
 CASE WHEN r.revision=j.revision THEN r.deleted_at ELSE h.deleted_at END AS deleted_at
 FROM account_change_journal j
 JOIN account_records r ON r.user_id=j.user_id AND r.collection=j.collection AND r.record_id=j.record_id
 LEFT JOIN account_record_history h ON h.user_id=j.user_id AND h.collection=j.collection AND h.record_id=j.record_id AND h.revision=j.revision
 WHERE j.user_id=? AND j.sequence>? ORDER BY j.sequence LIMIT ?`).bind(user,after,limit+1).all();
 if(result.success!==true||!Array.isArray(result.results)||result.results.length>limit+1)throw Error("Change feed unavailable");
 let cursor=after;
 for(const row of result.results){
  if(!Number.isSafeInteger(row.sequence)||row.sequence<=cursor||typeof row.payload!=="string"||typeof row.updated_at!=="string")throw Error("Incomplete change feed");
  cursor=row.sequence;
 }
 const changes=result.results.slice(0,limit);
 return {changes,cursor:changes.at(-1)?.sequence??after,hasMore:result.results.length>limit};
}
