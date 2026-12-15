import test from "node:test";
import assert from "node:assert/strict";
import {parseFavoriteMalId,includeFavorite,favoriteManualYear} from "../src/favoriteManual.mjs";
test("manual MAL ID and exact anime links are accepted",()=>{
 for(const raw of ["123"," 123 ","https://myanimelist.net/anime/123/Example","https://www.myanimelist.net/anime/123?x=1"])assert.equal(parseFavoriteMalId(raw),123);
 for(const raw of ["0","-123","1.2","9007199254740992","https://evil.test/anime/123","https://myanimelist.net.evil.test/anime/123","https://myanimelist.net/manga/123","https://myanimelist.net@evil.test/anime/123"])assert.equal(parseFavoriteMalId(raw),null);
});
test("manual inclusion is independent across years and never replaces the winner",()=>{
 const before={candidateIds:[2],winnerId:2};
 const a=includeFavorite(before,123);
 const b=includeFavorite({candidateIds:[],winnerId:null},123);
 assert.deepEqual(before,{candidateIds:[2],winnerId:2});
 assert.deepEqual(a,{candidateIds:[2,123],winnerId:2});
 assert.deepEqual(b,{candidateIds:[123],winnerId:null});
 assert.equal(includeFavorite(a,123),a);
 assert.equal(favoriteManualYear("1985"),1985);
 assert.equal(favoriteManualYear("1986"),1986);
 for(const raw of ["0","abcd","1899","2201","1985.5"])assert.equal(favoriteManualYear(raw),null);
});
