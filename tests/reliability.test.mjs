import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,addJob,markPreparing,markSubmitting,recoverAfterRestart} from '../core/model.mjs';
import {cancelChain,nextStep,startFlow} from '../core/flows.mjs';
import {available} from '../core/workflows.mjs';
import {createCoordinator} from '../core/coordinator.mjs';
const a='11111111-1111-4111-8111-111111111111',url='https://chatgpt.com/c/'+a;
const graph=[{url,text:'one',engine:'',effort:'',match:'',yes:1,no:0}];
test('a late stop cancels a successor created concurrently',()=>{
 const s=newState();startFlow(s,{nodes:graph,limit:4},100);
 const {flow}=s.jobs.shift();
 nextStep(s,{flow,receiptId:'u'},{lastUser:{id:'u'},finalId:'f'},{id:'f',text:'done'},200);
 cancelChain(s,flow.id);assert.equal(s.jobs.length,0);
});
test('a completed paused flow does not monopolize concurrency slots',()=>{
 const s=newState();s.settings.parallel=1;
 s.conversations[a]={id:a,paused:true,waiting:{flow:{},finished:true}};
 assert.ok(available(s,'other'));
});
test('40 conversations and 600 jobs survive restart and repeated disconnection without dispatching',async()=>{
 const s=newState();let clicks=0;
 for(let i=0;i<40;i++){
  const id=a.slice(0,-3)+String(i).padStart(3,'0');
  for(let k=0;k<15;k++)addJob(s,{target:{id,url:'https://chatgpt.com/c/'+id},text:'job '+k,files:[]});
 }
 const ids=s.jobs.map(j=>j.id);
 markPreparing(s,ids[0],1,{});markSubmitting(s,ids[0]);recoverAfterRestart(s);
 const tabs=Object.values(s.conversations).map((c,i)=>({url:c.url,id:i+1,status:'complete'}));
 const store={getState:async()=>s,changeState:async fn=>({state:s,result:fn(s)})};
 const io={listTabs:async()=>tabs,getTab:async i=>tabs[i-1],page:async(id,args)=>{
  if(['localSend','send'].includes(args.cmd))clicks++;
  throw Object.assign(Error('offline'),{code:'PAGE_UNAVAILABLE'});
 }};
 const c=createCoordinator({store,io});
 await Promise.all(Array.from({length:10},()=>c.tick()));
 recoverAfterRestart(s);await c.tick();
 assert.deepEqual(s.jobs.map(j=>j.id),ids);assert.equal(s.jobs[0].status,'uncertain');assert.equal(clicks,0);
});
import {mergePlan,applyMerge,profile} from '../core/control.mjs';
test('hybrid keeps dependencies and formatted documents intact and rejects stale previews',()=>{
 const s=newState();
 const rows=['Redacta','Traduce','Luego compara','Código'].map(text=>addJob(s,{target:{id:a,url},text,files:[]}));
 rows[3].doc={type:'doc',content:[{type:'codeBlock'}]};
 const ids=rows.map(j=>j.id);
 assert.throws(()=>mergePlan(s,ids,false));
 const preview=mergePlan(s,ids,true);
 assert.deepEqual(preview.map(g=>g.ids.length),[2,1,1]);
 rows[0].text='Cambio';
 assert.throws(()=>applyMerge(s,{ids,hybrid:true,preview}));assert.equal(s.jobs.length,4);
 applyMerge(s,{ids,hybrid:true,preview:mergePlan(s,ids,true)});
 assert.deepEqual(s.jobs.map(j=>j.text),['1. Cambio\n\n2. Traduce','Luego compara','Código']);
 assert.equal(s.jobs[2].doc.content[0].type,'codeBlock');
});
test('context approval binds only to the reviewed turn',()=>{
 const s=newState(),j=addJob(s,{target:{id:a,url},text:'test',files:[]});
 j.contextConflict='latest';
 const p={action:'accept',cid:a,id:j.id};
 assert.throws(()=>profile(s,{...p,expected:'obsolete'}));
 profile(s,{...p,expected:'latest'});assert.equal(j.anchor,'latest');
});
import {studioRequest} from '../core/flows.mjs';
test('replaying a flow request after cancellation never duplicates it',()=>{
 const s=newState(),p={requestId:'same',action:'flow',nodes:graph,limit:4};
 const result=studioRequest(s,p,100);
 assert.deepEqual(studioRequest(s,p,101),result);assert.equal(s.jobs.length,1);
 cancelChain(s,s.jobs[0].flow.id);studioRequest(s,p,102);assert.equal(s.jobs.length,0);
});
