import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,addJob} from '../core/model.mjs';
import {startFlow,importRows,nextStep,cancelChain} from '../core/flows.mjs';
import {splitPrompt,parseRows} from '../core/imports.mjs';
import {watchQueue,active} from '../core/watch.mjs';
import {consolidate} from '../core/db.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const node=(id,text,yes=0,no=0)=>({url:'https://chatgpt.com/c/'+id,text,engine:'',effort:'',match:'sí',yes,no});
const nodes=[node(a,'Analiza',2,1),node(b,'Revisa {{respuesta}}',1)];
const snap={lastUser:{id:'u'},finalId:'f'};
function fixture(){
 const s=newState();startFlow(s,{nodes,limit:3},100);
 return {s,w:{receiptId:'u',beforeFinal:'x',flow:s.jobs.shift().flow}};
}
test('routing is literal, transfers only the explicit placeholder and stops at limit',()=>{
 const {s,w}=fixture();
 for(const [text,cid,expected] of [['no',a,'Analiza'],['SÍ $&',b,'Revisa SÍ $&']]){
  nextStep(s,w,snap,{text,id:'f'},100);
  const j=s.jobs.shift();assert.equal(j.conversationId,cid);assert.equal(j.text,expected);w.flow=j.flow;
 }
 nextStep(s,w,snap,{id:'f',text:'sí'},100);assert.equal(s.jobs.length,0);
});
test('unverified or stale replies never create another job',()=>{
 const {s,w}=fixture();
 for(const other of [{...snap,lastUser:{id:'wrong'}},{...snap,finalId:'x'},snap]){
  assert.throws(()=>nextStep(s,w,other,{id:other===snap?'bad':other.finalId,text:'sí'},100));
 }
 assert.equal(s.jobs.length,0);
});
test('cancelling future steps preserves the active receipt',()=>{
 const {s,w}=fixture();s.conversations[a].waiting=w;cancelChain(s,w.flow.id);
 assert.equal(w.receiptId,'u');assert.ok(!w.flow);
});
test('invalid edges, bounds and outside destinations reject before enqueue',()=>{
 for(const n of [{...nodes[0],yes:3},{...nodes[0],url:'https://example.com/c/'+a},{...nodes[0],text:'{{respuesta}}'}])
  assert.throws(()=>startFlow(newState(),{nodes:[n],limit:2},0));
 assert.throws(()=>startFlow(newState(),{nodes,limit:51},0));
});
test('recurring jobs skip missed intervals and stop at the requested count',()=>{
 const s=newState();importRows(s,{rows:['Hola'],url:nodes[0].url,interval:3,times:2},0);
 const j=s.jobs.shift();
 nextStep(s,{cid:a,recurrence:{...j.recurrence,text:j.text}},snap,null,900000);
 assert.equal(s.jobs.length,1);assert.equal(s.jobs[0].notBefore,1080000);assert.ok(!s.jobs[0].recurrence);
});
test('CSV multiline fields, JSON, TXT and Markdown delimiters',()=>{
 assert.deepEqual(parseRows('id,text\n1,"a,b\nc"\n2,"he said ""hi"""','csv'),['a,b\nc','he said "hi"']);
 assert.deepEqual(parseRows('["a",{"prompt":"b"}]','json'),['a','b']);
 assert.deepEqual(parseRows('a\r\nb','lines'),['a','b']);
 assert.deepEqual(parseRows('a\n---\nb','blocks').map(s=>s.trim()),['a','b']);
 assert.throws(()=>parseRows('a,"b','csv'));
});
test('split preserves fenced code and rejects overlong indivisible blocks',()=>{
 const code='~~~js\n'+('abc\n'.repeat(16))+'~~~\n',text='x'.repeat(70)+'\n\n'+code;
 const parts=splitPrompt(text,100);assert.equal(parts.join(''),text);assert.ok(parts.includes(code));
 assert.throws(()=>splitPrompt('~~~\n'+'abcd\n'.repeat(25)+'~~~',100));
});
test('watchdog ignores deliberate waits and flags a stalled lane only after three minutes',()=>{
 const s=newState(),seen=new Map();assert.ok(!active(s,0));
 const j=addJob(s,{target:{id:a,url:nodes[0].url},text:'x',files:[]});
 assert.ok(active(s,0));assert.equal(watchQueue(s,0,seen).length,0);
 assert.equal(watchQueue(s,180000,seen).length,1);j.notBefore=400000;
 assert.equal(watchQueue(s,180000,seen).length,0);assert.ok(!active(s,180000));
});
test('deduplication respects bytes, name and multiple copies inside a job',()=>{
 const f=(id,signature='same')=>({id,signature,name:'a',type:'text/plain',size:10});
 const s={conversations:{},jobs:[[f('a')],[f('b'),f('c')],[f('d','other')]].map(files=>({files,status:'queued'}))};
 assert.deepEqual(consolidate(s),['b']);assert.deepEqual(s.jobs[1].files.map(x=>x.id),['a','c']);
});
