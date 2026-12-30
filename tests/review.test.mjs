import test from 'node:test';
import assert from 'node:assert/strict';
import {newState,addJob} from '../core/model.mjs';
import {asks,conflicts,version,reversible,restoreChange,reviewAction} from '../core/review.mjs';
import {batch} from '../core/workflows.mjs';
import {applyMerge,mergePlan} from '../core/control.mjs';
const a='11111111-1111-4111-8111-111111111111';
function seed(){
 const s=newState();
 for(const text of ['Publica el informe','No publiques el informe','Review tests'])addJob(s,{target:{id:a,url:'https://chatgpt.com/c/'+a},text,files:[]});
 return s;
}
test('questions ignore quotations and inline answered questions',()=>{
 assert.ok(asks('Dime. ¿Qué opción prefieres?'));assert.ok(asks('Please confirm the branch.'));
 assert.ok(!asks('> Is it ready?'));assert.ok(!asks('¿Funciona? Sí.'));
});
test('local opposite imperatives only flag the matching pair',()=>{
 const s=seed();assert.deepEqual([...conflicts(s.jobs)],s.jobs.slice(0,2).map(j=>j.id));
});
test('undo merge restores ordered originals without pausing',()=>{
 const s=seed(),ids=s.jobs.map(j=>j.id);
 reversible(s,[a],'Fusión',()=>applyMerge(s,{ids,preview:mergePlan(s,ids,false)}),1);
 assert.equal(s.jobs.length,1);restoreChange(s,s.undoChange.token,10);
 assert.deepEqual(s.jobs.map(j=>j.id),ids);assert.equal(s.conversations[a].paused,false);
});
test('undo rejects subsequent edits or a submitted message',()=>{
 for(const mutation of [j=>j.editRevision=1,j=>j.status='submitting']){
  const s=seed();reversible(s,[a],'Orden',()=>s.jobs.reverse(),1);
  mutation(s.jobs[0]);assert.throws(()=>restoreChange(s,s.undoChange.token,10));
 }
});
test('batch removal can be undone once with original file references',()=>{
 const s=seed();s.jobs[0].files=[{id:'file'}];const ids=s.jobs.map(j=>j.id);
 reversible(s,[a],'Retirada',()=>batch(s,{action:'remove',ids},1),1);
 const token=s.undoChange.token;restoreChange(s,token,2);
 assert.equal(s.jobs[0].files[0].id,'file');assert.equal(s.removals.length,0);
 assert.throws(()=>restoreChange(s,token,3));
});
test('versions are bounded, revision checked and restored for review',()=>{
 const s=seed(),j=s.jobs[0];
 for(let i=0;i<8;i++){version(j);j.text=String(i);}
 assert.equal(j.versions.length,5);
 const args={id:j.id,index:0,at:j.versions[0].at,action:'restore',revision:0};
 reviewAction(s,args,100);assert.equal(j.text,'6');assert.equal(j.status,'held');assert.equal(s.conversations[a].paused,false);
 assert.throws(()=>reviewAction(s,args,101));
});
test('undo restores the interrupted flag, interleaved order and held neighbors',()=>{
 const s=seed(),b='22222222-2222-4222-8222-222222222222';
 s.conversations[a].interrupted=false;
 s.jobs[2].status='held';
 const other=addJob(s,{target:{id:b,url:'https://chatgpt.com/c/'+b},text:'B',files:[]});
 s.jobs.splice(1,0,s.jobs.pop());const ids=s.jobs.map(j=>j.id);
 reversible(s,[a],'Retirada',()=>batch(s,{action:'remove',ids:[ids[0]]},1),1);
 restoreChange(s,s.undoChange.token,3);
 assert.deepEqual(s.jobs.map(j=>j.id),ids);assert.equal(s.conversations[a].interrupted,false);
 assert.equal(s.jobs[3].status,'held');assert.equal(s.jobs[1],other);
});
test('undo does not overwrite resolved text when a preparation is returned to queued',()=>{
 const s=seed();reversible(s,[a],'Orden',()=>s.jobs.reverse(),1);
 s.jobs[0].text='resolved';s.jobs[0].boundReply={user:'a',final:'b'};
 assert.throws(()=>restoreChange(s,s.undoChange.token,2));
});
test('opposing instructions flag every matching row',()=>{
 const s=seed();s.jobs[2].text=s.jobs[0].text;s.jobs.reverse();
 s.jobs.push({...s.jobs.at(-1),id:'third',text:'No publiques el informe'});
 assert.equal(conflicts([s.jobs[0],s.jobs[2],s.jobs[3]]).size,3);
});
test('prefix records original text and repeated batch requests are harmless',()=>{
 const s=seed(),j=s.jobs[0],p={action:'prefix',ids:[j.id],prefix:'Check ',requestId:'same'};
 batch(s,p,1);batch(s,p,2);
 assert.equal(j.text,'Check Publica el informe');assert.equal(j.versions[0].text,'Publica el informe');
});
