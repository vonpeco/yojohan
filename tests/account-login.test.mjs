import test from "node:test";
import assert from "node:assert/strict";
import {clientOptions,stagingRedirect,signIn,verifiedUser,authorizedUser,signOut} from "../account-sync/staging/login/auth.js";
test("account preview uses PKCE and its own session storage",()=>{const storage={};const c=clientOptions(storage).auth;assert.equal(c.flowType,"pkce");assert.equal(c.storage,storage);assert.equal(c.storageKey,"yojohan-auth-staging-v1");assert.equal(c.detectSessionInUrl,true);});
test("account preview rejects production and unknown origins",()=>{for(const origin of ["https://vonpeco.github.io","https://yojohan.net","https://www.yojohan.net","http://localhost"]){assert.throws(()=>stagingRedirect({origin,pathname:"/"},origin));}assert.throws(()=>stagingRedirect({origin:"https://wrong.example",pathname:"/"},"https://test.example"));assert.equal(stagingRedirect({origin:"https://test.example",pathname:"/login",search:"?code=secret"},"https://test.example"),"https://test.example/login");});
test("Google login uses exact redirect and no extra scopes",async()=>{await signIn({signInWithOAuth:async args=>{assert.deepEqual(args,{provider:"google",options:{redirectTo:"https://test.example/login"}});return {error:null};}},"https://test.example/login");await assert.rejects(()=>signIn({signInWithOAuth:async()=>({error:{message:"secret"}})},"https://test.example/login"),/No se pudo/);});
test("only server-verified users are displayed, never anonymous",async()=>{assert.deepEqual(await verifiedUser({getUser:async()=>({data:{user:{id:"test",email:"test@example.com"}},error:null})}),{id:"test",email:"test@example.com"});assert.equal(await verifiedUser({getUser:async()=>({data:{user:{id:"test",is_anonymous:true}}})}),null);assert.equal(await verifiedUser({getUser:async()=>({error:{message:"expired"}})}),null);});
test("sign out is scoped to current session",async()=>{await signOut({signOut:async args=>{assert.deepEqual(args,{scope:"local"});return {error:null};}});await assert.rejects(()=>signOut({signOut:async()=>({error:true})}));});

test("owner UI requires matching server identity and fails closed",async()=>{
 const auth={getUser:async()=>({data:{user:{id:"owner",email:"owner@example.com"}}}),getSession:async()=>({data:{session:{access_token:"fixture"}}})};
 assert.equal((await authorizedUser(auth,async(path,options)=>{assert.equal(path,"/api/session");assert.equal(options.headers.Authorization,"Bearer fixture");assert.equal(options.redirect,"error");return Response.json({userId:"owner"});})).id,"owner");
 await assert.rejects(()=>authorizedUser(auth,async()=>new Response(null,{status:403})),/no está autorizada/);
 await assert.rejects(()=>authorizedUser(auth,async()=>Response.json({userId:"another"})),/identidad/);
 await assert.rejects(()=>authorizedUser(auth,async()=>new Response(null,{status:503})),/servidor/);
});
