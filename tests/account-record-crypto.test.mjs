import test from "node:test";
import assert from "node:assert/strict";
import {createAccountKey,recoverAccountKey,encryptRecord,decryptRecord} from "../account-sync/staging/record-crypto.mjs";
const alice="00000000-0000-4000-8000-000000000001",bob="00000000-0000-4000-8000-000000000002";
test("random recovery secret restores the same account key on another device",async()=>{
 const {key,recoveryCode,wrappedKey}=await createAccountKey(alice);
 assert.match(recoveryCode,/^[0-9a-f]{64}$/);
 assert.equal(key.extractable,false);
 assert.deepEqual(Object.keys(wrappedKey).sort(),["ciphertext","iv","version"]);
 const envelope=await encryptRecord(key,alice,"feedPosts","post1",{text:"private test"});
 assert.equal(JSON.stringify(envelope).includes("private test"),false);
 const recovered=await recoverAccountKey(alice,recoveryCode,wrappedKey);
 assert.equal(recovered.extractable,false);
 assert.deepEqual(await decryptRecord(recovered,alice,"feedPosts","post1",envelope),{text:"private test"});
 await assert.rejects(recoverAccountKey(alice,(recoveryCode[0]==="0"?"1":"0")+recoveryCode.slice(1),wrappedKey));
 await assert.rejects(recoverAccountKey(bob,recoveryCode,wrappedKey));
});
test("record binding rejects account, collection, ID and ciphertext substitutions",async()=>{
 const {key}=await createAccountKey(alice);
 const value={text:"historical version"};
 const a=await encryptRecord(key,alice,"feedPosts","post1",value);
 const b=await encryptRecord(key,alice,"feedPosts","post1",value);
 assert.notEqual(a.iv,b.iv);
 await assert.rejects(decryptRecord(key,bob,"feedPosts","post1",a));
 await assert.rejects(decryptRecord(key,alice,"stacks","post1",a));
 await assert.rejects(decryptRecord(key,alice,"feedPosts","post2",a));
 const tampered={...a,ciphertext:(a.ciphertext[0]==="A"?"B":"A")+a.ciphertext.slice(1)};
 await assert.rejects(decryptRecord(key,alice,"feedPosts","post1",tampered));
 // A historical envelope remains readable for its original immutable identity.
 assert.deepEqual(await decryptRecord(key,alice,"feedPosts","post1",a),value);
});
