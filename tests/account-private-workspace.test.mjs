import test from "node:test";
import assert from "node:assert/strict";
import {animeLabel,workspaceTabs,mountPrivateWorkspace} from "../account-sync/destination/login/private-workspace.mjs";
const row=(id,payload)=>({id,payload});
function projection(){return {readOnly:true,recordCount:1076,sections:{feedPosts:[row("p",{text:"<script>private</script>"})],challenges:[row("c",{name:"AWC 2026"})],stacks:[row("s",{title:"Gundam",items:[{id:2,title:"Zeta"},{id:1,title:" "}]})],askPeco:[row("q",{question:"Question"})]},workspace:{seasonalPlanner:{"2027-winter-3":{anime:{id:3,title:"Title"},choice:"planning"}},dateOverrides:{}}};}
function rootFixture(){
 const doc={createElement(tag){return {tag,ownerDocument:doc,children:[],attributes:{},value:"",onclick:null,set textContent(v){this.value=v;this.children=[];},get textContent(){return this.value+this.children.map(c=>c.textContent).join("");},append(...children){this.children.push(...children);},replaceChildren(...children){this.value="";this.children=children;},setAttribute(k,v){this.attributes[k]=v;}};}};
 return doc.createElement("div");
}
test("nonblank anime labels and account section counts",()=>{assert.equal(animeLabel({id:1,title:" "}),"Anime MAL #1");assert.equal(animeLabel({id:2,title:"Zeta"}),"Zeta");assert.equal(animeLabel({}),"Título no disponible");assert.equal(workspaceTabs(projection()).find(t=>t.id==="stacks").count,1);assert.throws(()=>workspaceTabs({...projection(),readOnly:false}));});
test("private view navigates without collapsed stack titles and clears handlers on disposal",()=>{const root=rootFixture(),dispose=mountPrivateWorkspace(root,projection()),nav=root.children[2],body=root.children[3];assert.ok(body.textContent.includes("<script>private</script>"));nav.children.find(b=>b.textContent.startsWith("Stacks")).onclick();assert.ok(body.textContent.includes("Zeta"));assert.ok(body.textContent.includes("Anime MAL #1"));assert.ok(body.textContent.indexOf("Zeta")<body.textContent.indexOf("Anime MAL #1"));dispose();assert.equal(root.children.length,0);assert.ok(nav.children.every(b=>b.onclick===null));});

test("challenge editor requires explicit capability and sends the displayed revision",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 let dispose=mountPrivateWorkspace(root,p);
 const select=()=>root.children[2].children.find(b=>b.textContent.startsWith("Challenges")).onclick();
 select();assert.equal(root.children[3].children[0].children[0].children.length,1);dispose();
 dispose=mountPrivateWorkspace(root,p,{editor:{revision:3,save:async input=>{calls.push(input);const next=structuredClone(p);next.sections.challenges[0].payload.name=input.name;return {ok:true,revision:4,projection:next};}}});
 select();let controls=root.children[3].children[0].children[0].children.at(-1);
 controls.children[0].value="AWC edit";await controls.children[1].onclick();
 assert.deepEqual(calls,[{id:"c",name:"AWC edit",expectedRevision:3}]);assert.ok(root.textContent.includes("Borrador privado v4"));assert.ok(root.textContent.includes("AWC edit"));
 dispose();assert.equal(root.children.length,0);
});
test("stale draft save blocks another attempt until reload and preserves entered text",async()=>{
 const root=rootFixture(),calls=[];const dispose=mountPrivateWorkspace(root,projection(),{editor:{revision:2,save:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Challenges")).onclick();
 const [input,save,status]=root.children[3].children[0].children[0].children.at(-1).children;
 input.value="Local name";await save.onclick();assert.ok(status.textContent.includes("versión más reciente"));assert.equal(input.value,"Local name");assert.equal(save.disabled,true);await save.onclick();assert.equal(calls.length,1);dispose();assert.equal(save.onclick,null);
});

test("Stack editor sends only metadata with the current revision and leaves anime list visible",async()=>{
 const root=rootFixture(),p=projection(),calls=[];p.sections.stacks[0].payload.description="Original";
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveStack:async input=>{calls.push(input);const next=structuredClone(p);Object.assign(next.sections.stacks[0].payload,{title:input.title,description:input.description});return {ok:true,revision:3,projection:next};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Stacks")).onclick();
 const card=root.children[3].children[0],controls=card.children.find(e=>e.children.some(c=>c.tag==="textarea"));
 const [title,description,save]=controls.children;title.value="Edited";description.value="New description";await save.onclick();
 assert.deepEqual(calls,[{id:"s",title:"Edited",description:"New description",expectedRevision:2}]);assert.ok(root.textContent.includes("Zeta"));assert.ok(root.textContent.includes("Edited"));assert.ok(root.textContent.includes("Borrador privado v3"));dispose();
});

test("feed text editing requires capability and sends only text and revision",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 let dispose=mountPrivateWorkspace(root,p);
 assert.equal(root.children[3].children[0].children[0].children.some(c=>c.className==="account-draft-controls"),false);dispose();
 dispose=mountPrivateWorkspace(root,p,{editor:{revision:4,saveFeed:async input=>{calls.push(input);const next=structuredClone(p);next.sections.feedPosts[0].payload.text=input.text;return {ok:true,revision:5,projection:next};}}});
 const [input,save]=root.children[3].children[0].children[0].children.at(-1).children;
 input.value="Updated text";await save.onclick();
 assert.deepEqual(calls,[{id:"p",text:"Updated text",expectedRevision:4}]);assert.ok(root.textContent.includes("Updated text"));assert.ok(root.textContent.includes("Borrador privado v5"));dispose();
});
test("feed conflict preserves typed text and blocks repeated save",async()=>{
 const root=rootFixture(),calls=[];const dispose=mountPrivateWorkspace(root,projection(),{editor:{revision:2,saveFeed:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 const [input,save,status]=root.children[3].children[0].children[0].children.at(-1).children;
 input.value="Local edit";await save.onclick();assert.equal(input.value,"Local edit");assert.equal(save.disabled,true);assert.ok(status.textContent.includes("versión más reciente"));await save.onclick();assert.equal(calls.length,1);dispose();
});

test("planner editor exposes only valid statuses and sends the displayed revision",async()=>{
 const root=rootFixture(),p=projection(),id="2027-winter-3",calls=[];
 Object.assign(p.workspace.seasonalPlanner[id],{year:2027,season:"winter"});
 let dispose=mountPrivateWorkspace(root,p);
 const select=()=>root.children[2].children.find(b=>b.textContent.startsWith("Seasonal Planner")).onclick();
 select();assert.equal(root.children[3].children[0].children[0].children.length,2);dispose();
 dispose=mountPrivateWorkspace(root,p,{editor:{revision:4,saveSeasonal:async input=>{calls.push(input);const next=structuredClone(p);next.workspace.seasonalPlanner[id].choice=input.choice;return {ok:true,revision:5,projection:next};}}});
 select();const [input,save]=root.children[3].children[0].children[0].children.at(-1).children;
 assert.deepEqual(input.children.map(o=>o.value),["planning","considering","skipping"]);
 input.value="considering";await save.onclick();
 assert.deepEqual(calls,[{id,choice:"considering",expectedRevision:4}]);assert.ok(root.textContent.includes("Considering"));assert.ok(root.textContent.includes("Borrador privado v5"));dispose();
});
test("planner stale save blocks retries and preserves chosen status",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 Object.assign(p.workspace.seasonalPlanner["2027-winter-3"],{year:2027,season:"winter"});
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveSeasonal:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Seasonal Planner")).onclick();
 const [input,save,status]=root.children[3].children[0].children[0].children.at(-1).children;
 input.value="skipping";await save.onclick();assert.equal(input.value,"skipping");assert.equal(save.disabled,true);assert.ok(status.textContent.includes("versión más reciente"));await save.onclick();assert.equal(calls.length,1);dispose();
});

test("Ask Peco draft editor never exposes a publish action and only edits pending questions",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 p.sections.askPeco[0].payload.status="pending";
 p.sections.askPeco.push(row("done",{question:"Answered",status:"answered",answer:"Yes"}));
 p.privateAskReplies={q:"Saved draft"};
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveAsk:async input=>{calls.push(input);const next=structuredClone(p);next.privateAskReplies.q=input.text;return {ok:true,revision:3,projection:next};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Ask Peco")).onclick();
 const [pending,answered]=root.children[3].children[0].children;
 assert.equal(answered.children.some(c=>c.className==="account-draft-controls"),false);
 const controls=pending.children.at(-1),[,input,save]=controls.children;
 assert.equal(input.value,"Saved draft");assert.equal(save.textContent,"Guardar borrador privado");
 input.value="Updated reply";await save.onclick();
 assert.deepEqual(calls,[{id:"q",text:"Updated reply",expectedRevision:2}]);assert.equal(p.sections.askPeco[0].payload.status,"pending");assert.ok(root.textContent.includes("Borrador privado v3"));dispose();
});
test("Ask reply conflict preserves unsaved text and prevents retry",async()=>{
 const root=rootFixture(),p=projection(),calls=[];p.sections.askPeco[0].payload.status="pending";
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:1,saveAsk:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Ask Peco")).onclick();
 const [,input,save,status]=root.children[3].children[0].children[0].children.at(-1).children;
 input.value="Unsaved";await save.onclick();assert.equal(input.value,"Unsaved");assert.equal(save.disabled,true);assert.ok(status.textContent.includes("versión más reciente"));await save.onclick();assert.equal(calls.length,1);dispose();
});

test("challenge reorder moves one item, respects boundaries and sends current revision",async()=>{
 const root=rootFixture(),p=projection(),calls=[];p.sections.challenges.push(row("d",{name:"AWC 2027"}));
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:4,saveOrder:async input=>{calls.push(input);const next=structuredClone(p);next.sections.challenges=input.ids.map(id=>p.sections.challenges.find(r=>r.id===id));return {ok:true,revision:5,projection:next};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Challenges")).onclick();
 const [first,second]=root.children[3].children[0].children;
 const [up,down]=first.children.at(-1).children;assert.equal(up.disabled,true);assert.equal(second.children.at(-1).children[1].disabled,true);
 await down.onclick();assert.deepEqual(calls,[{ids:["d","c"],expectedRevision:4}]);
 const rows=root.children[3].children[0].children;assert.equal(rows[0].children[0].textContent,"AWC 2027");assert.equal(rows[1].children[0].textContent,"AWC 2026");dispose();
});
test("challenge reorder conflict prevents repeated saves",async()=>{
 const root=rootFixture(),p=projection(),calls=[];p.sections.challenges.push(row("d",{name:"AWC 2027"}));
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:1,saveOrder:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 root.children[2].children.find(b=>b.textContent.startsWith("Challenges")).onclick();
 const [,down,status]=root.children[3].children[0].children[0].children.at(-1).children;
 await down.onclick();assert.equal(down.disabled,true);assert.ok(status.textContent.includes("versión más reciente"));await down.onclick();assert.equal(calls.length,1);dispose();
});

test("criterion note editor preserves displayed assignment and status and sends pack identity",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.criteriaPacks=[row("pack",{title:"Rules",criteria:[{id:"c",title:"Rule",notes:"Original",status:"completed",assignedAnimeIds:[33]}]})];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveCriterionNotes:async input=>{calls.push(input);const next=structuredClone(p);next.sections.criteriaPacks[0].payload.criteria[0].notes=input.notes;return {ok:true,revision:3,projection:next};}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 assert.ok(root.textContent.includes("MAL #33"));assert.ok(root.textContent.includes("completed"));
 const [input,save]=root.children[3].children[1].children[0].children.at(-1).children;input.value="New note";await save.onclick();
 assert.deepEqual(calls,[{packId:"pack",id:"c",notes:"New note",expectedRevision:2}]);assert.ok(root.textContent.includes("New note"));assert.ok(root.textContent.includes("MAL #33"));dispose();
});

test("assignment editor sends MAL IDs, rejects duplicates and leaves validated criteria protected",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.criteriaPacks=[row("pack",{title:"Rules",challengeId:"a",criteria:[{id:"c",title:"Rule",notes:"",status:"not_started",assignedAnimeIds:[]},{id:"done",title:"Done",notes:"",status:"completed",assignedAnimeIds:[99],validationResult:{status:"passed"}}]})];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveAssignments:async input=>{calls.push(input);if(input.ids.includes(99))return {ok:false,invalid:true};const next=structuredClone(p);Object.assign(next.sections.criteriaPacks[0].payload.criteria[0],{assignedAnimeIds:input.ids,status:"in_progress"});return {ok:true,revision:3,projection:next};}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 const [pending,done]=root.children[3].children[1].children;
 assert.equal(done.children.some(c=>c.className==="account-draft-controls"),false);
 const [,input,save,status]=pending.children.at(-1).children;
 input.value="33,33";await save.onclick();assert.equal(calls.length,0);
 input.value="99";await save.onclick();assert.ok(status.textContent.includes("otra consigna"));assert.equal(save.disabled,false);
 input.value="33, 43";await save.onclick();assert.deepEqual(calls,[{packId:"pack",id:"c",ids:[99],expectedRevision:2},{packId:"pack",id:"c",ids:[33,43],expectedRevision:2}]);assert.ok(root.textContent.includes("MAL #33"));assert.ok(root.textContent.includes("Borrador privado v3"));dispose();
});

test("manual confirmation UI only allows eligible criteria and reopening new confirmations",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.challenges=[row("a",{name:"AWC",status:"active"})];
 const c={id:"c",title:"Manual",notes:"",status:"in_progress",validationMode:"manual",assignedAnimeIds:[33]};
 p.sections.criteriaPacks=[row("pack",{title:"Rules",challengeId:"a",criteria:[c,{...c,id:"auto",title:"Automatic",validationMode:"automatic"},{...c,id:"done",title:"Historical",status:"completed"}]})];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveManualValidation:async input=>{calls.push(input);const next=structuredClone(p);if(input.confirmed){next.sections.criteriaPacks[0].payload.criteria[0].status="completed";next.privateManualConfirmations=[{packId:"pack",id:"c"}];}return {ok:true,revision:2+calls.length,projection:next};}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 const [eligible,automatic,historical]=root.children[3].children[1].children;
 assert.equal(automatic.children.some(c=>c.className==="account-draft-controls"),false);assert.equal(historical.children.some(c=>c.className==="account-draft-controls"),false);
 const [,save]=eligible.children.at(-1).children;assert.equal(save.textContent,"Confirmar validación manual");await save.onclick();
 assert.deepEqual(calls,[{packId:"pack",id:"c",confirmed:true,expectedRevision:2}]);
 const [,reopen]=root.children[3].children[1].children[0].children.at(-1).children;
 assert.equal(reopen.textContent,"Reabrir validación privada");await reopen.onclick();
 assert.deepEqual(calls[1],{packId:"pack",id:"c",confirmed:false,expectedRevision:3});dispose();
});

test("mixed rule controls identify snapshot data and submit explicit manual confirmation",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.challenges=[row("a",{name:"AWC",status:"active"})];
 const c={id:"c",title:"Mixed",notes:"",status:"in_progress",validationMode:"mixed",assignedAnimeIds:[33],automaticRule:{combinator:"AND",conditions:[{field:"animeYear",operator:"equals",value:1998}]}};
 p.sections.criteriaPacks=[row("pack",{title:"Rules",challengeId:"a",criteria:[c,{...c,id:"done",status:"completed"}]})];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveRuleValidation:async input=>{calls.push(input);const next=structuredClone(p);if(input.evaluate){next.sections.criteriaPacks[0].payload.criteria[0].status="completed";next.sections.criteriaPacks[0].payload.criteria[0].validationResult={status:"passed",message:"Verified"};next.privateRuleValidations=[{packId:"pack",id:"c",manualConfirmed:input.manualConfirmed}];}return {ok:true,revision:2+calls.length,projection:next};}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 const [eligible,historical]=root.children[3].children[1].children;
 assert.equal(historical.children.some(c=>c.className==="account-draft-controls"),false);
 const controls=eligible.children.at(-1),[source,label,save]=controls.children;
 assert.ok(source.textContent.includes("no actualizados en vivo"));label.children[0].checked=true;await save.onclick();
 assert.deepEqual(calls,[{packId:"pack",id:"c",evaluate:true,manualConfirmed:true,expectedRevision:2}]);
 const reopened=root.children[3].children[1].children[0].children.at(-1).children.find(c=>c.textContent==="Reabrir comprobación privada");
 await reopened.onclick();assert.deepEqual(calls[1],{packId:"pack",id:"c",evaluate:false,manualConfirmed:false,expectedRevision:3});dispose();
});

test("catalog search fills assignment draft without saving or loading remote covers automatically",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.workspace.externalEntries=[{node:{id:44,title:"Zeta",main_picture:{medium:"https://cdn.myanimelist.net/images/anime/1/2.jpg"}}}];
 p.sections.criteriaPacks=[row("pack",{title:"Rules",challengeId:"a",criteria:[{id:"c",title:"Rule",notes:"",status:"not_started",assignedAnimeIds:[]}]})];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveAssignments:async input=>{calls.push(input);const next=structuredClone(p);next.sections.criteriaPacks[0].payload.criteria[0].assignedAnimeIds=input.ids;return {ok:true,revision:3,projection:next};}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 const controls=root.children[3].children[1].children[0].children.at(-1);
 const [,input,save,status,,query,find,results]=controls.children;
 query.value="Zeta";find.onclick();
 const result=results.children[0];assert.ok(result.textContent.includes("MAL #44"));assert.equal(result.children.some(c=>c.tag==="img"),false);
 result.children.find(c=>c.textContent==="Agregar Zeta").onclick();
 assert.equal(input.value,"44");assert.equal(calls.length,0);assert.ok(status.textContent.includes("Guardá"));
 result.children.find(c=>c.textContent==="Ver portada").onclick();const img=result.children.find(c=>c.tag==="img");assert.equal(img.referrerPolicy,"no-referrer");
 await save.onclick();assert.deepEqual(calls,[{packId:"pack",id:"c",ids:[44],expectedRevision:2}]);dispose();
});

test("MAL refresh enriches search without saving drafts and retains unsaved assignment fields",async()=>{
 const root=rootFixture(),p=projection(),calls=[],reads=[];
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.criteriaPacks=[row("pack",{title:"Rules",challengeId:"a",criteria:[{id:"c",title:"Rule",notes:"",status:"not_started",assignedAnimeIds:[]}]})];
 const before=structuredClone(p);
 const dispose=mountPrivateWorkspace(root,p,{loadCatalog:async({signal})=>{reads.push(signal);return [{node:{id:44,title:"New MAL title"}}]},editor:{revision:2,saveAssignments:async input=>{calls.push(input);throw Error("Unexpected save");}}});
 root.children[2].children.find(b=>b.textContent==="Más").onclick();
 const controls=root.children[4].children[1].children[0].children.at(-1);
 const [,input,,, ,query,find,results]=controls.children;
 input.value="33";query.value="New MAL";
 assert.equal(reads.length,0);await root.children[3].children[0].onclick();
 assert.equal(reads.length,1);assert.equal(input.value,"33");
 find.onclick();assert.ok(results.textContent.includes("New MAL title"));
 results.children[0].children.find(c=>c.textContent==="Agregar New MAL title").onclick();
 assert.equal(input.value,"33, 44");assert.equal(calls.length,0);assert.deepEqual(p,before);dispose();
});
test("MAL refresh is aborted when the workspace is disposed",async()=>{
 const root=rootFixture(),p=projection();let captured;
 const dispose=mountPrivateWorkspace(root,p,{loadCatalog:({signal})=>new Promise((resolve,reject)=>{captured=signal;signal.addEventListener("abort",()=>reject(Error("aborted")));})});
 const pending=root.children[3].children[0].onclick();assert.equal(captured.aborted,false);dispose();await pending;assert.equal(captured.aborted,true);assert.equal(root.children.length,0);
});

test("Stack cards retain item order and disclose imported progress with opt-in safe covers",()=>{
 const root=rootFixture(),p=projection();
 Object.assign(p.sections.stacks[0].payload.items[0],{completed:true,image:"https://cdn.myanimelist.net/images/anime/1/2.jpg"});
 Object.assign(p.sections.stacks[0].payload.items[1],{completed:false,image:"https://untrusted.example/images/anime/1.jpg"});
 const before=structuredClone(p),dispose=mountPrivateWorkspace(root,p);
 root.children[2].children.find(b=>b.textContent.startsWith("Stacks")).onclick();
 const card=root.children[3].children[0],progress=card.children.find(c=>c.tag==="progress"),mosaic=card.children.find(c=>c.className==="account-cover-mosaic"),show=card.children.find(c=>c.textContent==="Ver portadas");
 assert.equal(progress.value,1);assert.equal(progress.max,2);assert.equal(mosaic.children.length,0);
 show.onclick();assert.equal(mosaic.children.length,1);assert.equal(mosaic.children[0].referrerPolicy,"no-referrer");assert.equal(mosaic.children[0].alt,"Zeta");
 assert.ok(card.textContent.includes("1/2 vistos"));assert.deepEqual(p,before);dispose();
});
test("Challenge cards show only their own active criteria and open scoped detail",()=>{
 const root=rootFixture(),p=projection();p.sections.challenges.push(row("d",{name:"Other challenge"}));
 for(const k of ["activityLog","profiles","commands","externalEntries","feedComments","publications","categories","missions","ruleTemplates"])p.sections[k]=[];
 p.sections.criteriaPacks=[row("p1",{title:"First pack",challengeId:"c",criteria:[{id:"one",title:"First criterion",status:"completed"},{id:"two",title:"Second criterion",status:"not_started"},{id:"old",title:"Retired",status:"completed",retired:true}]}),row("p2",{title:"Other pack",challengeId:"d",criteria:[{id:"three",title:"Other criterion",status:"completed"}]})];
 const dispose=mountPrivateWorkspace(root,p);
 root.children[2].children.find(b=>b.textContent.startsWith("Challenges")).onclick();
 const card=root.children[3].children[0].children[0],detail=card.children.find(c=>c.className==="account-challenge-progress");
 assert.equal(detail.children[1].max,2);assert.equal(detail.children[1].value,1);detail.children[2].onclick();
 assert.ok(root.children[3].textContent.includes("First criterion"));assert.ok(!root.children[3].textContent.includes("Other criterion"));
 root.children[3].children[0].onclick();assert.ok(root.children[3].textContent.includes("AWC 2026"));dispose();
});

test("Feed cards preserve imported text and metadata and do not embed external media automatically",()=>{
 const root=rootFixture(),p=projection();
 Object.assign(p.sections.feedPosts[0].payload,{text:"https://x.com/example/status/123?s=20",animeTitle:"Example anime",episode:4,pinned:true,draft:true,visibility:"private",createdAt:"2026-01-01T12:00:00Z",tags:["anime"],gallery:["https://untrusted.example/image.jpg"]});
 const before=structuredClone(p),dispose=mountPrivateWorkspace(root,p);
 const item=root.children[3].children[0].children[0],link=item.children.find(c=>c.tag==="a");
 assert.ok(item.textContent.includes("Publicación fijada"));assert.ok(item.textContent.includes("Borrador"));assert.ok(item.textContent.includes("Example anime · Episodio 4"));assert.ok(item.textContent.includes("#anime"));
 assert.equal(link.href,"https://x.com/example/status/123");assert.equal(link.rel,"noopener noreferrer");assert.equal(item.children.some(c=>["iframe","img","video","script"].includes(c.tag)),false);
 assert.deepEqual(p,before);dispose();
});
test("Seasonal cards display imported format, episodes and opt-in allowlisted cover",()=>{
 const root=rootFixture(),p=projection(),a=p.workspace.seasonalPlanner["2027-winter-3"].anime;
 Object.assign(a,{type:"TV",episodes:12,continuing:true,cover:"https://cdn.myanimelist.net/images/anime/1/2.jpg"});
 const before=structuredClone(p),dispose=mountPrivateWorkspace(root,p);
 root.children[2].children.find(b=>b.textContent.startsWith("Seasonal Planner")).onclick();
 const card=root.children[3].children[0].children[0],frame=card.children.find(c=>c.className==="account-seasonal-cover"),show=card.children.find(c=>c.textContent==="Ver portada");
 assert.ok(card.textContent.includes("TV · 12 episodios · Leftover"));assert.equal(frame.children.length,0);show.onclick();assert.equal(frame.children.length,1);assert.equal(frame.children[0].referrerPolicy,"no-referrer");assert.deepEqual(p,before);dispose();
});

test("Ask filters retain private drafts and hide other statuses without changing records",()=>{
 const root=rootFixture(),p=projection();
 p.sections.askPeco[0].payload.status="pending";p.sections.askPeco.push(row("answered",{status:"answered",question:"Question 2",answer:"Answer"}));
 const before=structuredClone(p),dispose=mountPrivateWorkspace(root,p);
 root.children[2].children.find(b=>b.textContent.startsWith("Ask Peco")).onclick();
 const [items,filters]=root.children[3].children;
 filters.children.find(b=>b.textContent.startsWith("Pendientes")).onclick();
 assert.equal(items.children[0].hidden,false);assert.equal(items.children[1].hidden,true);
 filters.children.find(b=>b.textContent==="Todas").onclick();assert.equal(items.children[1].hidden,false);assert.deepEqual(p,before);dispose();
});

test("Private editors start closed, retain typed text on collapse and save only explicitly",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:2,saveFeed:async input=>{calls.push(input);return {ok:false,conflict:true};}}});
 const card=root.children[3].children[0].children[0],toggle=card.children.find(c=>c.className==="account-edit-toggle"),controls=card.children.at(-1),[input,save]=controls.children;
 assert.equal(controls.hidden,true);assert.equal(toggle.attributes["aria-expanded"],"false");assert.equal(toggle.attributes["aria-controls"],controls.attributes.id);
 toggle.onclick();assert.equal(controls.hidden,false);input.value="Unsaved private draft";
 toggle.onclick();assert.equal(controls.hidden,true);assert.equal(calls.length,0);
 toggle.onclick();assert.equal(input.value,"Unsaved private draft");assert.equal(toggle.attributes["aria-expanded"],"true");
 await save.onclick();assert.equal(calls.length,1);assert.equal(controls.hidden,false);assert.equal(input.value,"Unsaved private draft");assert.equal(save.disabled,true);
 dispose();assert.equal(toggle.onclick,null);
});

test("new Feed composer is capability gated and sends only text and revision",async()=>{
 const root=rootFixture(),p=projection(),calls=[];
 const dispose=mountPrivateWorkspace(root,p,{editor:{revision:4,createFeed:async input=>{calls.push(input);const next=structuredClone(p);next.sections.feedPosts.unshift(row("new",{text:input.text,visibility:"private",draft:true}));return {ok:true,revision:5,projection:next};}}});
 const composer=root.children[3].children.find(c=>c.className==="account-feed-composer");
 const [toggle,controls]=composer.children;assert.equal(controls.hidden,true);toggle.onclick();
 const [,input,save]=controls.children;input.value="New draft";await save.onclick();
 assert.deepEqual(calls,[{text:"New draft",expectedRevision:4}]);assert.ok(root.textContent.includes("New draft"));assert.ok(root.textContent.includes("Borrador privado v5"));dispose();
});
