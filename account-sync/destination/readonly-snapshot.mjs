// Read-only scan of the initial imported destination; fail closed on unexpected revisions.
const collections=new Set("categories missions challenges criteriaPacks feedPosts externalEntries ruleTemplates activityLog profiles commands favorites dateOverrides settings stacks seasonalPlanner publications askPeco askSettings feedLikes feedComments feedCommentSettings".split(" "));
export async function readImportedSnapshot(client,{onProgress=()=>{},expectedCount,includeDraft=false,pageSize=25}={}){
 if(!Number.isInteger(pageSize)||pageSize<1||pageSize>50)throw Error("Invalid page size");
 if(typeof client?.changes!=="function")throw Error("Read client required");
 const rows=[],seen=new Set();let after=0,draft=null;
 for(let i=0;i<1000;i++){
  const page=await client.changes({after,limit:pageSize});
  if(!Array.isArray(page?.changes)||page.changes.length>pageSize||typeof page.hasMore!=="boolean")throw Error("Invalid page");
  let cursor=after;
  for(const row of page.changes){
   if(!row||!collections.has(row.collection)||typeof row.id!=="string"||!row.id.trim()||row.id.length>200||!Number.isSafeInteger(row.sequence)||row.sequence<=cursor||!Number.isSafeInteger(row.revision)||row.revision<1||row.deletedAt!==null||!row.payload||typeof row.payload!=="object"||Array.isArray(row.payload))throw Error("Unexpected imported record");
   const identity=JSON.stringify([row.collection,row.id]);
   if(includeDraft&&row.collection==="settings"&&row.id==="account:workspace-draft:v1"){if(row.revision!==(draft?.revision??0)+1)throw Error("Incomplete draft history");draft={collection:row.collection,id:row.id,payload:row.payload,revision:row.revision};cursor=row.sequence;continue;}
   if(row.revision!==1||seen.has(identity))throw Error("Unexpected revision or duplicate record");
   seen.add(identity);rows.push({collection:row.collection,id:row.id,payload:row.payload});cursor=row.sequence;
  }
  if(page.cursor!==cursor||page.hasMore&&page.changes.length!==pageSize)throw Error("Incomplete page");
  onProgress(rows.length);
  if(!page.hasMore){
   if(expectedCount!==undefined&&rows.length!==expectedCount)throw Error("Unexpected total");
   return draft?[...rows,draft]:rows;
  }
  after=cursor;
 }
 throw Error("Scan limit exceeded");
}
export function summarizeImportedSnapshot(rows){
 const counts=new Map();
 for(const row of rows)counts.set(row.collection,(counts.get(row.collection)??0)+1);
 return [...counts].sort(([a],[b])=>a.localeCompare(b)).map(([collection,count])=>({collection,count}));
}
