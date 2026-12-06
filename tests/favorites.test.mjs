import test from "node:test";
import assert from "node:assert/strict";
import {createBackupPayload,restoreBackupPayload,addFromBackup,previewBackup,validateStoredWorkspace} from "../src/backup.js";
const favorites={"1998":{candidateIds:[1,2],winnerId:1},"1999":{candidateIds:[3],winnerId:null}};
test("favorites survive backup round trip",()=>{const backup=createBackupPayload({favorites});assert.deepEqual(restoreBackupPayload(backup).favorites,favorites);assert.notEqual(backup.favorites,favorites);});
test("legacy backup can be restored",()=>{const backup=createBackupPayload({});delete backup.favorites;assert.deepEqual(restoreBackupPayload(backup).favorites,{});});
test("additive import preserves local winner and all candidates",()=>{const current=createBackupPayload({favorites});const incoming=createBackupPayload({favorites:{"1998":{candidateIds:[2,4],winnerId:4},"2000":{candidateIds:[5],winnerId:5}}});const combined=addFromBackup(current,incoming);assert.deepEqual(combined.favorites,{"1998":{candidateIds:[1,2,4],winnerId:1},"1999":{candidateIds:[3],winnerId:null},"2000":{candidateIds:[5],winnerId:5}});assert.ok(previewBackup(current,incoming).some(row=>row.label==="Favoritos por año"));});
test("invalid winner is rejected",()=>{assert.equal(validateStoredWorkspace({favorites:{"1998":{candidateIds:[1],winnerId:2}}},{}).ok,false);});
