import test from 'node:test';
import assert from 'node:assert/strict';
import {isDecision,matches,flowMark,draftList,timedStats,published,newer,waitGrace} from '../core/assist.mjs';
test('optional followups differ from a required decision',()=>{
 assert.equal(isDecision('He terminado. ¿Quieres que también añada un gráfico?'),false);
 assert.equal(isDecision('Necesito que elijas. ¿Cuál prefieres?'),true);
 assert.equal(isDecision('¿Procedo?'),true);
 assert.equal(isDecision('¿Quieres que también borre los originales?'),true);
 assert.equal(isDecision('Done. Would you also like me to export it?'),false);
});
test('conditional routing uses literal comparisons',()=>{
 for(const [operator,ok] of [['exact',false],['starts',true],['absent',false],['contains',true]])
  assert.equal(matches({operator,match:'OK'},' ok, listo'),ok);
 assert.ok(matches({match:'OK',operator:'exact'},' ok '));
});
test('step-scoped loop detection normalizes formatting',async()=>{
 const mark=await flowMark({step:2},'Completado con éxito');
 assert.equal(mark,await flowMark({step:2},' completado   CON éxito '));
 assert.notEqual(mark,await flowMark({step:2},'Completado con errores'));
 assert.notEqual(mark,await flowMark({step:1},'Completado con éxito'));
});
test('grace restarts after edits and a long sleep',()=>{
 const j={},s={delay:5};assert.ok(waitGrace(j,s,'A',0));assert.ok(waitGrace(j,s,'B',4900));
 assert.ok(waitGrace(j,s,'B',5000));assert.ok(waitGrace(j,s,'B',30000));
 assert.equal(waitGrace(j,s,'B',35000),false);
});
test('draft retention is limited by age, entry count and editor key',()=>{
 let entries=[];for(let i=0;i<30;i++)entries=draftList(entries,i,{key:String(i),text:'x',at:i});
 assert.equal(entries.length,20);assert.equal(draftList(entries,50,{key:'29',text:''}).length,19);
 assert.equal(draftList(entries,86400030).length,0);
});
test('aggregate times separate chats and models and ignore unmeasured deliveries',()=>{
 const data=[10,20,30,40,null].map(duration=>({duration,conversationId:'A',engine:'M'}));
 const stats=timedStats([...data,{...data[0],engine:'X'},{...data[0],conversationId:'B'}]);
 assert.equal(stats.length,3);assert.equal(stats[0].median,25);assert.equal(stats[0].p90,40);
});
test('the public channel must match the installed ID and declared version',()=>{
 const xml='<app appid="abc"><updatecheck codebase="https://github.com/alexx-ftw/chatgpt-tab-queue/releases/download/v1.10.0/chatgpt-queue.crx" version="1.10.0"/></app>';
 assert.ok(newer(published(xml,'abc'),'1.9.9'));assert.ok(!newer('1.5.0','1.5.0'));
 assert.throws(()=>published(xml,'other'));assert.throws(()=>published(xml.replace('v1.10','v1.9'),'abc'));
});
