import test from 'node:test';
import assert from 'node:assert/strict';
import {budget,exhausted,hours,gate,cutoff,resumeFlow} from '../core/run.mjs';
import {startFlow,simulate,nextStep} from '../core/flows.mjs';
import {newState} from '../core/model.mjs';
const a='11111111-1111-4111-8111-111111111111';
const node=(text,yes=0,no=0)=>({url:'https://chatgpt.com/c/'+a,text,engine:'',effort:'',match:'',yes,no});
test('simulator follows branches and reuses only explicit replies',()=>{
 const nodes=[node('{{proyecto}} {{campo:nombre}}',2),node('Lee {{respuesta}}',3),node('{{respuesta_1}} + {{respuesta_2}}')];
 const p={nodes,limit:4,fields:{'campo:nombre':'tema'}};
 assert.deepEqual(simulate(p,['uno','dos'],{[a]:'A'}).map(x=>x.text),['A tema','Lee uno','uno + dos']);
 assert.equal(simulate(p,[],{[a]:'A'})[0].missing,true);
 assert.throws(()=>simulate({...p,fields:{}},[]),/campo/);
 assert.throws(()=>simulate({nodes:[node('{{respuesta_2}}')],limit:1},[]),/valor/);
});
test('simulation bounds loops and supports negative branch',()=>{
 const nodes=[{...node('Prueba',0,1),match:'FIN'}];
 assert.equal(simulate({nodes,limit:3},['a','b','c']).length,3);
 assert.equal(simulate({nodes,limit:3},['FIN']).length,1);
});
test('local hours include start and exclude end with overnight cutoff',()=>{
 const time=h=>+new Date(2026,1,1,h);
 const c={hours:hours('22:00','06:00')};
 assert.equal(gate({},c,time(22)),'');
 assert.equal(gate({},c,time(5)),'');
 assert.ok(gate({},c,time(6)));
 assert.equal(cutoff({},c,time(23)),time(30));
 assert.equal(cutoff({expiresAt:time(23)},c,time(22)),time(23));
 assert.ok(gate({},{hours:hours('10:00','12:00')},time(9)));
 assert.throws(()=>hours('24:00','05:00'));
 assert.throws(()=>hours('01:00','01:00'));
});
test('budget begins at scheduled start and stops on failures',()=>{
 const b=budget({at:2000,minutes:1,failures:2},10);
 assert.equal(exhausted({budget:b},61999),'');
 assert.ok(exhausted({budget:b},62000));
 b.errors=2;assert.ok(exhausted({budget:b},30));
 assert.throws(()=>budget({minutes:-1},0));
});
test('renewal preserves verified step, receipts and remaining turns, never replays uncertain jobs',()=>{
 const s=newState();startFlow(s,{nodes:[node('uno',2),node('dos')],limit:2,minutes:1},0);
 const w={receiptId:'u',flow:s.jobs.shift().flow};
 nextStep(s,w,{lastUser:{id:'u'},finalId:'f'},{id:'f',text:'listo'},20);
 const j=s.jobs[0],flow=j.flow;s.conversations[a].paused=true;
 assert.deepEqual(flow.checkpoint,{step:1,receiptId:'u',finalId:'f'});
 j.status='uncertain';assert.throws(()=>resumeFlow(s,flow.id,61000));
 j.status='queued';resumeFlow(s,flow.id,61000);
 assert.equal(flow.left,1);assert.equal(flow.step,2);assert.equal(flow.budget.deadline,121000);
 assert.equal(s.jobs.length,1);assert.equal(s.conversations[a].paused,false);
});
