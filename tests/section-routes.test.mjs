import test from "node:test";
import assert from "node:assert/strict";
import {sectionPaths,routeInfo,sectionFromLocation,sectionAddress} from "../src/sectionRoutes.mjs";
test("all public sections round trip with GitHub Pages base and root base",()=>{
 for(const base of ["/yojohan/","/"])for(const [section,path] of Object.entries(sectionPaths)){
  const address=sectionAddress(base,"vonpeco-challenges",section);
  assert.equal(address,base+path+"/");
  assert.deepEqual(routeInfo(address,base),{slug:"vonpeco-challenges",section,publicRoute:true});
  assert.equal(sectionFromLocation(address,base,""),section);
 }
});
test("legacy share and query links retain their publication slug",()=>{
 assert.deepEqual(routeInfo("/yojohan/share/other/","/yojohan/"),{slug:"other",section:undefined,publicRoute:true});
 assert.equal(sectionFromLocation("/yojohan/","/yojohan/","?stack=123"),"stacks");
 assert.equal(sectionFromLocation("/yojohan/share/other/","/yojohan/","?section=statistics"),"statistics");
 assert.equal(routeInfo("/yojohan/account/","/yojohan/").publicRoute,false);
});
