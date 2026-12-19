import test from 'node:test';
import assert from 'node:assert/strict';
import {dom} from './dom-harness.mjs';
import {newState,addJob,markPreparing,markSubmitting,confirmedReceipt} from '../core/model.mjs';
const A='11111111-1111-4111-8111-111111111111';
const prompt=(id,text)=>`<div data-chatgpt-search-unit-key="turn:0:user" data-chatgpt-search-message-ids="${id}" data-accepted-prompt-id="${id}"><div data-user-message-bubble="true"><div data-search-result-target=""><div class="whitespace-pre-wrap">${text}</div></div></div></div>`;
const final=(id,hidden=false)=>`<div${hidden?' hidden=""':''}><div data-chatgpt-assistant-response="" data-final-response="" data-chatgpt-search-unit-key="turn:3:assistant" data-chatgpt-search-message-ids="${id} ${id}"><p>Completed answer</p></div></div>`;
const turn=(body,state='complete')=>`<div data-virtualized-turn=""><div data-turn-key="turn-key"><div data-talvt-turn-state="${state}">${body}<div data-markdown-copy="exclude"><button aria-label="Copy"></button><button aria-label="More actions"></button></div></div></div></div>`;
const page=(body,button='Start Voice')=>dom(`<html><body><main>${body}<form data-chatgpt-composer=""><div data-composer-markdown="" contenteditable="true" role="textbox"><p></p></div><button aria-label="${button}"></button></form></main></body></html>`,`https://chatgpt.com/c/${A}`);
test('modern completed turn needs no regenerate button',()=>{const s=page(turn(prompt('one','hello')+final('answer'))).page();assert.equal(s.state,'idle');assert.equal(s.finalId,'answer');assert.equal(s.completionSource,'turn-complete');});
test('grouped prompts use individual accepted prompt IDs and the visible final after the last user',()=>{const x=page(turn(prompt('first','one')+final('old-hidden',true)+prompt('second','two')+final('final-visible')+final('hidden-later',true)));const r=x.page({cmd:'inspect',receiptAfter:'first'});assert.equal(r.lastUser.id,'second');assert.equal(r.receiptUserCount,2);assert.equal(r.submittedUser.id,'second');assert.equal(r.finalId,'final-visible');const s=newState(),j=addJob(s,{target:{id:A,url:`https://chatgpt.com/c/${A}`},text:'two',files:[],sourceTabId:4});markPreparing(s,j.id,4,{lastUser:{id:'first'}},1);markSubmitting(s,j.id,2);assert.equal(confirmedReceipt(j,r)?.id,'second');});
test('a hidden intermediate answer cannot establish completion',()=>{const s=page(turn(prompt('one','hello')+final('hidden',true))).page();assert.equal(s.finalId,null);assert.notEqual(s.state,'idle');});
test('an answer before the latest grouped prompt is not a completion receipt',()=>{const s=page(turn(prompt('one','hello')+final('old')+prompt('two','next'))).page();assert.equal(s.finalId,null);assert.notEqual(s.state,'idle');});
test('a noncomplete or unrecognized turn state is not idle even with an enabled Send button',()=>{for(const state of ['working','pending','unknown','']){const s=page(turn(prompt('one','hello')+final('partial'),state),'Send').page();assert.equal(s.finalId,null);assert.notEqual(s.state,'idle');}});
test('Stop takes precedence over complete markers',()=>{const s=page(turn(prompt('one','hello')+final('answer')),'Stop').page();assert.equal(s.state,'busy');assert.equal(s.finalId,null);});
test('a previous completed turn is not proof for a newer incomplete one',()=>{const s=page(turn(prompt('one','hello')+final('answer'))+turn(prompt('two','next'),'pending')).page();assert.equal(s.finalId,null);assert.notEqual(s.state,'idle');});
test('missing or ambiguous explicit final ID fails closed',()=>{for(const ids of ['', 'one two']){const s=page(turn(prompt('first','hello')+`<div data-chatgpt-assistant-response="" data-final-response="" data-chatgpt-search-message-ids="${ids}">Partial response</div>`)).page();assert.equal(s.finalId,null);assert.notEqual(s.state,'idle');}});
test('conflicting visible state markers fail closed',()=>{const s=page(turn(prompt('first','hello')+final('answer')+'<div data-talvt-turn-state="pending"></div>')).page();assert.notEqual(s.state,'idle');assert.equal(s.finalId,null);});
test('hidden user copies are not counted as separate prompt receipts',()=>{const s=page(turn(prompt('first','hello')+'<div hidden="">'+prompt('hidden-copy','old')+'</div>'+prompt('last','next')+final('answer'))).page({cmd:'inspect',receiptAfter:'first'});assert.equal(s.receiptUserCount,2);assert.equal(s.submittedUser.id,'last');assert.equal(s.finalId,'answer');});
test('new markers do not override the lack of a usable composer',()=>{const s=dom(`<html><body><main>${turn(prompt('one','hello')+final('answer'))}</main></body></html>`).page();assert.notEqual(s.state,'idle');assert.equal(s.finalId,null);});
test('accepted prompt ID remains distinct even when search IDs disappear',()=>{const p=prompt('first','one').replace('data-chatgpt-search-message-ids="first"','');const x=page(turn(p+prompt('second','two')+final('answer')));const r=x.page({cmd:'inspect',receiptAfter:'first'});assert.equal(r.receiptAnchorFound,true);assert.equal(r.submittedUser.id,'second');assert.equal(r.finalId,'answer');});
test('conflicting explicit accepted prompt ID does not confirm the grouped turn',()=>{const p=prompt('first','one').replace('data-accepted-prompt-id="first"','data-accepted-prompt-id="other"');const r=page(turn(p+final('answer'))).page();assert.equal(r.lastUser.id,null);assert.equal(r.finalId,null);assert.notEqual(r.state,'idle');});
test('a final response cannot share the same identity as the last user prompt',()=>{const r=page(turn(prompt('one','hello')+final('one'))).page();assert.equal(r.finalId,null);assert.notEqual(r.state,'idle');});
test('readReply requires a matching, completed final and its user prompt',()=>{
 const x=page(turn(prompt('one','hello')+final('answer')));
 const args={cmd:'readReply',conversationId:A,beforeUser:'one',finalId:'answer'};
 assert.equal(x.page(args)?.text,'Completed answer');
 assert.equal(x.page({...args,beforeUser:'two'}),null);
 assert.equal(page(turn(prompt('one','hello')+final('answer'),'working')).page(args),null);
});
test('alternate composer selectors require a unique send control',()=>{
 const x=dom('<html><body><main><form data-thread-find-composer="" data-composer-placement="thread"><div contenteditable="true" data-testid="prompt-textarea" role="textbox"><p>hello</p></div><button aria-label="Enviar mensaje"></button><button aria-label="Send"></button></form></main></body></html>');
 assert.equal(x.page().ready,true);
 assert.equal(x.page().sendEnabled,false);assert.match(x.page().blocked,/varios botones/);
});
test('native continuation is scoped to the most recent turn and rejects ambiguity',()=>{
 const button='<button>Continue generating</button>';
 const content=prompt('one','hello')+final('answer');
 assert.equal(page(turn(content+button)).page().recovery,'continue');
 assert.equal(page(turn(content+button+button)).page().recovery,null);
 assert.equal(page(turn(content+'<pre>'+button+'</pre>')).page().recovery,null);
 assert.equal(page(turn(content+button+'<div role="alert">Usage limit reached</div>')).page().recovery,null);
 assert.equal(page(turn(content+button)).page({cmd:'recoverTurn',beforeUser:'wrong',action:'continue',conversationId:A}),false);
});
test('retry requires a generation error and rejects unrelated buttons',()=>{
 const retry='<button>Retry</button>',error='<div role="alert">Error generating a response</div>';
 const body=prompt('one','hello')+final('end');
 assert.equal(page(turn(body+retry)).page().recovery,null);
 assert.equal(page(turn(body+error+retry)).page().recovery,'retry');
 assert.equal(page(turn(body+'<div role="alert">Payment failed</div>'+retry)).page().recovery,null);
});
test('explicit truncation applies only to the latest turn',()=>{
 const cut=turn(prompt('one','hello')+final('end')+'<span data-finish-reason="length">Truncated</span>');
 assert.equal(page(cut).page().interrupted,true);
 assert.equal(page(cut+turn(prompt('two','new')+final('ok'))).page().interrupted,false);
});
test('alternate composer marker requires a unique visible form',()=>{
 const form='<form data-testid="composer"><textarea id="prompt-textarea"></textarea><button aria-label="Start Voice"></button></form>';
 const inspect=body=>dom('<html><body><main>'+body+'</main></body></html>').page();
 assert.equal(inspect(form).ready,true);assert.equal(inspect(form+form).ready,false);
});
