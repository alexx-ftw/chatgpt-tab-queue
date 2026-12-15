import test from 'node:test';
import assert from 'node:assert/strict';
import {dom} from './dom-harness.mjs';
import {selectCapturedFiles} from '../core/files.mjs';
// Structural reproduction of the closed native annotation chip; no private text.
const chip=(count=1,remove=true)=>`<div class="group relative inline-flex"><span class="group/composer-attachment"><button data-composer-attachment-pill="true" type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed"><div><svg aria-hidden="true"></svg></div><div data-tooltip-enablement-target="true"><span><span>${count} annotation${count===1?'':'s'}</span></span></div></button>${remove?'<button type="button" aria-label="Remove annotations attachment"></button>':''}</span></div>`;
const file=(name)=>`<div data-file-name="${name}"><span>${name}</span><button aria-label="Remove ${name}"></button></div>`;
const selection='<span><span class="whitespace-pre-wrap">Selected quote</span><button aria-label="Selection"></button><button aria-label="Remove selected text 1"></button></span>';
const form=(cards,text='')=>dom(`<html><body><main><form data-chatgpt-composer><div data-composer-attachments>${cards}</div><div data-composer-markdown contenteditable="true" role="textbox"><p>${text||'<br class="ProseMirror-trailingBreak"/>'}</p></div><button aria-label="Send" type="submit"></button></form></main></body></html>`);
test('closed annotation-only composer is a native context, never a file or a text selection',()=>{
 const s=form(chip()).page({cmd:'capture'});assert.equal(s.text,'');assert.equal(s.sendEnabled,true);assert.equal(s.attachments.count,1);assert.equal(s.attachments.items[0].kind,'annotation');assert.equal(s.attachments.annotationCount,1);assert.equal(s.attachments.unsupported,true);assert.match(s.attachments.annotationError,/anotaciones/i);assert.equal(s.attachments.selections.length,0);assert.equal(s.queueText,'');assert.throws(()=>selectCapturedFiles(s.attachments,[]),/anotaciones/i);
});
test('grouped annotation count is distinct from attachment card count',()=>{const s=form(chip(3)).page();assert.equal(s.attachments.count,1);assert.equal(s.attachments.annotationCount,3);assert.equal(s.attachments.items[0].annotationCount,3);});
test('annotations block mixed text, PDF and selections rather than enqueueing a partial message',()=>{
 const x=form(chip(2)+file('report.pdf')+selection,'My request'),s=x.page({cmd:'capture'});assert.equal(s.attachments.annotationCount,2);assert.equal(s.attachments.unsupported,true);assert.equal(s.attachments.count,3);assert.equal(s.attachments.items.filter(x=>x.kind==='file').length,1);assert.throws(()=>selectCapturedFiles(s.attachments,[{name:'report.pdf',type:'application/pdf'}]),/anotaciones/i);assert.equal(x.page({cmd:'verifyFiles',expectedFiles:[{name:'report.pdf',type:'application/pdf'}],expectedSelections:['Selected quote']}).match,false);assert.equal(x.page({cmd:'send',text:'My request',expectedFiles:[{name:'report.pdf'}]}).clicked,false);
});
test('native annotations cannot be cleared even if their label matches a captured filename',()=>{const x=form(chip(),'My request');let removals=0;x.document.querySelector('[aria-label="Remove annotations attachment"]').addEventListener('click',()=>removals++);assert.throws(()=>x.page({cmd:'clear',expectText:'My request',expectedFiles:[{name:'annotations attachment'}]}));assert.equal(removals,0);assert.equal(x.page().text,'My request');assert.equal(x.page().attachments.count,1);});
test('an annotation pill with a missing remover still blocks partial capture',()=>{const s=form(chip(2,false)+file('report.pdf')).page();assert.equal(s.attachments.unsupported,true);assert.equal(s.attachments.annotationCount,2);assert.throws(()=>selectCapturedFiles(s.attachments,[{name:'report.pdf',type:'application/pdf'}]),/anotaciones/i);});
test('a normal filename containing annotation does not become an opaque annotation',()=>{const s=form(file('1 annotation.pdf')).page();assert.equal(s.attachments.annotationCount,0);assert.equal(s.attachments.unsupported,false);assert.equal(s.attachments.items[0].kind,'file');assert.equal(selectCapturedFiles(s.attachments,[{name:'1 annotation.pdf',type:'application/pdf'}]).length,1);});
test('a native annotation remover with unknown count is not treated as a file',()=>{const s=form(chip().replace('1 annotation','Annotations')).page();assert.equal(s.attachments.items[0].kind,'annotation');assert.equal(s.attachments.annotationCount,null);assert.equal(s.attachments.unsupported,true);});
test('file matching rejects an annotation item even if an old capture omitted its unsupported flag',()=>{assert.throws(()=>selectCapturedFiles({count:1,items:[{kind:'annotation',label:'Remove annotations attachment',name:'annotations attachment'}]},[{name:'annotations attachment',type:'text/plain'}]),/anotaciones/i);});
const popover=(rows,id='annotation-popup')=>`<div data-radix-popper-content-wrapper=""><div role="dialog" id="${id}" data-slot="popover-content" data-state="open"><div><ol>${rows.map((r,i)=>`<li><button type="button"><span>${i+1}.</span><span><span><span>Selected text:</span><span class="whitespace-pre-wrap">${r.text}</span></span>${r.comment===undefined?'':`<span><span>Comment:</span><span class="whitespace-pre-wrap">${r.comment}</span></span>`}</span></button><div><button aria-label="Edit annotation ${i+1}"><svg aria-hidden="true"></svg></button><button aria-label="Delete annotation ${i+1}"><svg aria-hidden="true"></svg></button></div></li>`).join('')}</ol></div></div></div>`;
function opened(rows,{cards='',count=rows.length,text='',change=x=>x}={}){
 const html=chip(count).replace('aria-expanded="false"','aria-expanded="true" aria-controls="annotation-popup"').replace('data-state="closed"','data-state="open"');
 return dom(`<html><body><main><form data-chatgpt-composer=""><div data-composer-attachments="">${html}${cards}</div><div data-composer-markdown="" contenteditable="true" role="textbox"><p>${text||'<br class="ProseMirror-trailingBreak"/>'}</p></div><button aria-label="Send" type="submit"></button></form></main>${change(popover(rows))}</body></html>`);
}
test('expanded annotation list preserves the exact multiline text, order, and duplicates without native anchors',()=>{
 const x=opened([{text:'First\n  indented'},{text:'First\n  indented'}]);const r=x.page({cmd:'readOpenAnnotations'});
 assert.equal(r.attachments.annotationEntries.length,2);assert.equal(r.attachments.annotationEntries[0].text,'First\n  indented');assert.equal(r.attachments.annotationEntries[1].comment,null);
 assert.equal(r.queueText,'# Annotated context:\n\n## Note 1\n\n> First\n>   indented\n\n## Note 2\n\n> First\n>   indented\n\n## Request:\n\n');assert.equal(r.queueDoc,null);assert.equal(selectCapturedFiles(r.attachments,[]).length,0);
 assert.equal(x.page({cmd:'inspect'}).attachments.unsupported,true);
});
test('explicit plain comment field, ordinary selection, file and request remain separate',()=>{
 const x=opened([{text:'Selected excerpt',comment:'My comment\nSecond line'}],{cards:file('report.pdf')+selection,text:'My request'});const r=x.page({cmd:'readOpenAnnotations'});
 assert.equal(r.queueText,'# Annotated context:\n\n## Note 1\n\n> Selected excerpt\n\nComment:\n\nMy comment\nSecond line\n\n# Selected text:\n\n## Selection 1\n\n> Selected quote\n\n## My request:\n\nMy request');
 const pdf={name:'report.pdf',type:'application/pdf'};assert.equal(selectCapturedFiles(r.attachments,[pdf])[0],pdf);
});
for(const [name,opts] of [
 ['count mismatch',{count:2}],
 ['foreign popover',{change:s=>s.replace('id="annotation-popup"','id="foreign"')}],
 ['unknown comment layout',{change:s=>s.replace('Comment:','Unrecognized:')}],
 ['hidden quote',{change:s=>s.replace('class="whitespace-pre-wrap"','class="whitespace-pre-wrap" hidden=""')}],
 ['editing annotation',{change:s=>s.replace('</ol>','</ol><textarea>Unsaved comment</textarea>')}],
 ['wrong row number',{change:s=>s.replace('Delete annotation 1','Delete annotation 2')}],
 ['unrecognized companion',{cards:'<span>Unknown reference</span>'}],
 ['another dialog',{change:s=>s+'<div role="dialog">Other dialog</div>'}]
])test('expanded capture refuses '+name,()=>{const x=opened([{text:'Quote',comment:'Comment'}],opts);assert.throws(()=>x.page({cmd:'readOpenAnnotations'}),/anotaciones/i);});
test('before native group removal the saved annotation snapshot and queued text must match',()=>{
 const x=opened([{text:'Quote'}],{text:'Request'}),r=x.page({cmd:'readOpenAnnotations'});let removed=0;x.document.querySelector('[aria-label="Remove annotations attachment"]').addEventListener('click',()=>removed++);
 const args={cmd:'readOpenAnnotations',removeAnnotations:true,annotationEntries:r.attachments.annotationEntries,expectText:r.queueText,sourceText:r.text,selectedTexts:[],expectedFiles:[]};
 assert.throws(()=>x.page({...args,expectText:'Wrong'}),/cambiaron/);assert.throws(()=>x.page({...args,annotationEntries:[{text:'Different',comment:null}]}),/cambiaron/);assert.equal(removed,0);x.page(args);assert.equal(removed,1);
});
