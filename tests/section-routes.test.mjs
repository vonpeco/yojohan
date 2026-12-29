import test from "node:test";
import assert from "node:assert/strict";
import {sectionPaths,routeInfo,sectionFromLocation,sectionAddress,isLoginPath} from "../src/sectionRoutes.mjs";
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


import {site,isAccountAppLocation,consumeAppReturnPath,appReturnKey} from "../account-sync/destination/login/auth.mjs";
test("owner editing can restore from each official section but never another publication or recovery route",()=>{
 assert.equal(isAccountAppLocation(site,"/yojohan/"),true);
 for(const section of Object.keys(sectionPaths)){
  const path=sectionAddress("/yojohan/","vonpeco-challenges",section);
  assert.equal(isAccountAppLocation(site,path),true);
  assert.equal(isAccountAppLocation(site,path.slice(0,-1)),true);
  assert.equal(isAccountAppLocation(site,path,"?backup-inventory=1"),false);
  assert.equal(isAccountAppLocation("https://example.org",path),false);
 }
 for(const path of ["/","/yojohan-other/challenges/","/yojohan/account/","/yojohan/share/other/","/yojohan/challenges/extra","/yojohan/unknown/","/yojohan//challenges/","/yojohan/%63hallenges/"])assert.equal(isAccountAppLocation(site,path),false);
});
test("OAuth returns only to an official section and consumes the return marker once",()=>{
 const items=new Map();
 const storage={getItem:key=>items.get(key)??null,removeItem:key=>items.delete(key)};
 for(const [marker,expected] of [["1","/yojohan/"],["/yojohan/favorites-by-year/","/yojohan/favorites-by-year/"],["/yojohan/challenges/","/yojohan/challenges/"],["https://example.org/",null],["//example.org/",null],["/yojohan/account/",null],["/yojohan/challenges/?backup-inventory=1",null]]){
  items.set(appReturnKey,marker);
  assert.equal(consumeAppReturnPath(storage),expected);
  assert.equal(consumeAppReturnPath(storage),null);
 }
});

test("custom domain uses root routes and only exact same-origin return paths",()=>{
 const origin="https://yojohan.net";
 assert.equal(isAccountAppLocation(origin,"/"),true);
 for(const path of Object.values(sectionPaths)){
  assert.equal(isAccountAppLocation(origin,"/"+path+"/"),true);
  assert.equal(isAccountAppLocation(origin,"/"+path+"/","?backup-inventory=1"),false);
 }
 for(const path of ["/account/","/share/other/","/yojohan/","//challenges/","/challenges/extra","/%63hallenges/"])assert.equal(isAccountAppLocation(origin,path),false);
 for(const host of ["https://www.yojohan.net","https://yojohan.net.evil.test","http://yojohan.net"])assert.equal(isAccountAppLocation(host,"/"),false);
 const items=new Map(),storage={getItem:k=>items.get(k),removeItem:k=>items.delete(k)};
 for(const [marker,expected] of [["1","/"],["/seasonal-planner/","/seasonal-planner/"],["/yojohan/seasonal-planner/",null],["https://evil.test/",null],["//evil.test/",null]]){
  items.set(appReturnKey,marker);assert.equal(consumeAppReturnPath(storage,origin),expected);assert.equal(consumeAppReturnPath(storage,origin),null);
 }
});

test("unlisted owner login is recognized only at the exact route and allowed as a verified OAuth return",()=>{
 for(const [origin,base] of [["https://yojohan.net","/"],["https://vonpeco.github.io","/yojohan/"]]){
  for(const path of [base+"login",base+"login/"]){
   assert.equal(isLoginPath(path,base),true);
   assert.equal(routeInfo(path,base).publicRoute,false);
   assert.equal(isAccountAppLocation(origin,path),true);
   assert.equal(isAccountAppLocation(origin,path,"?backup-inventory=1"),false);
   assert.equal(isAccountAppLocation("https://example.org",path),false);
   const storage={getItem:()=>path,removeItem:()=>{}};
   assert.equal(consumeAppReturnPath(storage,origin),path);
  }
  for(const path of [base+"login/extra",base+"//login",base+"LOGIN",base+"share/login/"]){
   assert.equal(isLoginPath(path,base),false);
   assert.equal(isAccountAppLocation(origin,path),false);
  }
 }
 assert.equal(Object.values(sectionPaths).includes("login"),false);
});