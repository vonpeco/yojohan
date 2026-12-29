import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../extensions/yojohan-x/background.js',import.meta.url),'utf8');
const site='https://yojohan.net';
function harness({existing=true,ready=true,pending=false,ack='success',stale=false}={}){
 const events=[],tabs=existing?[{id:1,url:site+'/stacks',status:'complete',active:true}]:[];
 let token,attempts=0,listener,actionListener;
 const chrome={
  tabs:{
   query:async()=>tabs,
   create:async options=>{events.push(['create',options]);return {id:2,url:site+'/',status:'complete'};},
   get:async id=>({id,url:site+'/',status:'complete'}),
   remove:async id=>events.push(['remove',id]),
   update:async(id,options)=>events.push(['update',id,options]),
  },
  scripting:{executeScript:async ({target,func,args})=>{
    if(args){
      token=args[1];events.push(['send',target.tabId,args[0],args[2]]);
      return [{result:true}];
    }
    if(func.toString().includes('data-yojohan-share-bridge')){
      if(!token)return [{result:{ready,pending,token:'old',state:'success'}}];
      attempts++;
      return [{result:{ready:true,pending:false,token:stale&&attempts===1?'old':token,state:ack}}];
    }
    return [{result:''}];
  }},
  runtime:{onMessage:{addListener:f=>listener=f}},
  action:{onClicked:{addListener:f=>actionListener=f},setBadgeText:async options=>events.push(['badge',options.text]),setTitle:async()=>{}}
 };
 const api=runInNewContext(source+'\n;({share,appTab,currentPostId})',{chrome,URL,crypto,Promise,setTimeout:f=>{f();}});
 return {...api,events,listener,actionListener,get attempts(){return attempts;}};
}
test('reuses verified open tab, confirms exact token and never closes owner tab',async()=>{
 const h=harness({stale:true});assert.equal((await h.share('123')).ok,true);
 assert.deepEqual(h.events,[['send',1,'123',true]]);assert.equal(h.attempts,2);
});
test('opens new tab without touching closed/unverified or pending existing tab, closes only sent tab',async()=>{
 for(const options of [{existing:false},{ready:false},{pending:true}]){
  const h=harness(options);assert.equal((await h.share('42')).ok,true);
  assert.equal(h.events[0][0],'create');assert.deepEqual(h.events[1],['send',2,'42',false]);assert.deepEqual(h.events[2],['remove',2]);
 }
});
test('failed exact token leaves owner tab visible and never closes it',async()=>{
 const h=harness({ack:'error'});assert.equal((await h.share('123')).ok,false);
 assert.equal(h.events[1][0],'update');assert.equal(h.events[1][1],1);assert.equal(h.events.some(x=>x[0]==='remove'),false);
});
test('accept only exact app origin and supported sections without another share',()=>{
 const h=harness();assert.equal(h.appTab({url:site+'/feed/'}),true);
 for(const url of [site+'/account/',site+'/feed?share-x=desktop-pending',site+'/#android-share-x=12','https://www.yojohan.net/','https://evil.test/','https://yojohan.net.evil.test/'])assert.equal(h.appTab({url}),false);
 let called=false;assert.equal(h.listener({type:'share',id:'123'},{url:'https://evil.test/'},()=>called=true),undefined);assert.equal(called,false);
});

test('toolbar accepts only exact X post routes, not timeline or other websites',()=>{
 const h=harness();
 for(const url of ['https://x.com/a/status/123','https://www.x.com/i/web/status/123','https://mobile.twitter.com/a/status/123/photo/1'])assert.equal(h.currentPostId(url),'123');
 for(const url of ['https://x.com/home','https://x.com/a/status/123/analytics','https://evil.test/a/status/123','http://x.com/a/status/123','https://x.com.evil.test/a/status/123'])assert.equal(h.currentPostId(url),null);
});

test('toolbar shares the active exact post and does not send timeline URLs',async()=>{
 const h=harness();
 await h.actionListener({id:8,url:'https://x.com/a/status/987'});
 assert.deepEqual(h.events,[['badge','…'],['send',1,'987',true],['badge','✓']]);
 const rejected=harness();
 await rejected.actionListener({id:8,url:'https://x.com/home'});
 assert.deepEqual(rejected.events,[['badge','!']]);
});

test('URL fallback rejects a stale route ID even from X',async()=>{
 const h=harness();let responded=false;
 const result=h.listener({type:'share',id:'123',route:true},{url:'https://x.com/a/status/456'},()=>responded=true);
 assert.equal(result,undefined);assert.equal(responded,false);assert.deepEqual(h.events,[]);
});
