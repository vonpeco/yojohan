import test from "node:test";
import assert from "node:assert/strict";
import {buildAnimeCatalog,searchAnimeCatalog,safeAnimeCover} from "../account-sync/destination/anime-catalog.mjs";
const cover="https://cdn.myanimelist.net/images/anime/1/2.jpg";
test("catalog deduplicates by MAL ID and preserves canonical metadata",()=>{
 const projection={workspace:{externalEntries:[{node:{id:33,title:"Zéta Gundam",alternative_titles:{en:"Mobile Suit Zeta Gundam",synonyms:["Kidou Senshi Zeta"]},main_picture:{medium:cover},media_type:"tv",start_date:"1985-03-02"}}],seasonalPlanner:{a:{year:2027,anime:{id:45,title:"New anime",cover,type:"TV"}}}},sections:{stacks:[{payload:{items:[{id:33,title:"Zeta alternate",image:"https://other.test/img.png"},{id:34,title:"Another anime"}]}}]}};
 const before=structuredClone(projection),catalog=buildAnimeCatalog(projection);
 assert.equal(catalog.length,3);assert.deepEqual(projection,before);
 assert.equal(catalog[0].title,"Zéta Gundam");assert.equal(catalog[0].image,cover);assert.equal(catalog[0].year,1985);
 for(const query of ["zeta","Kidou Senshi","33","https://myanimelist.net/anime/33/Zeta_Gundam"])assert.deepEqual(searchAnimeCatalog(catalog,query).map(a=>a.id),[33]);
 assert.deepEqual(searchAnimeCatalog(catalog,""),[]);assert.deepEqual(searchAnimeCatalog(catalog,"999"),[]);
});
test("cover URLs permit only public HTTPS anime images from MAL CDN",()=>{
 assert.equal(safeAnimeCover(cover),cover);
 for(const value of ["http://cdn.myanimelist.net/images/anime/1.jpg","https://cdn.myanimelist.net.evil.test/images/anime/1.jpg","https://cdn.myanimelist.net/images/anime/1.jpg?secret=1","https://cdn.myanimelist.net/other/1.jpg","https://user@cdn.myanimelist.net/images/anime/1.jpg","javascript:alert(1)"])assert.equal(safeAnimeCover(value),"");
});
