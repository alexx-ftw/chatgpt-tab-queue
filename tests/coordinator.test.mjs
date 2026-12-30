import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,addJob,markPreparing,markSubmitting,recoverAfterRestart,migrateState} from '../core/model.mjs';
import {createCoordinator} from '../core/coordinator.mjs';
const A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
export function fixture(){
 let state=newState(),time=10000;const files=new Map(),calls=[];
 const pages=new Map([[4,{route:`https://chatgpt.com/c/${A}`,pathId:A,ready:true,state:'idle',text:'Estoy escribiendo otro borrador',attachments:{count:0,unsupported:false,loading:false},lastUser:{id:'old',text:'antes',files:[]},finalId:'old-answer',blocked:'',model:{effort:'max'}}]]);
 const tabs=new Map([[4,{id:4,url:`https://chatgpt.com/c/${A}`,windowId:1,active:true,status:'complete'}]]);
 tabs.set(8,{id:8,url:`https://chatgpt.com/c/${B}`,windowId:1,active:false,status:'complete'});pages.set(8,{...structuredClone(pages.get(4)),route:`https://chatgpt.com/c/${B}`,pathId:B});
 const store={getState:async()=>structuredClone(state),changeState:async(fn)=>{const s=structuredClone(state),result=fn(s);s.revision++;state=s;return {state:structuredClone(s),result:structuredClone(result)};},getFile:async id=>files.get(id),deleteFile:async id=>files.delete(id)};
 const io={now:()=>time,changed:async()=>{},listTabs:async()=>[...tabs.values()],getTab:async id=>{if(!tabs.has(id))throw Error('missing');return tabs.get(id);},
 createHelper:async(url,source)=>{calls.push(['create',url,{active:false}]);const id=12;tabs.set(id,{id,url,active:false,status:'complete',windowId:1});pages.set(id,{...structuredClone(pages.get(4)),route:url,pathId:url.match(/\/c\/([^/]+)/)?.[1]||null,text:''});return tabs.get(id);},
 navigate:async(id,url)=>{calls.push(['navigate',id,url]);tabs.get(id).url=url;pages.set(id,{...pages.get(id),route:url,pathId:url.match(/\/c\/([^/]+)/)?.[1]||null,text:'',state:'idle'});},
 page:async(id,args)=>{calls.push(['page',id,args.cmd]);const p=pages.get(id);if(!p)throw Error('missing page');
  if(args.cmd==='capture')return structuredClone({...p,doc:null,selection:null});
  if(args.cmd==='localBegin'){p.localBackup={text:p.text};return {ok:true,backup:structuredClone(p.localBackup)};}
  if(args.cmd==='localCheck')return {ok:true};
  if(args.cmd==='localEnd'){if(p.localBackup)p.text=p.localBackup.text;p.attachments.count=0;return {ok:true};}
  if(args.cmd==='localSend'){p.lastUser={id:'receipt-'+time,text:args.text,files:[]};p.state='busy';return {clicked:true,restored:true};}
  if(args.cmd==='guardStart'||args.cmd==='guardCheck')return {ok:true};if(args.cmd==='guardEnd')return {ok:true};
  if(args.cmd==='model'||args.cmd==='options')return {done:true};if(args.cmd==='write'){p.text=args.snapshot.text;return structuredClone(p);}
  if(args.cmd==='removeHelperFiles'){p.attachments.count=0;return true;}
  if(args.cmd==='verifyFiles')return {match:p.attachments.count===(args.expectedFiles||[]).length,loading:false,snapshot:structuredClone(p)};
  if(args.cmd==='send'){p.lastUser={id:'receipt-'+time,text:args.text,files:(args.expectedFiles||[]).map(f=>f.name)};p.text='';p.state='busy';return {clicked:true};}
  return structuredClone(p);
 },sendTab:async(id,m)=>{calls.push(['message',id,m.type]);return {ok:true};},openManager:async()=>{},openChat:async()=>{}};
 const c=createCoordinator({store,io});return {c,store,io,calls,pages,tabs,files,get s(){return state;},advance:()=>time+=2000,add:(cid=A,text='pendiente',fs=[])=>addJob(state,{target:{id:cid,url:`https://chatgpt.com/c/${cid}`},text,files:fs,sourceTabId:4,model:{effort:'max'}},time)};
}
async function steps(f,n=18){for(let i=0;i<n;i++){await f.c.tick();f.advance();}}
test('existing tab sends while preserving its unfinished draft and URL',async()=>{
 const f=fixture();f.add();await steps(f);assert.equal(f.s.jobs.length,0);assert.equal(f.pages.get(4).text,'Estoy escribiendo otro borrador');
 assert.ok(f.s.conversations[A].waiting);assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,1);
 assert.ok(!f.calls.some(x=>x[0]==='navigate'&&x[1]===4));assert.ok(!f.calls.some(x=>x[0]==='create'));
});
test('two queued messages wait for the preceding response before the second send',async()=>{
 const f=fixture();f.add(A,'uno');f.add(A,'dos');await steps(f,24);assert.equal(f.s.jobs.length,1);
 f.pages.get(4).state='idle';f.pages.get(4).finalId='new-answer';await steps(f,24);assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,2);
});
test('clear all cancels preparing work and deletes file bytes from every chat',async()=>{
 const f=fixture();f.files.set('a',{id:'a'});f.files.set('b',{id:'b'});f.add(A,'one',[{id:'a',name:'a.pdf',size:1}]);f.add(B,'two',[{id:'b',name:'b.pdf',size:1}]);
 await f.c.clear();await steps(f);assert.equal(f.s.jobs.length,0);assert.equal(f.files.size,0);assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
});
test('clear queue while a response is running never clicks Stop',async()=>{
 const f=fixture();f.add();await steps(f);f.add(A,'next');await f.c.clear();assert.equal(f.s.jobs.length,0);assert.equal(f.pages.get(4).state,'busy');assert.ok(f.s.conversations[A].waiting);
 assert.ok(!f.calls.some(x=>x[2]==='stop'));
});
test('busy conversation is never submitted into',async()=>{
 const f=fixture();f.add();f.pages.get(4).state='busy';
 await steps(f,24);assert.equal(f.s.jobs.length,1);assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
});
test('worker restart reconciles an existing submitting attempt instead of clicking twice',async()=>{
 const f=fixture();const j=f.add();f.tabs.set(12,{id:12,url:`https://chatgpt.com/c/${A}`,active:false,status:'complete'});
 f.pages.set(12,{...f.pages.get(4),text:'',lastUser:{id:'receipt',text:'pendiente',files:[]},state:'busy'});
 await f.store.changeState(s=>{markPreparing(s,j.id,12,{lastUser:{id:'old'}},1);markSubmitting(s,j.id,2);s.helper={tabId:12,conversationId:A,jobId:j.id,url:`https://chatgpt.com/c/${A}`};});
 await steps(f,3);assert.equal(f.s.jobs.length,0);assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
});
test('an unknown send result is made uncertain, not blindly retried',async()=>{
 const f=fixture();f.add();const page=f.io.page;f.io.page=async(id,args)=>{if(args.cmd==='localSend'){f.calls.push(['page',id,'localSend']);throw Error('connection lost');}return page(id,args);};
 await steps(f,40);assert.equal(f.s.jobs[0].status,'uncertain');assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,1);
});
test('clear after prepare makes a later submitting gate fail closed',async()=>{
 const f=fixture();f.add();for(let n=0;n<10&&f.s.jobs[0]?.status!=='preparing';n++){await f.c.tick();f.advance();}
 await f.c.clear();await steps(f);assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
});
test('a selected browser tab is not required: existing-tab background activity proceeds',async()=>{
 const f=fixture();f.tabs.get(4).active=false;f.add();await steps(f);assert.equal(f.s.jobs.length,0);
});
test('queued follow-up binds a different existing tab after its source is closed',async()=>{
 const f=fixture();f.add();await steps(f);f.add(A,'after');
 const p=structuredClone(f.pages.get(4));f.tabs.delete(4);f.pages.delete(4);
 p.lastUser={id:f.s.conversations[A].waiting.receiptId,text:'pendiente',files:[]};p.finalId='finished';p.state='idle';
 f.tabs.set(14,{id:14,url:`https://chatgpt.com/c/${A}`,active:false,status:'complete'});f.pages.set(14,p);
 await steps(f,30);assert.equal(f.s.jobs.length,0);assert.ok(!f.calls.some(x=>x[0]==='create'));
});
test('clearing from inside a prepare operation prevents the subsequent Send click',async()=>{
 const f=fixture();f.add();const page=f.io.page;
 f.io.page=async(id,args)=>{const r=await page(id,args);if(args.cmd==='capture')await f.c.clear();return r;};
 await steps(f,30);assert.equal(f.s.jobs.length,0);assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
});

test('null inspector result is a transient unavailable page, never a route TypeError',async()=>{
 const f=fixture();f.add();const page=f.io.page;
 f.io.page=async(id,args)=>args.cmd==='inspect'?null:page(id,args);
 await steps(f,2);
 assert.ok(!JSON.stringify(f.s).includes("Cannot read properties of null"));
 assert.equal(f.s.jobs[0].status,'queued');
 f.io.page=page;await steps(f,24);assert.equal(f.s.jobs.length,0);
});
test('different conversations send independently while the first answer is still running',async()=>{
 const f=fixture();let id=11;
 f.add(A,'A1');f.add(A,'A2');f.add(B,'B1');
 await steps(f,26);
 assert.equal(f.s.jobs.filter(j=>j.conversationId===B).length,0);
 assert.equal(f.s.jobs.filter(j=>j.conversationId===A).length,1);
 assert.equal([...f.pages.values()].filter(p=>p.state==='busy').length,2);
 assert.equal(Object.keys(f.s.helpers).length,2);
});
test('a frozen existing tab does not block a different conversation',async()=>{
 const f=fixture();f.tabs.get(4).frozen=true;
 f.add(A,'A1');f.add(B,'B1');await steps(f,24);
 assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].conversationId,A);
});
test('a deferred inspector in A does not prevent later ticks from advancing B',async()=>{
 const f=fixture();let id=11;
 let release;const stall=new Promise(r=>release=r),page=f.io.page;
 f.io.page=async(id,args)=>{if(f.pages.get(id)?.pathId===A&&args.cmd==='inspect')await stall;return page(id,args);};
 f.add(A,'A1');const pending=f.c.tick();
 // Let A acquire its own lane and start waiting in the browser.
 for(let i=0;i<30;i++)await Promise.resolve();
 f.add(B,'B1');await steps(f,22);
 const remainingB=f.s.jobs.filter(j=>j.conversationId===B).length;
 release();await pending;assert.equal(remainingB,0);
});
test('upload failure ends draft guards and leaves queues running',async()=>{
 const f=fixture(),j=f.add(A,'file');f.add(B,'independent');
 await f.store.changeState(s=>{markPreparing(s,j.id,12,{lastUser:{id:'old'}},1).attempt.guardTabs=[4];});
 const token=f.s.jobs[0].attempt.token;await f.c.uploadResult(j.id,token,'Upload failed');
 assert.equal(f.s.conversations[A].paused,false);assert.equal(f.s.conversations[B].paused,false);
 assert.ok(f.calls.some(x=>x[0]==='page'&&x[1]===4&&x[2]==='guardEnd'));
 assert.ok(f.calls.some(x=>x[0]==='message'&&x[2]==='CANCEL_UPLOAD'),'failed attempts must cancel an in-progress native upload');
});
test('slow cleanup in one conversation does not stop another conversation',async()=>{
 const f=fixture();let next=11;
 const j=f.add(A,'cancel me');for(let n=0;n<6&&f.s.jobs[0].status!=='preparing';n++){await f.c.tick();f.advance();}
 let release;const stalled=new Promise(r=>release=r);f.io.sendTab=async(_id,m)=>{if(m.type==='CANCEL_UPLOAD')await stalled;return {ok:true};};
 const removing=f.c.remove(j.id);for(let n=0;n<30;n++)await Promise.resolve();f.add(B,'continues');await steps(f,24);
 const remaining=f.s.jobs.filter(x=>x.conversationId===B).length;release();await removing;assert.equal(remaining,0);
});

// Automatic-start regressions: no play click or synthetic resume is used.
test('queued follow-up survives browser restart, waits for busy chat and then sends once',async()=>{
 const f=fixture();f.add(A,'after restart');f.pages.get(4).state='busy';
 await f.store.changeState(recoverAfterRestart);await steps(f,12);assert.equal(f.s.paused,false);assert.equal(f.s.jobs.length,1);
 assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,0);
 f.pages.get(4).state='idle';f.pages.get(4).finalId='finished';await steps(f,24);
 assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,1);
 assert.equal(f.pages.get(4).text,'Estoy escribiendo otro borrador');
 assert.ok(!f.calls.some(x=>['create','navigate'].includes(x[0])));
});
test('new batch sends without play after a waiting-only browser restart',async()=>{
 const f=fixture();f.add(A,'first');await steps(f);assert.equal(f.s.jobs.length,0);
 await f.store.changeState(recoverAfterRestart);f.add(A,'next');
 f.pages.get(4).state='idle';f.pages.get(4).finalId='finished-first';await steps(f,24);
 assert.equal(f.s.paused,false);assert.equal(f.s.jobs.length,0);
 assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,2);
});
test('restart with one possibly sent message does not block or duplicate another conversation',async()=>{
 const f=fixture(),j=f.add(A,'possibly sent');f.add(B,'safe pending');
 await f.store.changeState(s=>{markPreparing(s,j.id,4,{lastUser:{id:'old'}},1);markSubmitting(s,j.id,2);recoverAfterRestart(s);});
 await steps(f,26);assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].status,'uncertain');
 assert.equal(f.s.conversations[A].paused,false);assert.equal(f.s.conversations[B].paused,false);
 const sends=f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2]));
 assert.equal(sends.length,1);assert.equal(sends[0][1],8);
});
test('explicit pause persists through startup and additional Tab captures',async()=>{
 const f=fixture();f.add();await f.c.pause();await f.store.changeState(recoverAfterRestart);f.add(B,'new while paused');
 await steps(f,20);assert.equal(f.s.jobs.length,2);assert.equal(f.s.reason,'Pausa manual');
 assert.ok(!f.calls.some(x=>x[0]==='page'&&['send','localSend'].includes(x[2])));
 await f.c.resume();await steps(f,24);assert.equal(f.s.jobs.length,0);
});
test('update migration repairs legacy automatic pause before coordinator dispatch',async()=>{
 const f=fixture();f.add();await f.store.changeState(s=>{s.paused=true;s.reason='Colas recuperadas tras reiniciar el navegador. Revisa y pulsa Reanudar.';migrateState(s);});
 await steps(f,24);assert.equal(f.s.jobs.length,0);
 assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,1);
});

// Reconcile an already-sent message; these tests must never invoke Send.
async function uncertainQuoteFixture({manual=false,changed=false,routeChanged=false}={}){
 const {dom}=await import('./dom-harness.mjs');
 const {ACK_TIMEOUT_REASON,recoverAfterUpdate}=await import('../core/model.mjs');
 const f=fixture(),text='# Selected text:\n\n## Selection 1\n\n> Quoted source\n\n## My request:\n\nFollow-up';
 const j=f.add(A,text);
 await f.store.changeState(s=>{markPreparing(s,j.id,4,{lastUser:{id:'old'},finalId:'old-answer'},1);markSubmitting(s,j.id,2);const x=s.jobs[0];x.status='uncertain';x.reason=ACK_TIMEOUT_REASON;s.conversations[A].paused=true;s.conversations[A].reason=manual?'Pausa manual':ACK_TIMEOUT_REASON;recoverAfterUpdate(s);});
 const html=`<html><body><main><div data-user-message-bubble="true" data-message-id="old"><div data-message-text="">Before</div></div><div data-user-message-bubble="true" data-message-id="sent"><div class="markdown"><h1>Selected text:</h1><h2>Selection 1</h2><blockquote><p>${changed?'Different source':'Quoted source'}</p></blockquote><h2>My request:</h2><p>Follow-up</p></div></div><div data-user-message-bubble="true" data-message-id="later"><div data-message-text="">Manual follow-up after sending</div></div><form data-chatgpt-composer=""><div data-composer-markdown="" contenteditable="true" role="textbox"><p>Untouched draft</p></div><button aria-label="Start Voice"></button></form></main></body></html>`;
 const real=dom(html,`https://chatgpt.com/c/${routeChanged?B:A}`),base=f.io.page;
 const queried=[];
 f.io.page=async(id,args)=>{if(args.cmd==='inspect'&&Object.hasOwn(args,'receiptAfter')){queried.push(args);return real.page(args);}return base(id,args);};
 f.pages.get(4).state='idle';f.pages.get(4).lastUser={id:'later',text:'Manual follow-up after sending',files:[]};f.pages.get(4).finalId='completed';
 return {f,queried,real};
}
test('late formatted receipt is acknowledged after update and later manual messages, with zero resends',async()=>{
 const {f,queried,real}=await uncertainQuoteFixture();await steps(f,18);
 assert.equal(f.s.jobs.length,0);assert.equal(f.s.conversations[A].paused,false);assert.equal(f.s.conversations[A].waiting,null);assert.equal(f.s.history.length,1);
 assert.ok(queried.some(x=>x.receiptAfter==='old'&&x.conversationId===A));
 assert.equal(f.calls.filter(x=>x[0]==='page'&&['send','localSend'].includes(x[2])).length,0);assert.equal(real.page().text,'Untouched draft');
});
test('a late receipt removes the sent job but preserves an explicit manual pause',async()=>{const {f}=await uncertainQuoteFixture({manual:true});await steps(f,12);assert.equal(f.s.jobs.length,0);assert.equal(f.s.conversations[A].paused,true);assert.equal(f.s.conversations[A].reason,'Pausa manual');assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));});
test('different quoted content remains uncertain and is not retried',async()=>{const {f}=await uncertainQuoteFixture({changed:true});await steps(f,18);assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].status,'uncertain');assert.equal(f.s.conversations[A].paused,true);assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));});
test('conversation navigation between two reads cannot acknowledge another chat',async()=>{const {f}=await uncertainQuoteFixture({routeChanged:true});await steps(f,18);assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].status,'uncertain');assert.equal(f.s.history.length,0);assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));});

// Explicit acknowledgement is a separate, user-initiated decision, not a guessed receipt.
async function opaqueReceiptFixture({manual=false,second=false}={}){
 const {ACK_TIMEOUT_REASON}=await import('../core/model.mjs');
 const f=fixture(),j=f.add(A,'# Selected text:\n\n## Selection 1\n\n> Original quote\n\n## My request:\n\nFollow-up');
 await f.store.changeState(s=>{markPreparing(s,j.id,4,{lastUser:{id:'old'},finalId:'old-answer'},1);markSubmitting(s,j.id,2);const x=s.jobs[0];x.status='uncertain';x.reason=ACK_TIMEOUT_REASON;s.conversations[A].paused=true;s.conversations[A].reason=manual?'Pausa manual':ACK_TIMEOUT_REASON;});
 f.pages.get(4).lastUser={id:'sent',text:'Follow-up',files:[]};f.pages.get(4).finalId='finished';
 if(second)f.add(A,'Next pending');return {f,j};
}
test('explicit confirmation of a delivered uncertain job clears only that row and its automatic pause',async()=>{
 const {f,j}=await opaqueReceiptFixture({second:true});await f.c.confirmDelivered(j.id);
 assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].text,'Next pending');assert.equal(f.s.conversations[A].paused,false);assert.equal(f.s.history[0].confirmation,'manual');assert.equal(f.pages.get(4).text,'Estoy escribiendo otro borrador');
 assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));
 await steps(f,16);assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(x=>['send','localSend'].includes(x[2])).length,1);
});
test('explicit confirmation preserves manual and global pauses',async()=>{
 const {f,j}=await opaqueReceiptFixture({manual:true,second:true});await f.c.pause();await f.c.confirmDelivered(j.id);await steps(f,8);
 assert.equal(f.s.jobs.length,1);assert.equal(f.s.paused,true);assert.equal(f.s.conversations[A].reason,'Pausa manual');assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));
});
test('explicit confirmation is idempotent and cannot discard an unsent queued job',async()=>{
 const {f,j}=await opaqueReceiptFixture({second:true});const second=f.s.jobs[1].id;await assert.rejects(()=>f.c.confirmDelivered(second));await f.c.confirmDelivered(j.id);await f.c.confirmDelivered(j.id);
 assert.equal(f.s.jobs.length,1);assert.equal(f.s.history.length,1);assert.equal(f.s.jobs[0].id,second);
});
test('an opaque collapsed receipt stays pending until a user explicitly confirms it',async()=>{
 const {f,j}=await opaqueReceiptFixture({second:true});await steps(f,12);assert.equal(f.s.jobs.length,2);assert.equal(f.s.jobs[0].status,'uncertain');assert.equal(f.s.history.length,0);assert.ok(!f.calls.some(x=>['send','localSend'].includes(x[2])));
 await f.c.confirmDelivered(j.id);assert.equal(f.s.jobs.length,1);
});
test('confirmation timeout does not replace a manual pause applied while submission was in flight',async()=>{
 const {ACK_TIMEOUT_REASON}=await import('../core/model.mjs');const f=fixture(),j=f.add();
 await f.store.changeState(s=>{markPreparing(s,j.id,4,{lastUser:{id:'old'}},1);markSubmitting(s,j.id,2);});
 await f.c.pause(A);await steps(f,24);assert.equal(f.s.jobs[0].status,'uncertain');assert.equal(f.s.jobs[0].reason,ACK_TIMEOUT_REASON);assert.equal(f.s.conversations[A].reason,'Pausa manual');
 await f.c.confirmDelivered(j.id);assert.equal(f.s.conversations[A].paused,true);assert.equal(f.s.jobs.length,0);
});
test('a transient missing page does not replace a manual pause on an uncertain send',async()=>{
 const {f,j}=await opaqueReceiptFixture({manual:true});f.tabs.delete(4);f.pages.delete(4);await steps(f,3);assert.equal(f.s.conversations[A].reason,'Pausa manual');await f.c.confirmDelivered(j.id);assert.equal(f.s.conversations[A].paused,true);
});
test('committed confirmation succeeds despite transient file cleanup failure; next tick retries deletion',async()=>{
 const {f,j}=await opaqueReceiptFixture();await f.store.changeState(s=>{s.jobs[0].files=[{id:'file-a',name:'example.pdf',size:1,type:'application/pdf'}];});f.files.set('file-a',{});let failures=0;const remove=f.store.deleteFile;f.store.deleteFile=async id=>{if(!failures++)throw Error('temporary storage error');return remove(id);};
 assert.equal(await f.c.confirmDelivered(j.id),true);assert.equal(f.s.jobs.length,0);assert.equal(f.files.size,1);await steps(f,2);assert.equal(f.files.size,0);assert.equal(f.s.history.length,1);
});
test('annotation capture only delays the affected conversation and releases its queue afterward',async()=>{
 const f=fixture();f.add(A,'annotated lane');f.add(B,'independent lane');let active=true;f.io.captureActive=id=>active&&id===A;
 await steps(f,12);assert.deepEqual(f.s.jobs.map(j=>j.conversationId),[A]);assert.equal(f.pages.get(8).lastUser.text,'independent lane');assert.equal(f.pages.get(4).lastUser.id,'old');
 active=false;await steps(f,12);assert.equal(f.s.jobs.length,0);assert.equal(f.pages.get(4).lastUser.text,'annotated lane');
});
test('annotation capture beginning during preparation blocks the send permit',async()=>{
 const f=fixture();f.add();let active=false;f.io.captureActive=id=>active&&id===A;const page=f.io.page;let once=true;
 f.io.page=async(id,args)=>{const r=await page(id,args);if(once&&id===4&&args.cmd==='capture'){once=false;active=true;}return r;};
 await steps(f,8);assert.equal(f.s.jobs[0].status,'preparing');assert.ok(!f.calls.some(c=>c[0]==='page'&&['send','localSend'].includes(c[2])));
 active=false;await steps(f,12);assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(c=>c[0]==='page'&&['send','localSend'].includes(c[2])).length,1);
});

test('priority and movement are isolated to the selected conversation',async()=>{
 const f=fixture(),a=f.add(A,'one'),b=f.add(B),d=f.add(A,'two');
 await f.c.move(d.id,null,true);
 assert.deepEqual(f.s.jobs.map(j=>j.id),[d.id,b.id,a.id]);
 await assert.rejects(f.c.move(d.id,b.id));
 await f.c.move(d.id,a.id);assert.equal(f.s.jobs[0].id,a.id);
 await f.c.pause(A);await assert.rejects(f.c.move(d.id,null,true));
 await f.c.move(d.id,a.id);assert.equal(f.s.conversations[A].paused,true);
});
test('move and discard cannot bypass an active send or review',async()=>{
 const f=fixture(),a=f.add(),b=f.add();
 markPreparing(f.s,a.id,4,{},10);
 await assert.rejects(f.c.move(b.id,null,true));await assert.rejects(f.c.discard(a.id));
 await f.c.change(s=>{s.jobs[0].status='uncertain';});
 await assert.rejects(f.c.move(b.id,a.id));
 assert.equal(f.s.failures.length,1);assert.equal('text' in f.s.failures[0],false);
});
test('undo survives coordinator recreation and preserves attachment references',async()=>{
 const f=fixture(),a=f.add(A,'one',[{id:'p',name:'test.png',size:10}]);f.add(A,'two');
 f.files.set('p',{});await f.c.discard(a.id);assert.equal(f.s.jobs.length,1);
 const next=createCoordinator({store:f.store,io:f.io});await next.undo(a.id);
 assert.equal(f.s.jobs[0].id,a.id);assert.equal(f.s.jobs[0].files[0].id,'p');assert.ok(f.files.has('p'));
 await assert.rejects(next.undo(a.id));
});
test('expiry and explicit clear release undo files without resurrection',async()=>{
 const f=fixture();await f.c.pause();
 for(const id of ['one','two']){
  const j=f.add(A,id,[{id,name:id,size:10}]);f.files.set(id,{});await f.c.discard(j.id);
  if(id==='one'){for(let i=0;i<8;i++)f.advance();await f.c.tick();}else await f.c.clear(A);
  assert.equal(f.files.has(id),false);await assert.rejects(f.c.undo(j.id));
 }
});

test('schedule blocks only its chat and cannot be bypassed by priority',async()=>{
 const f=fixture(),j=f.add(A);j.notBefore=100000;f.add(B);
 await assert.rejects(f.c.move(j.id,null,true));
 await steps(f);assert.deepEqual(f.s.jobs.map(x=>x.id),[j.id]);
 for(let i=0;i<30;i++)f.advance();
 await steps(f);assert.equal(f.s.jobs.length,0);
});
test('linked response is scoped and inserted literally only once',async()=>{
 const f=fixture(),j=f.add(A,'Review {{respuesta}}');
 j.link={previous:'parent',condition:'ready',negative:false};
 f.s.conversations[A].lastDelivery={jobId:'parent',receiptId:'old'};
 const page=f.io.page;
 f.io.page=(id,args)=>args.cmd==='readReply'?{id:'old-answer',text:'READY $&'}:page(id,args);
 await steps(f);assert.equal(f.pages.get(4).lastUser.text,'Review READY $&');
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
for(const other of [true,false])test('pending condition fails closed '+(other?'on manual intervention':'on mismatch'),async()=>{
 const f=fixture(),j=f.add(A,'Follow up');
 j.link={previous:'parent',condition:'yes',negative:false};
 f.s.conversations[A].lastDelivery={jobId:'parent',receiptId:other?'different':'old'};
 const page=f.io.page;
 f.io.page=(id,args)=>args.cmd==='readReply'?{id:'old-answer',text:other?'yes':'no'}:page(id,args);
 await steps(f);assert.equal(f.s.jobs[0].status,'error');assert.equal(f.s.conversations[A].paused,false);
 assert.equal(f.calls.some(x=>x[2]==='localSend'),false);
});
test('expired, explicitly unexecuted local send recovers without duplication',async()=>{
 const f=fixture();f.add();let expired=false;
 const page=f.io.page;
 f.io.page=async(id,args)=>{
  if(args.cmd==='localSend'&&!expired){expired=true;throw Object.assign(Error('expired'),{code:'PAGE_UNAVAILABLE',notStarted:true,command:'localSend'});}
  return page(id,args);
 };
 await steps(f,26);assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
test('unattended mode uses an available host for a frozen conversation',async()=>{
 const f=fixture();f.add();f.s.settings.unattended=true;f.tabs.get(4).frozen=true;
 const id='frame:8:demohost';
 f.io.listTabs=async()=>[...f.tabs.values()].filter(t=>!t.cqFrame);
 f.io.ensureBackground=async c=>{
  const t={id,url:c.url,cqFrame:true,status:'complete'};
  f.tabs.set(id,t);f.pages.set(id,{...structuredClone(f.pages.get(4)),text:''});return t;
 };
 await steps(f);
 assert.ok(!f.calls.some(x=>x[0]==='page'&&x[1]===4));
 assert.equal(f.calls.filter(x=>x[1]===id&&x[2]==='localSend').length,1);
 assert.equal(f.s.jobs.length,0);
});
test('offline before writing survives a long outage and resumes once',async()=>{
 const f=fixture();f.add();
 for(let i=0;i<10&&f.s.jobs[0]?.status==='queued';i++)await steps(f,1);
 assert.equal(f.s.jobs[0].status,'preparing');
 f.pages.get(4).blocked='Sin conexión';
 for(let i=0;i<900;i++)f.advance();
 await steps(f,2);assert.equal(f.s.jobs[0].status,'preparing');
 f.pages.get(4).blocked=null;await steps(f);
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});

const planned=(id,overrides={})=>({mode:'create',url:'https://chatgpt.com/c/'+id,text:'Investiga',engine:'',effort:'',condition:'',stop:'Listo',requestId:crypto.randomUUID(),...overrides});
test('priority and concurrency cover the full response, including after restart',async()=>{
 const f=fixture();f.add(A);f.add(B);f.s.conversations[B].priority=1;f.s.settings.parallel=1;
 await steps(f);assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].conversationId,A);
 recoverAfterRestart(f.s);await steps(f,4);assert.equal(f.s.jobs.length,1);
 Object.assign(f.pages.get(8),{state:'idle',finalId:'complete'});await steps(f);assert.equal(f.s.jobs.length,0);
});
test('dependency waits for completion and rejects cycles atomically',async()=>{
 const f=fixture();f.add(A);
 await f.c.plan(planned(B,{after:A}),[]);
 await assert.rejects(f.c.plan(planned(A,{after:B}),[]),/esperando/);
 await steps(f);assert.equal(f.s.jobs.length,1);
 Object.assign(f.pages.get(4),{state:'idle',finalId:'end'});await steps(f);assert.equal(f.s.jobs.length,0);
});
test('multiple destinations, counter, bounds and independent stop rules',async()=>{
 const f=fixture();await assert.rejects(f.c.plan(planned(A,{count:11}),[]));
 f.add(B);await f.c.plan(planned(A,{count:3,extra:[B,B],text:'N {{contador}}'}),[]);
 assert.deepEqual(f.s.jobs.map(j=>j.text),['pendiente','N 1','Continúa','Continúa','N 2','Continúa','Continúa']);
 assert.equal(f.s.jobs[5].link.previous,f.s.jobs[4].id);
});
for(const [answer,count] of [['LISTO',1],['¿Me confirmas?',5],['Más trabajo',5]])test('sequence respects only the configured limit and stop condition on '+answer,async()=>{
 const f=fixture();await f.c.plan(planned(A,{count:5}),[]);
 const original=f.io.page;
 f.io.page=(id,args)=>args.cmd==='readReply'?{text:answer,id:args.finalId}:original(id,args);
 await steps(f);
 for(let i=0;i<5;i++){Object.assign(f.pages.get(4),{state:'idle',finalId:'end'+i});await steps(f);}
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,count);assert.equal(f.s.jobs.length,0);
});
test('opt-in recovery respects quota and can click at most once per receipt',async()=>{
 const f=fixture();f.add();await steps(f);
 const p=f.pages.get(4);Object.assign(p,{state:'unknown',text:'',recovery:'continue'});
 await steps(f,2);f.s.settings.recovery=true;p.quota=true;await steps(f,2);
 assert.ok(!f.calls.some(c=>c[2]==='recoverTurn'));
 p.quota=false;await steps(f,5);assert.equal(f.calls.filter(c=>c[2]==='recoverTurn').length,1);
});
test('opt-in history keeps attachment bytes until expiration',async()=>{
 const f=fixture();f.s.settings.archive=true;const j=f.add();j.files=[{id:'one',name:'one',size:1}];
 f.files.set('one',{});await f.c.discard(j.id);await steps(f,20);assert.ok(f.files.has('one'));
 for(let n=0;n<43201;n++)f.advance();await f.c.tick();assert.ok(!f.files.has('one'));
});
test('confirmed sends are recoverable only when archiving is enabled',async()=>{
 for(const archive of [false,true]){
  const f=fixture();f.s.settings.archive=archive;f.add(A,'private');await steps(f);
  assert.equal(!!f.s.removals?.[0]?.sent,archive);
  assert.equal(f.s.history[0].text,undefined);
  if(archive){assert.equal(f.s.removals[0].job.attempt,null);await assert.rejects(f.c.undo(f.s.removals[0].job.id));}
 }
});
test('repeating a planning request cannot multiply autonomous turns',async()=>{
 const f=fixture(),p=planned(A,{count:3});await f.c.plan(p,[]);await f.c.plan(p,[]);
 assert.equal(f.s.jobs.length,3);
});
test('a verified completed turn triggers exactly one flow step in the other chat',async()=>{
 const {startFlow}=await import('../core/flows.mjs'),f=fixture();
 const nodes=[A,B].map((id,i)=>({url:'https://chatgpt.com/c/'+id,engine:'',effort:'',text:i?'Revisa {{respuesta}}':'Analiza',match:'',yes:i?0:2,no:0}));
 startFlow(f.s,{nodes,limit:2},100);await steps(f);
 const page=f.io.page;f.io.page=(id,args)=>args.cmd==='readReply'?{id:'fresh',text:'Resumen'}:page(id,args);
 Object.assign(f.pages.get(4),{state:'idle',finalId:'fresh'});
 await steps(f);assert.equal(f.pages.get(8).lastUser.text,'Revisa Resumen');
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,2);
});
test('legacy pauseAfter never stops a second delivery',async()=>{
 const f=fixture();f.add();f.add(A,'two');f.s.conversations[A].pauseAfter=true;
 await steps(f);assert.equal(f.s.conversations[A].paused,false);
 Object.assign(f.pages.get(4),{state:'idle',finalId:'next'});await steps(f);
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,2);
});
for(const status of ['error','held'])test(status+' does not block the next independent message',async()=>{
 const f=fixture(),j=f.add();j.status=status;j.reason='Needs review';f.add(A,'two');
 await steps(f);assert.equal(f.s.conversations[A].paused,false);
 assert.deepEqual(f.s.jobs.map(x=>x.id),[j.id]);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
test('identity change, missing strict identity, unexpected turn and incomplete answer prevent dispatch',async()=>{
 for(const guard of ['changed','strict','context','partial']){
  const f=fixture(),j=f.add(),c=f.s.conversations[A],p=f.pages.get(4);
  if(guard==='changed'){j.account='first';p.account='other';}
  if(guard==='strict')c.strictAccount=true;
  if(guard==='context'){c.guardContext=true;j.anchor='unexpected';}
  if(guard==='partial')p.interrupted=true;
  await steps(f);assert.equal(f.s.jobs[0]?.status,'queued',guard);
  assert.ok(!f.calls.some(x=>['send','localSend','localBegin'].includes(x[2])));
  if(guard==='context')assert.equal(f.s.jobs[0].contextConflict,'old');
 }
});
test('steering needs a dedicated native action and passes the steer flag through submission',async()=>{
 const f=fixture(),j=f.add(),p=f.pages.get(4),page=f.io.page;
 Object.assign(p,{text:'',state:'busy',canSteer:false});
 await assert.rejects(f.c.steer(j.id,4));
 p.canSteer=true;const submitted=[];
 f.io.page=async(id,a)=>{if(['localSend','send'].includes(a.cmd))submitted.push([a.cmd,a.steer]);return page(id,a);};
 await f.c.steer(j.id,4);assert.deepEqual(submitted,[['localSend',true]]);
});
for(const reply of [null,{id:'old-answer',text:'¿Eliges la primera o la segunda?'}])test('legacy questions setting cannot pause a normal job '+!!reply,async()=>{
 const f=fixture(),normal=f.io.page;f.add(A,'go');f.s.settings.questions=true;
 f.io.page=async(id,a)=>a.cmd==='readReply'?reply:normal(id,a);
 await steps(f);assert.equal(f.s.conversations[A].paused,false);
 assert.equal(f.s.jobs.length,0);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
test('verified declarative final continues normally with smart pause enabled',async()=>{
 const f=fixture(),normal=f.io.page;f.add(A,'go');f.s.settings.questions=true;
 f.io.page=async(id,a)=>a.cmd==='readReply'?{id:'old-answer',text:'Todo listo.'}:normal(id,a);
 await steps(f);assert.equal(f.s.jobs.length,0);
});
test('expiry blocks the lane without deleting messages or touching the editor',async()=>{
 const f=fixture();f.add().expiresAt=10000;f.add(A,'later');await steps(f);
 assert.equal(f.s.jobs.length,2);assert.match(f.s.conversations[A].reason,/caducado/);assert.equal(f.calls.length,0);
});
test('urgent chat starts first at a concurrency limit of one',async()=>{
 const f=fixture();f.add(A);f.add(B);f.s.settings.parallel=1;f.s.conversations[B].rank=2;await steps(f);
 assert.equal(f.s.jobs.length,1);assert.equal(f.s.jobs[0].conversationId,A);
});
test('a visible quota warning blocks dispatch and clearing it permits a single send',async()=>{
 const f=fixture();f.add();const p=f.pages.get(4);p.quota=true;
 await steps(f);assert.equal(f.s.jobs[0].status,'queued');
 p.quota=false;await steps(f);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
test('pause during grace retains the message, then resumes with a fresh countdown',async()=>{
 const f=fixture(),wakeups=[];f.io.wakeAt=(id,deadline)=>wakeups.push([id,deadline]);f.s.settings.delay=10;f.add(A,'go');
 await steps(f,4);assert.ok(f.s.jobs[0].grace);assert.deepEqual(wakeups[0],[A,f.s.jobs[0].grace.until]);await f.c.pause(A);await steps(f,8);
 assert.equal(f.s.jobs[0].status,'queued');assert.equal(f.s.jobs[0].grace,undefined);
 await f.c.resume(A);await steps(f,3);assert.equal(f.s.jobs[0].status,'queued');
 await steps(f);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,1);
});
test('a repeating flow continues after identical results up to the configured limit',async()=>{
 const {startFlow}=await import('../core/flows.mjs'),f=fixture();
 f.s.settings.loopGuard=true;
 startFlow(f.s,{nodes:[{url:'https://chatgpt.com/c/'+A,engine:'',effort:'',text:'Revisa',match:'',yes:1,no:0}],limit:3},100);
 const normal=f.io.page;f.io.page=(id,args)=>args.cmd==='readReply'?{id:args.finalId,text:'Sin cambios'}:normal(id,args);
 await steps(f);
 for(const id of ['one','two']){Object.assign(f.pages.get(4),{state:'idle',finalId:id});await steps(f);}
 assert.equal(f.s.conversations[A].paused,false);assert.equal(f.calls.filter(x=>x[2]==='localSend').length,3);
});
test('parallel nodes wait for both verified replies in reverse order and send the join once',async()=>{
 const {studioRequest}=await import('../core/flows.mjs'),f=fixture();
 const a='https://chatgpt.com/c/'+A,b='https://chatgpt.com/c/'+B;
 const plan={action:'network',requestId:'same',nodes:[{url:a,text:'A',deps:[]},{url:b,text:'B',deps:[]},{url:a,text:'{{respuesta_1}} + {{respuesta_2}}',deps:[1,2]}]};
 const id=studioRequest(f.s,plan,0);assert.equal(studioRequest(f.s,plan,0),id);
 const normal=f.io.page,sent=[];
 f.io.page=(tab,args)=>{
  if(args.cmd==='localSend')sent.push(args.text);
  if(args.cmd==='readReply')return {id:args.finalId,text:'result'+tab};
  return normal(tab,args);
 };
 await steps(f);assert.deepEqual(sent.sort(),['A','B']);
 Object.assign(f.pages.get(8),{state:'idle',finalId:'b'});await steps(f);
 assert.deepEqual(f.s.jobs[0].flow.pending,[1]);assert.equal(sent.length,2);
 Object.assign(f.pages.get(4),{state:'idle',finalId:'a'});await steps(f,30);
 assert.deepEqual(sent,['A','B','result4 + result8']);
});
test('a dependent in the first chat never passes its parent or sends before the second reply',async()=>{
 const {startNetwork}=await import('../core/network.mjs'),f=fixture();
 const a='https://chatgpt.com/c/'+A,b='https://chatgpt.com/c/'+B;
 startNetwork(f.s,{nodes:[{url:a,text:'A',deps:[]},{url:b,text:'B',deps:[]},{url:a,text:'{{respuesta_1}} + {{respuesta_2}}',deps:[1,2]}]},0);
 const [first,,last]=f.s.jobs;
 await assert.rejects(f.c.move(last.id,first.id),/orden/);
 await assert.rejects(f.c.move(first.id,last.id),/orden/);
 const normal=f.io.page;
 f.io.page=(tab,args)=>args.cmd==='readReply'?{id:args.finalId,text:'result'+tab}:normal(tab,args);
 await steps(f);Object.assign(f.pages.get(4),{state:'idle',finalId:'a'});await steps(f);
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,2);
 assert.deepEqual(f.s.jobs[0].flow.pending,[2]);assert.equal(f.s.jobs[0].editRevision,1);
 f.s.paused=true;Object.assign(f.pages.get(8),{state:'idle',finalId:'b'});await steps(f);
 assert.deepEqual(f.s.jobs[0].flow.pending,[2]);
 await f.c.resume();await steps(f);
 assert.equal(f.calls.filter(x=>x[2]==='localSend').length,3);
});

test('cancelling a preparing sequence stops its upload without pausing later work',async()=>{
 const f=fixture(),j=f.add();j.chainId='manual-cancel';f.add(A,'Next');
 await f.store.changeState(s=>{markPreparing(s,j.id,4,{},1);});
 await f.c.stopChain('manual-cancel');
 assert.equal(f.s.jobs[0].status,'held');assert.equal(f.s.conversations[A].paused,false);
 assert.ok(f.calls.some(x=>x[2]==='CANCEL_UPLOAD'));
 await steps(f);assert.deepEqual(f.s.jobs.map(x=>x.id),[j.id]);
});
