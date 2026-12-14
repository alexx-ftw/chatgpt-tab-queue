/** Production adapter, queue coordinator and panel in a synthetic browser.
 * All requests are intercepted. No authenticated session or external action. */
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {newState,addJob} from '../core/model.mjs';
import {createCoordinator} from '../core/coordinator.mjs';
const {chromium,firefox}=await import(process.env.CQ_PLAYWRIGHT||'playwright');
const browser=process.env.CQ_FIREFOX?await firefox.launch({headless:true}):await chromium.launch({headless:true});
const A='11111111-1111-4111-8111-111111111111',URL=`https://chatgpt.com/c/${A}`;
const root=new globalThis.URL('../',import.meta.url),results=[],errors=[];
const fixture=`<!doctype html><html><head><meta charset="utf-8"><title>Modern turn fixture</title><style>
:root{--text-primary:#eee;--text-secondary:#aaa;--main-surface-primary:#212121;--main-surface-secondary:#303030;--border-light:#ffffff24;--font-sans:system-ui}body{font:14px system-ui;background:#212121;color:#eee}main{max-width:760px;margin:20px auto}form{background:#303030;padding:16px;border-radius:20px}textarea{width:100%;height:64px;background:transparent;color:inherit}button{background:#444;color:inherit;padding:5px;border:0}[hidden]{display:none!important}.user{margin:8px;padding:8px;background:#333}.answer{padding:10px}</style></head><body><main><h1>Isolated queue test</h1><section id="history"></section><form data-chatgpt-composer><div data-composer-attachments hidden></div><textarea id="prompt-textarea" aria-label="Ask ChatGPT">Next draft kept intact</textarea><button type="button" data-selected-reasoning-effort="medium" aria-label="Select ChatGPT model">Medium</button><button type="button" id="send" aria-label="Send">Send</button></form></main></body></html>`;
async function setup(fast=false){
 const ctx=await browser.newContext(),page=await ctx.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>errors.push(e.message));
 await ctx.route('**/*',r=>r.fulfill({contentType:'text/html',body:fixture}));await page.goto(URL);
 let state=newState(),time=10000,active=true;const calls=[];
 for(const text of ['First queued','Second queued'])addJob(state,{target:{id:A,url:URL},text,files:[],sourceTabId:4,model:{effort:'medium'}});
 const store={getState:async()=>structuredClone(state),changeState:async fn=>{const next=structuredClone(state),result=fn(next);next.revision++;state=next;return {state:structuredClone(next),result:structuredClone(result)};},deleteFile:async()=>{}};
 const emit=()=>active?page.evaluate(s=>{__fixtureState=s;for(const f of __listeners)f({channel:'cq2',type:'STATE_CHANGED'},{id:'fixture'},()=>{});},structuredClone(state)):Promise.resolve();
 const tab={id:4,url:URL,status:'complete'};
 const io={now:()=>time,listTabs:async()=>[tab],getTab:async()=>tab,page:async(id,args)=>{calls.push(args.cmd);return page.evaluate(a=>CQPage(a),args);},sendTab:async()=>({ok:true}),changed:emit};
 const c=createCoordinator({store,io});
 await page.evaluate(({state,fast})=>{
  globalThis.__fixtureState=state;globalThis.__listeners=[];globalThis.__reports=0;globalThis.__sends=[];
  const realInterval=window.setInterval.bind(window);window.setInterval=(f,d,...a)=>d===5000?0:realInterval(f,d,...a);
  globalThis.chrome={runtime:{id:'fixture',getManifest:()=>({version:'0.7.2'}),onMessage:{addListener:f=>__listeners.push(f),removeListener:f=>__listeners=__listeners.filter(x=>x!==f)},async sendMessage(m){if(m.type==='REPORT')__reports++;return {ok:true,value:m.type==='GET_STATE'||m.type==='HELLO'?{...structuredClone(__fixtureState),isHelper:false}:true};}}};
  const history=document.querySelector('#history'),editor=document.querySelector('#prompt-textarea'),button=document.querySelector('#send');
  function prompt(id,text){const wrapper=document.createElement('div');wrapper.dataset.chatgptSearchUnitKey='turn:0:user';wrapper.dataset.chatgptSearchMessageIds=id;wrapper.dataset.acceptedPromptId=id;const bubble=document.createElement('div');bubble.dataset.userMessageBubble='true';bubble.className='user';const p=document.createElement('p');p.dataset.searchResultTarget='';p.textContent=text;bubble.append(p);wrapper.append(bubble);return wrapper;}
  function answer(id,hidden=false){const outer=document.createElement('div');outer.hidden=hidden;const body=document.createElement('div');body.className='answer';body.dataset.chatgptAssistantResponse='';body.dataset.finalResponse='';body.dataset.chatgptSearchMessageIds=id+' '+id;body.dataset.chatgptSearchUnitKey='turn:3:assistant';body.textContent='Synthetic answer';outer.append(body);return outer;}
  function turn(id){const wrapper=document.createElement('div');wrapper.dataset.virtualizedTurn='';const t=document.createElement('div');t.dataset.turnKey='turn-'+id;const g=document.createElement('div');g.dataset.talvtTurnState='pending';t.append(g);wrapper.append(t);history.append(wrapper);return g;}
  const initial=turn('initial');initial.append(prompt('old-1','Old message'),answer('previous-answer'),prompt('old-2','Latest grouped message'),answer('hidden-answer',true));
  globalThis.__complete=()=>{const t=history.lastElementChild.querySelector('[data-talvt-turn-state]');const id='final-'+(globalThis.__sends.length||'initial');t.append(answer(id));t.dataset.talvtTurnState='complete';};
  editor.addEventListener('input',()=>{button.setAttribute('aria-label',editor.value.trim()?'Send':'Start Voice');});
  button.onclick=()=>{if(button.getAttribute('aria-label')!=='Send')return;const text=editor.value;__sends.push(text);const g=turn('sent-'+__sends.length);g.append(prompt('sent-'+__sends.length,text));editor.value='';button.setAttribute('aria-label','Start Voice');if(fast)__complete();};
 },{state:structuredClone(state),fast});
 for(const f of ['core/adapter.js','core/client.js','core/file-matching.js','ui/view.js','content.js'])await page.evaluate(readFileSync(new globalThis.URL(f,root),'utf8'));
 await page.waitForFunction(()=>__reports>0&&document.querySelector('#cq2-panel'));
 return {page,c,calls,get state(){return state;},async tick(n=10){for(let i=0;i<n;i++){await c.tick();time+=2000;}await page.waitForTimeout(200);},async close(){active=false;await ctx.close();}};
}
async function run(name,fast,fn){let t;try{t=await setup(fast);await fn(t);assert.equal(await t.page.locator('#prompt-textarea').inputValue(),'Next draft kept intact');results.push({name,passed:true});}catch(e){results.push({name,passed:false,error:e.message});}finally{await t?.close();}console.log(JSON.stringify(results.at(-1)));}
try{
 await run('Incomplete grouped turn waits; completion wakes observer; each queued item sends once',false,async t=>{
  assert.equal(await t.page.evaluate(()=>CQPage({cmd:'inspect'}).state),'unknown');await t.tick();assert.deepEqual(await t.page.evaluate('__sends'),[]);
  // No composer change or periodic poll: only a transcript completion event.
  const reports=await t.page.evaluate('__reports');await t.page.evaluate('__complete()');await t.page.waitForFunction(n=>__reports>n,reports,{timeout:2000});
  assert.equal(await t.page.evaluate(()=>CQPage({cmd:'inspect'}).finalId),'final-initial');await t.tick();assert.deepEqual(await t.page.evaluate('__sends'),['First queued']);assert.equal(t.state.jobs.length,1);
  await t.tick();assert.deepEqual(await t.page.evaluate('__sends'),['First queued']);await t.page.evaluate('__complete()');await t.tick();assert.deepEqual(await t.page.evaluate('__sends'),['First queued','Second queued']);assert.equal(t.state.jobs.length,0);
  await t.page.evaluate('__complete()');await t.tick();assert.equal(t.state.conversations[A].waiting,null);assert.equal(await t.page.locator('#cq2-panel').count(),0);assert.equal(t.calls.filter(x=>['send','localSend'].includes(x)).length,2);
 });
 await run('Fast completed turns recover without ever observing Stop or busy',true,async t=>{
  await t.page.evaluate('__complete()');await t.tick(20);assert.deepEqual(await t.page.evaluate('__sends'),['First queued','Second queued']);assert.equal(t.state.jobs.length,0);assert.equal(t.state.conversations[A].waiting,null);assert.equal(await t.page.locator('#cq2-panel').count(),0);assert.equal(t.calls.filter(x=>['send','localSend'].includes(x)).length,2);
 });
 const out={passed:results.filter(x=>x.passed).length,total:results.length,results,errors,environment:'Isolated '+(process.env.CQ_FIREFOX?'Firefox':'Chromium')+'; synthetic transcript/composer, simulated RPC and storage, production adapter/coordinator/panel; no live account.'};
 if(process.env.CQ_RESULTS)writeFileSync(process.env.CQ_RESULTS,JSON.stringify(out,null,2));console.log(JSON.stringify({passed:out.passed,total:out.total,errors}));if(out.passed!==out.total||errors.length)process.exitCode=1;
}finally{await browser.close();}
