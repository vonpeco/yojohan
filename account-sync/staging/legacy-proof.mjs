// Experimental staging authorization primitive. No HTTP route or production bindings.
// verifiedOwner MUST come from the server's verified account session, never request JSON.
// stageDb and legacyReadDb must be distinct isolated staging databases.
import {deriveWorkspaceAuthKey,parseSyncCode,bytesToHex} from "../../src/cloudSync.js";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hex32=/^[a-f0-9]{32}$/;
const hex64=/^[a-f0-9]{64}$/;
const ttl=120000;
function validateOwner(owner){if(typeof owner!=="string"||!uuid.test(owner))throw Error("Verified account required");return owner.toLowerCase();}
function validateChallenge(c){
 if(!c||typeof c.workspaceId!=="string"||!hex32.test(c.workspaceId)||typeof c.nonce!=="string"||!hex64.test(c.nonce)||!Number.isSafeInteger(c.expiresAt))throw Error("Invalid challenge");
}
function message(owner,c){
 return new TextEncoder().encode(JSON.stringify(["yojohan-legacy-export-proof",1,validateOwner(owner),c.workspaceId,c.nonce,c.expiresAt]));
}
function decode(s){return Uint8Array.from(s.match(/../g),x=>parseInt(x,16));}
async function hmac(key,usage){return crypto.subtle.importKey("raw",decode(key),{name:"HMAC",hash:"SHA-256"},false,[usage]);}
export async function issueExportChallenge(stageDb,verifiedOwner,workspaceId,now=Date.now()){
 const owner=validateOwner(verifiedOwner);
 if(typeof workspaceId!=="string"||!hex32.test(workspaceId)||!Number.isSafeInteger(now))throw Error("Invalid workspace");
 const c={workspaceId,nonce:bytesToHex(crypto.getRandomValues(new Uint8Array(32))),expiresAt:now+ttl};
 const result=await stageDb.prepare("INSERT INTO account_export_challenges(nonce,user_id,workspace_id,expires_at) VALUES(?,?,?,?)").bind(c.nonce,owner,workspaceId,c.expiresAt).run();
 if(result.success!==true||result.meta?.changes!==1)throw Error("Challenge not saved");
 return c;
}
// Client only. Never return the legacy code or the derived legacy HMAC key.
export async function signExportChallenge(syncCode,verifiedOwner,c){
 validateChallenge(c);
 const legacy=typeof syncCode==="string"?parseSyncCode(syncCode):null;
 if(!legacy||legacy.id!==c.workspaceId)throw Error("Workspace mismatch");
 const key=await hmac(await deriveWorkspaceAuthKey(legacy.secret),"sign");
 return bytesToHex(new Uint8Array(await crypto.subtle.sign("HMAC",key,message(verifiedOwner,c))));
}
export async function consumeExportProof(stageDb,legacyReadDb,verifiedOwner,c,proof,now=Date.now()){
 const owner=validateOwner(verifiedOwner);
 validateChallenge(c);
 if(!Number.isSafeInteger(now)||c.expiresAt<now||c.expiresAt>now+ttl||typeof proof!=="string"||!hex64.test(proof))return false;
 if(stageDb===legacyReadDb)throw Error("Staging database separation required");
 const params=[c.nonce,owner,c.workspaceId,c.expiresAt,now];
 const where="nonce=? AND user_id=? AND workspace_id=? AND expires_at=? AND expires_at>=? AND consumed_at IS NULL";
 const challenge=await stageDb.prepare("SELECT nonce FROM account_export_challenges WHERE "+where).bind(...params).first();
 if(!challenge)return false;
 const legacy=await legacyReadDb.prepare("SELECT auth_key FROM awc_workspaces WHERE id=?").bind(c.workspaceId).first();
 if(typeof legacy?.auth_key!=="string"||!hex64.test(legacy.auth_key))return false;
 const valid=await crypto.subtle.verify("HMAC",await hmac(legacy.auth_key,"verify"),decode(proof),message(owner,c));
 if(!valid)return false;
 // Compare-and-set consumption prevents concurrent reuse. No legacy mutation.
 const result=await stageDb.prepare("UPDATE account_export_challenges SET consumed_at=? WHERE "+where).bind(now,...params).run();
 if(result.success!==true||![0,1].includes(result.meta?.changes))throw Error("Proof consumption unavailable");
 return result.meta.changes===1;
}
