import test from "node:test";
import assert from "node:assert/strict";
import {loadChallengeAnimeCache,storeChallengeAnimeCache} from "../src/challengeAnimeCache.mjs";
import {readFileSync} from "node:fs";
test("public anime cache restores valid metadata without private fields",()=>{
 let raw;const storage={getItem:()=>raw,setItem:(_k,v)=>{raw=v;}};
 const posterUrl="https://cdn.myanimelist.net/images/anime/1/2.jpg";
 storeChallengeAnimeCache({1:{title:"Anime",posterUrl,notes:"secret"},2:{title:"Unsafe",posterUrl:"https://other.example/a.jpg"},3:{title:"Missing"}},storage);
 assert.deepEqual(loadChallengeAnimeCache(storage),{1:{title:"Anime",posterUrl}});
 assert.equal(raw.includes("secret"),false);
 raw="invalid";assert.deepEqual(loadChallengeAnimeCache(storage),{});
});
test("recovery updates visible metadata before the next request without restarting the effect",()=>{
 const src=readFileSync(new URL("../src/PublicPage.tsx",import.meta.url),"utf8");
 const start=src.indexOf("const missingIds="),end=src.indexOf("async function saveChallenge",start),block=src.slice(start,end);
 assert.ok(block.includes("originalChallenge?.categories"));
 assert.ok(block.includes("recoveredRef.current[id]?.posterUrl)continue"));
 assert.ok(block.indexOf("setRecoveredAnime(recoveredRef.current)")<block.indexOf("setTimeout(resolve,1100)"));
 assert.ok(block.includes("storeChallengeAnimeCache(recoveredRef.current)"));
 assert.ok(block.includes("[section,currentChallengeId,missingIds,recoveryRetry]"));
});
