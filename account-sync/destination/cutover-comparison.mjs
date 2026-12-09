// Compare a verified fresh legacy migration plan against the decrypted destination.
// No storage, mutations, publication, or inference of deletions.
const object=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const canonical=x=>Array.isArray(x)?x.map(canonical):object(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const identity=(collection,id)=>JSON.stringify([collection,id]);
export function compareCutoverRecords(imported,plan){
 if(!Array.isArray(imported)||!Array.isArray(plan?.records)||!Number.isSafeInteger(plan.conflicts)||plan.conflicts<0)throw Error("Verified migration plan required");
 const destination=new Map(),legacy=new Map(),groups=new Map();
 function group(collection){if(typeof collection!=="string"||!collection)throw Error("Invalid collection");if(!groups.has(collection))groups.set(collection,{collection,same:0,changed:0,legacyOnly:0,destinationOnly:0,conflicts:0});return groups.get(collection);}
 for(const r of imported){if(typeof r.id!=="string"||!r.id||!object(r.payload))throw Error("Invalid destination record");const k=identity(r.collection,r.id);if(destination.has(k))throw Error("Duplicate destination");destination.set(k,r);group(r.collection);}
 for(const r of plan.records){if(typeof r.recordId!=="string"||!r.recordId||!Array.isArray(r.variants)||!r.variants.length||r.variants.some(v=>!object(v.payload)))throw Error("Invalid legacy record");const k=identity(r.collection,r.recordId);if(legacy.has(k))throw Error("Duplicate legacy record");legacy.set(k,r);group(r.collection);}
 let conflicts=0;
 for(const [k,r] of legacy){const g=group(r.collection),d=destination.get(k);if(r.variants.length!==1){g.conflicts++;conflicts++;}else if(!d)g.legacyOnly++;else if(JSON.stringify(canonical(r.variants[0].payload))===JSON.stringify(canonical(d.payload)))g.same++;else g.changed++;}
 if(conflicts!==plan.conflicts)throw Error("Conflict count mismatch");
 for(const [k,r] of destination)if(!legacy.has(k))group(r.collection).destinationOnly++;
 const collections=[...groups.values()].sort((a,b)=>a.collection.localeCompare(b.collection));
 const totals=Object.fromEntries(["same","changed","legacyOnly","destinationOnly","conflicts"].map(key=>[key,collections.reduce((n,g)=>n+g[key],0)]));
 return {collections,totals,recordsMatch:totals.changed===0&&totals.legacyOnly===0&&totals.destinationOnly===0&&totals.conflicts===0,readyForCutover:false};
}
