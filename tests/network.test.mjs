import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,recoverAfterUpdate} from '../core/model.mjs';
import {compile,completeNode,startNetwork,blocked} from '../core/network.mjs';
import {gate} from '../core/run.mjs';
import {cancelChain} from '../core/flows.mjs';
const url='https://chatgpt.com/c/11111111-1111-4111-8111-111111111111';
const root={url,text:'root',deps:[]},leaf={url,text:'{{respuesta_1}}',deps:[1]};
const snap={lastUser:{id:'u'},finalId:'f'};
function fixture(){
 const s=newState(),id=startNetwork(s,{nodes:[root,leaf,{...leaf,when:'approved'}]},0);
 const w={receiptId:'u',flow:s.jobs.shift().flow};return {s,id,w};
}
test('cycles, missing connections and undeclared variables fail before enqueue',()=>{
 for(const bad of [{...leaf,deps:[2]},{...leaf,deps:[]},{...leaf,text:'{{global:x}}'}])assert.throws(()=>compile([root,bad]));
 assert.equal(compile([{...root,text:'{{global:tema}}'}],{tema:'datos'})[0].text,'datos');
});
test('wrong receipt cannot unlock pending nodes, conditions are independent and answers are not evaluated twice',()=>{
 const {s,w}=fixture();
 assert.throws(()=>completeNode(s,w,snap,{id:'wrong',text:'oops'}));
 assert.ok(gate(s.jobs[0],{},0));
 completeNode(s,w,snap,{id:'f',text:'{{respuesta_1}} quoted'});
 assert.equal(s.jobs[0].text,'{{respuesta_1}} quoted');
 assert.equal(blocked(s.jobs[0]),'');assert.match(blocked(s.jobs[1]),/Condición/);
 cancelChain(s,w.flow.id);assert.equal(s.jobs.length,0);
});
test('upgrading a 1.6 queue preserves manual pause and prevents duplicate uncertain sends',()=>{
 const s=JSON.parse(readFileSync(new URL('./fixtures/queue-1.6.0.json',import.meta.url)));
 const before=structuredClone(s.jobs[1].flow);
 recoverAfterUpdate(s);assert.equal(s.paused,true);assert.equal(s.jobs.length,2);
 assert.equal(s.jobs[0].status,'uncertain');assert.equal(s.jobs[1].text,'follow up');assert.deepEqual(s.jobs[1].flow,before);
});
test('blocked branch does not prevent sibling resolution or snapshot revision change',()=>{
 const {s,w}=fixture();s.jobs[0].status='held';
 completeNode(s,w,snap,{id:'f',text:'approved'});
 assert.match(blocked(s.jobs[0]),/revisión/);assert.equal(s.jobs[1].text,'approved');
 assert.equal(s.jobs[1].editRevision,1);assert.equal(blocked(s.jobs[1]),'');
});
