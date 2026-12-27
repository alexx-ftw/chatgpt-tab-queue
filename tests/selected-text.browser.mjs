/** Real Chromium DOM in ISOLATED world, intercepted fixture page and mocked RPC.
 * No personal browser profile, live ChatGPT request or real chat send. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {receiptMatches} from '../core/model.mjs';
const {chromium}=await import(process.env.CQ_PLAYWRIGHT||'playwright');
const root=new URL('../',import.meta.url),A='11111111-1111-4111-8111-111111111111';
const URL_TEXT='https://example.org/reference';
const icon='<span contenteditable="false"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16"><title>GitHub</title><circle cx="8" cy="8" r="6" fill="currentColor"/></svg></span>';
const esc=s=>s.replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const chip=(url=URL_TEXT)=>`<span contenteditable="false" data-type="link" class="link">${icon}<a href="${esc(url)}">${esc(url)}</a></span>`;
const html=`<!doctype html><html><head><meta charset="utf-8"><title>Queue selection regression</title><style>
:root{--color-text:#eee;--text-primary:#eee;--text-secondary:#aaa;--main-surface-primary:#171717;--main-surface-secondary:#282828;--border-light:#ffffff22}*{box-sizing:border-box}body{margin:0;background:#171717;color:#eee;font:14px system-ui}main{max-width:920px;margin:35px auto;padding:20px}#transcript{min-height:150px}.subtle{color:#aaa;font-size:12px}form{background:#262626;border-radius:30px;padding:18px 22px;margin-top:8px}[contenteditable=true]{outline:0;min-height:32px;overflow-wrap:anywhere}.link{color:#729bdc;display:inline-flex;align-items:center;gap:6px}.link a{color:inherit}button{color:inherit;background:transparent;border:0;padding:5px}footer{display:flex;justify-content:space-between;align-items:center}p{margin:0}input[type=file]{display:none}.file{border:1px solid #8884;border-radius:8px;padding:8px;margin:4px}
</style></head><body><main><h2>ChatGPT</h2><div id="transcript">Respuesta en curso</div><p class="subtle">ChatGPT can make mistakes. Check important info.</p><form data-chatgpt-composer><div data-above-composer-portal></div><div data-composer-attachments></div><div data-composer-markdown contenteditable="true" role="textbox" aria-label="Ask ChatGPT"><p></p></div><input type="file" multiple aria-label="Attach files"><footer><button type="button" aria-label="Add files and more">+</button><button type="button" aria-label="Select ChatGPT model" data-selected-reasoning-effort="max">Extra High</button><button type="button" aria-label="Stop" id="send">■</button></footer></form></main><script>
window.busy=true;window.sent=[];const editor=document.querySelector('[data-composer-markdown]'),send=document.getElementById('send');
function sync(){send.setAttribute('aria-label',busy?'Stop':editor.innerText.trim()||document.querySelector('[aria-label="Remove annotations attachment"]')?'Send':'Start Voice')}
editor.addEventListener('input',sync);window.finish=()=>{busy=false;sync()};
// Native fixture serializes editor paragraphs, not rendered paragraph spacing.
send.onclick=()=>{if(busy)return;const text=[...editor.childNodes].map(n=>n.textContent||'').join('\\n').trim();sent.push(text);const bubble=document.createElement('div');bubble.setAttribute('data-user-message-bubble','true');bubble.setAttribute('data-message-id','receipt-'+sent.length);const t=document.createElement('span');t.setAttribute('data-message-text','');t.textContent=text;bubble.append(t);document.getElementById('transcript').append(bubble);editor.innerHTML='<p><br class="ProseMirror-trailingBreak"></p>';busy=true;sync()};
editor.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();send.click()}});
document.querySelector('input[type=file]').addEventListener('change',e=>{for(const f of e.target.files){const c=document.createElement('div');c.className='file';c.setAttribute('data-file-name',f.name);const t=document.createElement('span');t.textContent=f.name;const b=document.createElement('button');b.type='button';b.setAttribute('aria-label','Remove '+f.name);b.textContent='×';b.onclick=()=>c.remove();c.append(t,b);document.querySelector('[data-composer-attachments]').append(c)}});

window.addSelected=(text,numbered=false)=>{
 const number=document.querySelectorAll('[aria-label^="Remove selected text"]').length+1;
 const outer=document.createElement('span');outer.className='group group/composer-attachment';
 const surface=document.createElement('span');surface.className='composer-attachment-surface';
 const preview=document.createElement('span');preview.className='line-clamp-4 whitespace-pre-wrap';preview.style.cssText='display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-wrap;max-width:230px';preview.textContent=text;
 const label=document.createElement('span');label.textContent=numbered?'Selection '+number:'Selection';
 const open=document.createElement('button');open.type='button';open.setAttribute('aria-label',label.textContent);
 surface.append(preview,label,open);const remove=document.createElement('button');remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','Remove selected text '+(document.querySelectorAll('[aria-label^="Remove selected text"]').length+1));
 remove.onclick=()=>{outer.remove();let i=1;const left=[...document.querySelectorAll('[aria-label^="Remove selected text"]')];for(const b of left){b.setAttribute('aria-label','Remove selected text '+i);const o=b.parentElement.querySelector('button');if(numbered){o.setAttribute('aria-label',left.length===1?'Selection':'Selection '+i);}i++;}};
 outer.append(surface,remove);document.querySelector('[data-composer-attachments]').append(outer);
};
window.nativeSentAnnotations=[];window.annotationRemovals=0;window.nativeTabObserved=0;
window.annotationClicks={open:0,close:0,edit:0,delete:0};
window.addAnnotations=(rows=1,config={})=>{
 const count=Array.isArray(rows)?rows.length:rows,card=document.createElement('span');card.className='group/composer-attachment';
 const pill=document.createElement('button');pill.type='button';pill.dataset.composerAttachmentPill='true';pill.setAttribute('aria-haspopup','dialog');pill.setAttribute('aria-expanded','false');pill.textContent=count+' annotation'+(count===1?'':'s');
 const remove=document.createElement('button');remove.type='button';remove.setAttribute('aria-label','Remove annotations attachment');remove.textContent='×';let popup=null;
 const close=()=>{popup?.remove();popup=null;pill.setAttribute('aria-expanded','false');pill.dataset.state='closed';};
 remove.onclick=()=>{annotationRemovals++;close();card.remove();sync()};
 if(Array.isArray(rows)){
  pill.dataset.fixtureRows=JSON.stringify(rows);if(!config.noControls)pill.setAttribute('aria-controls','fixture-annotation-popover');
  pill.onclick=()=>{if(popup){annotationClicks.close++;close();return;}annotationClicks.open++;pill.setAttribute('aria-expanded','true');pill.dataset.state='open';
   const show=()=>{if(!card.isConnected||pill.getAttribute('aria-expanded')!=='true')return;popup=document.createElement('div');popup.dataset.radixPopperContentWrapper='';const dialog=document.createElement('div');dialog.id='fixture-annotation-popover';dialog.setAttribute('role','dialog');dialog.dataset.slot='popover-content';dialog.dataset.state='open';dialog.tabIndex=-1;const list=document.createElement('ol');
    const values=JSON.parse(pill.dataset.fixtureRows);for(const [i,n] of values.entries()){
     const row=document.createElement('li'),button=document.createElement('button'),number=document.createElement('span'),fields=document.createElement('span'),controls=document.createElement('div');button.type='button';number.textContent=(i+1)+'.';
     const addField=(heading,text)=>{const field=document.createElement('span'),name=document.createElement('span'),value=document.createElement('span');name.textContent=heading;value.className='whitespace-pre-wrap';value.style.whiteSpace='pre-wrap';value.textContent=text;field.append(name,value);fields.append(field);};
     addField('Selected text:',n.text);if(n.comment!==undefined)addField(config.unknownComment?'Unknown:':'Comment:',n.comment);button.append(number,fields);
     for(const kind of ['Edit','Delete']){const b=document.createElement('button');b.type='button';b.setAttribute('aria-label',kind+' annotation '+(i+1));b.addEventListener('click',()=>annotationClicks[kind.toLowerCase()]++);controls.append(b);}row.append(button,controls);list.append(row);
    }dialog.append(list);popup.append(dialog);document.body.append(popup);dialog.focus({preventScroll:true});};
   if(config.delay)setTimeout(show,config.delay);else show();};
 }
 card.append(pill,remove);document.querySelector('[data-composer-attachments]').append(card);sync();
};
document.addEventListener('keydown',e=>{if(e.key==='Tab'&&!e.defaultPrevented)nativeTabObserved++});
window.nativeSentSelections=[];
const nativeClick=send.onclick;send.onclick=()=>{if(busy)return;nativeSentSelections.push([...document.querySelectorAll('.whitespace-pre-wrap')].map(e=>e.textContent));nativeSentAnnotations.push([...document.querySelectorAll('[data-composer-attachment-pill]')].map(e=>e.textContent));nativeClick();for(const b of document.querySelectorAll('[aria-label^="Remove selected text"],[aria-label="Remove annotations attachment"]'))b.click();};

</script></body></html>`;
const browser=await chromium.launch({headless:true}),results=[],errors=[];
async function setup(){
 const context=await browser.newContext({viewport:{width:1100,height:700}});
 await context.route('**/*',r=>r.fulfill({contentType:'text/html',body:html}));
 const page=await context.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(String(e)));
 await page.goto('https://chatgpt.com/c/'+A);
 const cdp=await context.newCDPSession(page),tree=await cdp.send('Page.getFrameTree');
 const {executionContextId}=await cdp.send('Page.createIsolatedWorld',{frameId:tree.frameTree.frame.id,worldName:'queue-link-isolated'});
 const iso=async expression=>{const r=await cdp.send('Runtime.evaluate',{expression,contextId:executionContextId,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)throw Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value};
 const state={version:4,revision:0,paused:false,aliases:{},isHelper:false,jobs:[],conversations:{[A]:{id:A,paused:false}},helpers:{},draftBackups:{},settings:{preserveModel:true}};
 await iso(`globalThis.__state=${JSON.stringify(state)};globalThis.__files=new Map();globalThis.__listeners=[];globalThis.__calls=[];
 globalThis.__emit=()=>{__state.revision++;for(const f of __listeners)f({channel:'cq2',type:'STATE_CHANGED'},{id:'fixture'},()=>{})};
 globalThis.chrome={runtime:{id:'fixture',getManifest:()=>({version:'0.6.6'}),onMessage:{addListener(f){__listeners.push(f)},removeListener(f){__listeners=__listeners.filter(x=>x!==f)}},async sendMessage(m){__calls.push(m.type);try{let value=true;switch(m.type){
 case 'GET_STATE':case 'HELLO':value=structuredClone(__state);break;
 case 'CAPTURE':value=await CQPage(m.annotationCapture?{cmd:'captureAnnotated',expectedRoute:m.expectedRoute,expectedLocalId:m.expectedLocalId,sourceText:m.sourceText,annotationCount:m.annotationCount}:{cmd:'capture'});break;
 case 'ENQUEUE':{const id=crypto.randomUUID();__state.jobs.push({id,conversationId:m.target.id,text:m.text,doc:m.doc,files:m.fileIds.map(id=>({...__files.get(id),bytes:undefined})),status:'held'});value={id};__emit();break;}
 case 'CLEAR_COMPOSER':{if(globalThis.__changeOrdinalBeforeClear)document.querySelector('[data-composer-markdown] ol').setAttribute('start','8');if(globalThis.__changeBeforeClear){document.querySelector('.whitespace-pre-wrap').textContent='New context';document.querySelector('[data-composer-markdown]').textContent='New request';}if(globalThis.__changeAnnotationBeforeClear){const p=document.querySelector('[data-composer-attachment-pill]');const rows=JSON.parse(p.dataset.fixtureRows);rows[0].text='Changed annotation';p.dataset.fixtureRows=JSON.stringify(rows);}const j=__state.jobs.find(j=>j.id===m.jobId);value=await CQPage({cmd:m.annotationEntries?.length?'clearAnnotated':'clear',conversationId:j.conversationId,expectText:j.text,expectDoc:j.doc,expectedFiles:m.nativeFiles||[],sourceText:m.sourceText,sourceDoc:m.sourceDoc,selectedTexts:m.selectedTexts,annotationEntries:m.annotationEntries});break;}
 case 'RELEASE':__state.jobs.find(j=>j.id===m.id).status='queued';__emit();break;
 case 'FILE_BEGIN':{const id=crypto.randomUUID();value={...m.meta,id};__files.set(id,{...value,bytes:[]});break;}
 case 'FILE_PART':__files.get(m.id).bytes.push(...Array.from(atob(m.data),c=>c.charCodeAt(0)));break;
 case 'FILE_FINISH':value={...__files.get(m.id),bytes:undefined};break;
 case 'FILE_DELETE':__files.delete(m.id);break;
 case 'GET_JOB':value=__state.jobs.find(j=>j.id===m.id);break;
 }return {ok:true,value}}catch(e){return {ok:false,error:e.message}}}}};`);
 for(const file of ['core/adapter.js','core/client.js','core/file-matching.js','ui/view.js','content.js']){
  const source=file==='core/adapter.js'&&process.env.CQ_BASELINE?readFileSync(process.env.CQ_BASELINE,'utf8'):readFileSync(new URL(file,root),'utf8');await iso(source);
 }
 await page.waitForTimeout(250);
 assert.equal(await page.title(),'Queue selection regression');assert.equal(page.url(),'https://chatgpt.com/c/'+A);
 return {page,iso,close:()=>context.close(),editor:page.locator('[data-composer-markdown]')};
}
async function run(name,fn){if(process.env.CQ_CASE&&!name.includes(process.env.CQ_CASE))return;let s;try{s=await setup();await fn(s);results.push({name,passed:true})}catch(e){results.push({name,passed:false,error:e.message})}finally{await s?.close()}console.log(JSON.stringify(results.at(-1)))}
async function draft(s,html){await s.editor.evaluate((el,h)=>{el.innerHTML='<p>'+h+'</p>';el.dispatchEvent(new Event('input',{bubbles:true}))},html);await s.editor.focus()}
async function tab(s,text){await s.editor.press('Tab');await s.page.waitForTimeout(750);const jobs=await s.iso('__state.jobs');assert.equal(jobs.length,1);assert.equal(jobs[0].status,'queued');assert.equal(jobs[0].text,text);assert.equal((await s.editor.innerText()).trim(),'');assert.equal(await s.page.evaluate('sent.length'),0);return jobs[0]}const quote=(ss,t)=>'# Selected text:\n\n'+ss.map((s,i)=>`## Selection ${i+1}\n\n${s.split('\n').map(l=>'> '+l).join('\n')}`).join('\n\n')+'\n\n## My request:\n\n'+t;
async function selected(s,texts,request='Compare these options'){
 await draft(s,esc(request));await s.page.evaluate(ss=>ss.forEach(t=>window.addSelected(t)),texts);await s.editor.focus();
}
try{
 for(const shortcut of ['Alt+Enter','Ctrl+Shift+Enter'])await run('custom shortcut '+shortcut+' queues once and restores folded preference',async s=>{
  await s.iso('__state.settings.shortcut='+JSON.stringify(shortcut)+';__state.settings.folded=true;__emit()');
  await s.page.waitForTimeout(300);
  await draft(s,'Saved draft');
  await s.editor.press('Tab');
  assert.equal(await s.iso('__state.jobs.length'),0);
  await s.editor.press(shortcut.replace('Ctrl','Control'));await s.page.waitForTimeout(750);
  assert.deepEqual(await s.iso('__state.jobs.map(j=>j.text)'),['Saved draft']);
  assert.equal(await s.page.evaluate('sent.length'),0);
  assert.equal(await s.page.locator('#cq2-panel .list').isVisible(),false);
 });
 await run('native suggestion accepts first Tab and queues only the accepted draft on second Tab',async s=>{
  await s.editor.evaluate(el=>{
   el.innerHTML='<p data-empty-paragraph="true"></p>';el.firstChild.innerHTML='<span class="select-none ProseMirror-widget" data-cumberbatch="" inert aria-hidden="true" contenteditable="false"><span class="cumberbatch-content"><p><span>Suggested prompt</span></p></span><span contenteditable="false">Press Tab to accept</span></span><img class="ProseMirror-separator" alt=""><br class="ProseMirror-trailingBreak">';
   el.addEventListener('keydown',e=>{
    if(e.key!=='Tab'||e.defaultPrevented)return;
    e.preventDefault();
    el.innerHTML='<p>Suggested prompt</p>';
    el.dispatchEvent(new Event('input',{bubbles:true}));
   },{once:true});
  });
  await s.editor.press('Tab');
  assert.equal(await s.editor.textContent(),'Suggested prompt');
  assert.equal(await s.iso('__calls.includes("CAPTURE")'),false);
  await tab(s,'Suggested prompt');
 });
 for(const changed of [false,true])await run('persistent suggestion '+(changed?'requires fresh acceptance after replacement':'queues once on second Tab'),async s=>{
  await s.editor.evaluate(el=>{
   el.innerHTML='<p data-empty-paragraph="true"></p>';el.firstChild.innerHTML='<span class="ProseMirror-widget" data-cumberbatch="" inert aria-hidden="true" contenteditable="false"><span class="cumberbatch-content"><p><span>Suggested prompt</span></p></span><span contenteditable="false">Press Tab to accept</span></span><img class="ProseMirror-separator" alt=""><br class="ProseMirror-trailingBreak">';
   el.addEventListener('keydown',e=>{
    if(e.key!=='Tab')return;
    e.preventDefault();
    el.querySelector('.cumberbatch-content + span')?.remove();
   });
   el.addEventListener('input',()=>{
    el.querySelector('[data-cumberbatch]')?.remove();
    el.querySelector('img')?.remove();
   },{once:true});
  });
  await s.editor.press('Tab');
  if(changed){
   await s.editor.locator('.cumberbatch-content p span').evaluate(n=>n.textContent='Replacement');
   await s.editor.press('Tab');
  }
  assert.equal(await s.iso('__calls.includes("CAPTURE")'),false);
  await tab(s,changed?'Replacement':'Suggested prompt');
 });
 await run('suggestion restored after clear does not hold a saved job',async s=>{
  await draft(s,'Accepted prompt');
  await s.editor.evaluate(el=>{
   el.addEventListener('input',()=>{
    if(el.textContent)return;
    el.innerHTML='<p data-empty-paragraph="true"></p>';
    el.firstChild.innerHTML='<span class="ProseMirror-widget" data-cumberbatch="" inert aria-hidden="true" contenteditable="false"><span class="cumberbatch-content"><p><span>Next suggestion</span></p></span><span contenteditable="false">Press Tab to accept</span></span><img class="ProseMirror-separator" alt=""><br class="ProseMirror-trailingBreak">';
   },{once:true});
  });
  await s.editor.press('Tab');
  await s.page.waitForTimeout(750);
  assert.deepEqual(await s.iso('__state.jobs.map(j=>[j.text,j.status])'),[['Accepted prompt','queued']]);
  assert.equal(await s.iso('CQPage({cmd:"inspect"}).text'),'');
  assert.equal(await s.iso('CQPage({cmd:"inspect"}).attachments.unsupported'),false);
  assert.equal(await s.editor.locator('.cumberbatch-content').textContent(),'Next suggestion');
  await s.editor.evaluate(el=>el.firstChild.prepend('Real draft'));
  assert.equal(await s.iso('CQPage({cmd:"inspect"}).attachments.unsupported'),true);
 });
 for(const changed of [false,true])await run('resumed send with delayed suggestion removal '+(changed?'preserves an edit':'clicks once'),async s=>{
  await s.editor.evaluate(el=>{
   el.innerHTML='<p data-empty-paragraph="true"></p>';
   el.firstChild.innerHTML='<span class="ProseMirror-widget" data-cumberbatch="" inert aria-hidden="true" contenteditable="false"><span class="cumberbatch-content"><p><span>Provisional suggestion</span></p></span></span><img class="ProseMirror-separator" alt=""><br class="ProseMirror-trailingBreak">';
  });
  await s.page.evaluate('finish()');
  await s.editor.focus();
  await s.editor.evaluate((el,changed)=>{
   const widget=el.querySelector('[data-cumberbatch]').cloneNode(true);
   el.addEventListener('input',()=>{
    el.append(widget);
    setTimeout(()=>{widget.remove();if(changed)el.textContent='Edited draft';},40);
   },{once:true});
  },changed);
  const r=await s.iso('CQPage({cmd:"localSend",text:"Queued prompt",token:"resume",expectText:"",beforeUser:null,options:[]})');
  await s.page.waitForTimeout(100);
  assert.equal(r.clicked,!changed,JSON.stringify(r));
  assert.deepEqual(await s.page.evaluate('sent'),changed?[]:['Queued prompt']);
  if(changed)assert.equal(await s.editor.textContent(),'Edited draft');
  else assert.equal(r.restored,true);
 });
 await run('static selection with caption and no opener queues multiline text',async s=>{
  const text='First\n\nLast';
  await selected(s,[text],'Continue');
  await s.page.evaluate(()=>{
   const surface=document.querySelector('.composer-attachment-surface');
   surface.innerHTML='<span><span class="line-clamp-4 whitespace-pre-wrap">First\n\nLast</span></span><span><svg aria-hidden="true"></svg><span class="truncate">Selection</span></span><span aria-hidden="true"></span>';
  });
  await tab(s,quote([text],'Continue'));
  assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0);
 });
 await run('Tab with native selected text stores an explicit quote, not a File',async s=>{
  await selected(s,['Example combination']);const j=await tab(s,quote(['Example combination'],'Compare these options'));
  assert.equal(j.files.length,0);assert.equal(j.doc,null);assert.equal(await s.iso('__calls.includes("FILE_BEGIN")'),false);
  assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0);
  assert.equal(await s.page.locator('#cq2-panel .job').count(),1);assert.equal(await s.page.locator('#cq2-notice').count(),0);
  assert.equal((await s.iso('CQPage({cmd:"inspect"})')).state,'busy');
  if(process.env.CQ_EVIDENCE){mkdirSync(process.env.CQ_EVIDENCE,{recursive:true});await s.page.screenshot({path:process.env.CQ_EVIDENCE+'/selection-queued.png'});await s.page.setViewportSize({width:390,height:844});assert.ok(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await s.page.screenshot({path:process.env.CQ_EVIDENCE+'/selection-queued-mobile.png'})}
 });
 await run('several selections preserve order and duplicate text despite native renumbering',async s=>{const ss=['first\n  indented','second','second'];await selected(s,ss,'Keep order');await tab(s,quote(ss,'Keep order'));assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0)});
 await run('clamped preview retains all DOM text beyond four visible lines',async s=>{const t='Paragraph with a long selected line\n'.repeat(40);await selected(s,[t],'Summarize');await tab(s,quote([t],'Summarize'))});
 await run('selection-only request is queued without losing its text',async s=>{await selected(s,['Only context'],'');await tab(s,quote(['Only context'],''))});
 await run('selection plus PDF preserves exact file bytes and selected quotation',async s=>{
  await selected(s,['Context for this PDF'],'Analyze');const bytes=Buffer.from('%PDF-1.4\nfixture\x00\xff','latin1');await s.page.locator('input[type=file]').setInputFiles({name:'notes.pdf',mimeType:'application/pdf',buffer:bytes});
  const j=await tab(s,quote(['Context for this PDF'],'Analyze'));assert.equal(j.files.length,1);assert.equal(j.files[0].name,'notes.pdf');assert.deepEqual(await s.iso('__files.get('+JSON.stringify(j.files[0].id)+').bytes'),[...bytes]);assert.equal(await s.page.locator('[data-file-name]').count(),0);
 });
 await run('quoted selection sends once after completion and restores the next draft',async s=>{
  await selected(s,['Context'],'Question');const j=await tab(s,quote(['Context'],'Question'));await draft(s,'Unfinished next draft');await s.page.evaluate('finish()');
  const r=await s.iso('CQPage('+JSON.stringify({cmd:'localSend',text:j.text,doc:j.doc,token:'fixture-send',expectText:'Unfinished next draft',beforeUser:null,options:[]})+')');
  assert.equal(r.clicked,true,JSON.stringify({r,current:await s.iso('CQPage({cmd:"inspect"})'),html:await s.editor.innerHTML(),expected:j.text}));assert.equal(r.restored,true,JSON.stringify(r));assert.deepEqual(await s.page.evaluate('sent'),[j.text]);assert.equal(await s.editor.innerText(),'Unfinished next draft');assert.equal(s.page.url(),'https://chatgpt.com/c/'+A);
 });
 await run('a fresh native selection in the next draft is never replaced by queued text',async s=>{
  await selected(s,['First context'],'Question');const j=await tab(s,quote(['First context'],'Question'));await selected(s,['New context'],'New unfinished request');await s.page.evaluate('finish()');
  const r=await s.iso('CQPage('+JSON.stringify({cmd:'localSend',text:j.text,doc:j.doc,token:'blocked-send',expectText:'New unfinished request',beforeUser:null,options:[]})+')');assert.equal(r.clicked,false);assert.equal(await s.page.evaluate('sent.length'),0);assert.equal(await s.editor.innerText(),'New unfinished request');assert.equal(await s.page.locator('.whitespace-pre-wrap').innerText(),'New context');
 });
 for(const [name,change] of [['missing preview',()=>document.querySelector('.whitespace-pre-wrap').className='unknown'],['opaque reference',()=>document.querySelector('.group').setAttribute('data-file-id','opaque')],['empty preview',()=>document.querySelector('.whitespace-pre-wrap').textContent='']]){
  await run(name+' is not flattened or dropped',async s=>{await selected(s,['Context']);await s.page.evaluate(change);const before=await s.editor.innerHTML();await s.editor.press('Tab');await s.page.waitForTimeout(400);assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.editor.innerHTML(),before);assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),1);assert.equal(await s.page.evaluate('sent.length'),0)});
 }
 await run('selection changed after persistence leaves saved message held and new draft intact',async s=>{
  await selected(s,['Original context'],'Original request');await s.iso('__changeBeforeClear=true');await s.editor.press('Tab');await s.page.waitForTimeout(500);
  const j=await s.iso('__state.jobs[0]');assert.equal(j.status,'held');assert.equal(j.text,quote(['Original context'],'Original request'));assert.equal(await s.editor.innerText(),'New request');assert.equal(await s.page.locator('.whitespace-pre-wrap').innerText(),'New context');assert.equal(await s.iso('__calls.includes("RELEASE")'),false);
 });
 await run('native Enter retains native selected text without queue conversion',async s=>{
  await selected(s,['Native context'],'Native request');await s.page.evaluate('finish()');await s.editor.press('Enter');assert.deepEqual(await s.page.evaluate('sent'),['Native request']);assert.deepEqual(await s.page.evaluate('nativeSentSelections'),[['Native context']]);assert.equal(await s.iso('__state.jobs.length'),0);
 });
 await run('Shift+Tab leaves the selection and request untouched',async s=>{await selected(s,['Context'],'Request');await s.editor.press('Shift+Tab');await s.page.waitForTimeout(200);assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.editor.innerText(),'Request');assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),1)});
 async function numbered(s,{request='<ol start="1"><li><p>First reply</p></li><li><p>Second reply</p></li></ol>',texts=['First context','Second context']}={}){
  await s.editor.evaluate((e,h)=>{e.innerHTML=h;e.dispatchEvent(new Event('input',{bubbles:true}))},request);
  await s.page.evaluate(texts=>texts.forEach(t=>window.addSelected(t,true)),texts);await s.editor.focus();
 }
 await run('numbered labels plus ordered request: both selections and ordinals survive Tab',async s=>{
  await numbered(s);await tab(s,quote(['First context','Second context'],'1. First reply\n2. Second reply'));
  assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0);assert.equal(await s.iso('__calls.includes("FILE_BEGIN")'),false);
  assert.equal(await s.page.locator('#cq2-panel .job').count(),1);assert.equal(await s.page.locator('#cq2-notice').count(),0);
  if(process.env.CQ_EVIDENCE){mkdirSync(process.env.CQ_EVIDENCE,{recursive:true});await s.page.screenshot({path:process.env.CQ_EVIDENCE+'/numbered-queued.png'});await s.page.setViewportSize({width:390,height:844});assert.ok(await s.page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await s.page.screenshot({path:process.env.CQ_EVIDENCE+'/numbered-queued-mobile.png'});}
 });
 await run('numbered quotes send once, confirm whole receipt and restore the next draft',async s=>{
  await numbered(s);const j=await tab(s,quote(['First context','Second context'],'1. First reply\n2. Second reply'));
  await draft(s,'Next unfinished draft');await s.page.evaluate('finish()');
  const r=await s.iso('CQPage('+JSON.stringify({cmd:'localSend',text:j.text,doc:j.doc,token:'numbered-send',expectText:'Next unfinished draft',beforeUser:null,options:[]})+')');
  assert.equal(r.clicked,true,JSON.stringify(r));assert.equal(r.restored,true,JSON.stringify(r));
  assert.equal((await s.page.evaluate('sent')).length,1);assert.equal(await s.editor.innerText(),'Next unfinished draft');
  const receipt=(await s.iso('CQPage({cmd:"inspect"})')).lastUser;
  assert.equal(receiptMatches({...j,attempt:{beforeUser:null}},receipt),true);
  assert.equal(s.page.url(),'https://chatgpt.com/c/'+A);
 });
 await run('numbered selections may renumber down to unnumbered during native removal',async s=>{
  await numbered(s,{texts:['One','Duplicate','Duplicate'],request:'<p>Keep order</p>'});await tab(s,quote(['One','Duplicate','Duplicate'],'Keep order'));assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0);
 });
 await run('numbered selections and real PDF retain original bytes',async s=>{
  await numbered(s);const bytes=Buffer.from('%PDF-1.4\nnumbered-fixture\x00\xff','latin1');await s.page.locator('input[type=file]').setInputFiles({name:'numbered.pdf',mimeType:'application/pdf',buffer:bytes});
  const j=await tab(s,quote(['First context','Second context'],'1. First reply\n2. Second reply'));assert.equal(j.files.length,1);assert.deepEqual(await s.iso('__files.get('+JSON.stringify(j.files[0].id)+').bytes'),[...bytes]);
 });
 await run('list numbering edited while saving cannot clear the changed draft',async s=>{
  await numbered(s);await s.iso('__changeOrdinalBeforeClear=true');await s.editor.press('Tab');await s.page.waitForTimeout(500);
  const j=await s.iso('__state.jobs[0]');assert.equal(j.status,'held');assert.equal(j.text,quote(['First context','Second context'],'1. First reply\n2. Second reply'));
  assert.equal(await s.editor.locator('ol').getAttribute('start'),'8');assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),2);assert.equal(await s.iso('__calls.includes("RELEASE")'),false);assert.equal(await s.page.evaluate('sent.length'),0);
 });
 await run('mismatched numbered opener does not drop either selection',async s=>{
  await numbered(s);await s.page.locator('[aria-label="Selection 2"]').evaluate(e=>e.setAttribute('aria-label','Selection 7'));const before=await s.editor.innerHTML();await s.editor.press('Tab');await s.page.waitForTimeout(400);
  assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.editor.innerHTML(),before);assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),2);
 });
 await run('empty ordered-list placeholder leaves Tab native',async s=>{
  await s.editor.evaluate(e=>{e.innerHTML='<ol><li><p><br class="ProseMirror-trailingBreak"></p></li></ol>';e.dispatchEvent(new Event('input',{bubbles:true}))});await s.editor.focus();await s.editor.press('Tab');await s.page.waitForTimeout(200);
  assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.iso('__calls.includes("CAPTURE_BEGIN")'),false);
 });
 if(process.env.CQ_SOURCE_FRAGMENT)await run('provided composer excerpt: both native selections and numbered reply queue together',async s=>{
  const source=readFileSync(process.env.CQ_SOURCE_FRAGMENT,'utf8');
  const original=await s.page.evaluate(source=>{
   const form=new DOMParser().parseFromString(source,'text/html').querySelector('form');
   const selected=[...form.querySelectorAll('.whitespace-pre-wrap')].map(n=>n.textContent);
   const items=[...form.querySelector('[data-composer-markdown] ol').children].map((n,i)=>`${i+1}. ${n.textContent}`);
   document.querySelector('form').replaceWith(document.importNode(form,true));
   for(const b of document.querySelectorAll('[aria-label^="Remove selected text"]'))b.addEventListener('click',()=>{
    b.parentElement.remove();let i=1;for(const r of document.querySelectorAll('[aria-label^="Remove selected text"]')){r.setAttribute('aria-label','Remove selected text '+i);r.parentElement.querySelector('button').setAttribute('aria-label','Selection '+i++);}
   });
   return {selected,request:items.join('\n')+'\n'};
  },source);
  // Preserve all source bytes outside the repository; report assertions only.
  const expected=quote(original.selected,original.request);
  const j=await tab(s,expected);assert.equal(j.files.length,0);assert.equal(original.selected.length,2);
  assert.equal(await s.page.locator('[aria-label^="Remove selected text"]').count(),0);assert.equal(await s.page.locator('#cq2-panel .job').count(),1);
 });
 await run('annotation-only Tab stays native and does not create an incomplete pending message',async s=>{
  await s.page.evaluate('addAnnotations(101)');await s.editor.focus();await s.editor.press('Tab');await s.page.waitForTimeout(300);
  assert.match(await s.page.locator('#cq2-notice').innerText(),/anotaciones nativas/i);assert.equal(await s.page.evaluate('nativeTabObserved'),1);assert.equal(await s.page.evaluate('annotationRemovals'),0);
  assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.iso('__calls.some(x=>["CAPTURE_BEGIN","ENQUEUE","FILE_BEGIN","CLEAR_COMPOSER"].includes(x))'),false);assert.equal(await s.page.locator('[aria-label="Remove annotations attachment"]').count(),1);
 });
 await run('annotation with PDF and selected text preserves every part of the native draft',async s=>{
  await selected(s,['Keep the selection'],'Keep the request');await s.page.locator('input[type=file]').setInputFiles({name:'report.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fixture')});await s.page.evaluate('addAnnotations(3)');await s.editor.focus();await s.editor.press('Tab');await s.page.locator('#cq2-notice').waitFor({state:'visible'});
  assert.equal(await s.editor.innerText(),'Keep the request');assert.equal(await s.page.locator('.whitespace-pre-wrap').innerText(),'Keep the selection');assert.equal(await s.page.locator('[data-file-name="report.pdf"]').count(),1);assert.equal(await s.page.locator('[data-composer-attachment-pill]').innerText(),'3 annotations');assert.equal(await s.page.evaluate('annotationRemovals'),0);assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.iso('__calls.includes("FILE_BEGIN")'),false);
 });
 await run('native Enter still sends an annotation-only message without queue interception',async s=>{
  await s.page.evaluate('addAnnotations(1);finish()');await s.editor.focus();await s.editor.press('Enter');assert.deepEqual(await s.page.evaluate('nativeSentAnnotations'),[['1 annotation']]);assert.equal(await s.page.evaluate('sent.length'),1);assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.page.locator('[data-composer-attachment-pill]').count(),0);
 });
 await run('existing queue waits without overwriting a native annotation draft; ordinary Tab resumes after native removal',async s=>{
  await draft(s,'Existing pending');const j=await tab(s,'Existing pending');await s.page.evaluate('addAnnotations(1);finish()');await draft(s,'New draft');await s.page.waitForTimeout(250);assert.match(await s.page.locator('#cq2-panel .queue-notice').innerText(),/anotaciones nativas/);
  const r=await s.iso('CQPage('+JSON.stringify({cmd:'localSend',text:j.text,doc:j.doc,token:'annotation-blocked',expectText:'New draft',beforeUser:null,options:[]})+')');assert.equal(r.clicked,false);assert.equal(await s.editor.innerText(),'New draft');assert.equal(await s.page.evaluate('sent.length'),0);assert.equal(await s.page.evaluate('annotationRemovals'),0);
  await s.page.locator('[aria-label="Remove annotations attachment"]').click();await s.editor.focus();await s.editor.press('Tab');await s.page.waitForTimeout(750);assert.equal(await s.iso('__state.jobs.length'),2);assert.equal(await s.iso('__state.jobs[1].text'),'New draft');assert.equal((await s.editor.innerText()).trim(),'');
 });
 const notesText=(notes,request='',selections=[])=>'# Annotated context:\n\n'+notes.map((n,i)=>'## Note '+(i+1)+'\n\n'+n.text.split('\n').map(l=>'> '+l).join('\n')+(n.comment===undefined?'':'\n\nComment:\n\n'+n.comment)).join('\n\n')+'\n\n'+(selections.length?quote(selections,request):'## Request:\n\n'+request);
 await run('rich annotation preview cannot impersonate a missing counter',async s=>{
  await draft(s,'Keep the draft');
  await s.page.evaluate(()=>{
   addAnnotations([{text:'Example'}]);
   const p=document.querySelector('[data-composer-attachment-pill]');
   p.dataset.annotationAttachment='true';
   p.setAttribute('aria-labelledby','missing preview');
   p.innerHTML='<span id="preview">1 annotation</span>';
  });
  await s.editor.press('Tab');
  await s.page.locator('#cq2-notice').waitFor({state:'visible'});
  assert.equal(await s.iso('__state.jobs.length'),0);
  assert.equal(await s.page.evaluate('annotationRemovals'),0);
  assert.equal(await s.editor.innerText(),'Keep the draft');
 });
 await run('rich annotation pill uses labelled count and complete dialog content',async s=>{
  const notes=[{text:'Complete excerpt beyond the preview',comment:'Compare'}];
  await s.page.evaluate(n=>{
   addAnnotations(n);
   const p=document.querySelector('[data-composer-attachment-pill]');
   p.dataset.annotationAttachment='true';
   p.setAttribute('aria-labelledby','_r_h1_ _r_h2_');
   p.innerHTML='<span class="sr-only" id="_r_h1_">1 annotation</span><span id="_r_h2_"><span>Compare</span><span>“Complete excerpt…”</span></span>';
  },notes);
  await s.editor.focus();
  assert.equal(await s.iso('CQPage({cmd:"inspect"}).attachments.annotationCount'),1);
  const j=await tab(s,notesText(notes));
  assert.equal(j.text,notesText(notes));assert.equal(await s.page.evaluate('annotationRemovals'),1);
 });
 await run('annotation-only queue captures two complete ordered notes and removes the native card only after persistence',async s=>{
  const notes=[{text:'First excerpt\n  preserved indentation'},{text:'Second excerpt'}];await s.page.evaluate(n=>addAnnotations(n),notes);await s.editor.focus();const j=await tab(s,notesText(notes));
  assert.equal(j.files.length,0);assert.equal(j.doc,null);assert.equal(await s.page.evaluate('annotationRemovals'),1);assert.deepEqual(await s.page.evaluate('annotationClicks'),{open:2,close:1,edit:0,delete:0});assert.equal(await s.page.locator('[data-composer-attachment-pill]').count(),0);assert.equal(await s.page.locator('[role=dialog]').count(),0);assert.equal(await s.iso('__calls.includes("FILE_BEGIN")'),false);
  await draft(s,'Next native draft');await s.page.evaluate('finish()');const r=await s.iso('CQPage('+JSON.stringify({cmd:'localSend',text:j.text,doc:j.doc,token:'annotation-send',expectText:'Next native draft',beforeUser:null,options:[]})+')');assert.equal(r.clicked,true);assert.equal(r.restored,true);assert.equal(await s.editor.innerText(),'Next native draft');assert.deepEqual(await s.page.evaluate('sent'),[j.text.trim()]);assert.equal(receiptMatches({...j,attempt:{beforeUser:null}},(await s.iso('CQPage({cmd:"inspect"})')).lastUser),true);
 });
 await run('annotation with explicit comment, selection and PDF retains the exact queued text and file bytes',async s=>{
  const notes=[{text:'First note',comment:'Change this\nSecond line'},{text:'Second note'}];await selected(s,['Ordinary quote'],'My request');await s.page.evaluate(n=>addAnnotations(n,{noControls:true}),notes);const bytes=Buffer.from('%PDF-1.4 fixture\x00\xff','latin1');await s.page.locator('input[type=file]').setInputFiles({name:'report.pdf',mimeType:'application/pdf',buffer:bytes});const j=await tab(s,notesText(notes,'My request',['Ordinary quote']));assert.equal(j.files.length,1);assert.deepEqual(await s.iso('__files.get('+JSON.stringify(j.files[0].id)+').bytes'),[...bytes]);assert.equal(await s.page.locator('[data-composer-attachment-pill],[data-file-name],[aria-label^="Remove selected text"]').count(),0);assert.equal(await s.page.evaluate('annotationRemovals'),1);
 });
 await run('same annotation count with changed text during persistence keeps new annotations and held job',async s=>{
  const notes=[{text:'Original note'}];await draft(s,'Request');await s.page.evaluate(n=>addAnnotations(n),notes);await s.iso('__changeAnnotationBeforeClear=true');await s.editor.press('Tab');await s.page.locator('#cq2-notice').waitFor({state:'visible'});const j=await s.iso('__state.jobs[0]');assert.equal(j.status,'held');assert.equal(j.text,notesText(notes,'Request'));assert.equal(await s.page.evaluate('annotationRemovals'),0);assert.equal(await s.editor.innerText(),'Request');assert.equal(await s.iso('__calls.includes("RELEASE")'),false);assert.equal(await s.page.locator('[role=dialog]').count(),0);
 });
 await run('unknown annotation field refuses capture without removing the card or editing the draft',async s=>{
  await draft(s,'Keep request');await s.page.evaluate(()=>addAnnotations([{text:'Excerpt',comment:'Unknown structure'}],{unknownComment:true}));await s.editor.press('Tab');await s.page.locator('#cq2-notice').waitFor({state:'visible'});assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.page.evaluate('annotationRemovals'),0);assert.equal(await s.editor.innerText(),'Keep request');assert.equal(await s.page.locator('[role=dialog]').count(),0);assert.equal(await s.iso('__calls.includes("FILE_BEGIN")'),false);
 });
 await run('trusted user input during delayed annotation opening cancels capture without discarding changes',async s=>{
  await draft(s,'Original request');await s.page.evaluate(()=>addAnnotations([{text:'Excerpt'}],{delay:400}));await s.editor.press('Tab');await s.page.waitForFunction(()=>annotationClicks.open===1);await s.editor.focus();await s.page.keyboard.type(' changed');await s.page.locator('#cq2-notice').waitFor({state:'visible'});assert.equal(await s.iso('__state.jobs.length'),0);assert.equal(await s.page.evaluate('annotationRemovals'),0);assert.match(await s.editor.innerText(),/changed/);assert.equal(await s.iso('__calls.includes("ENQUEUE")'),false);
 });
 const out={passed:results.filter(x=>x.passed).length,total:results.length,results,errors,environment:'Isolated Chromium profile; real DOM, MAIN/ISOLATED boundary, intercepted fixture requests and mocked runtime RPC. Browser connector is read-only. No live account or personal profile.'};
 if(process.env.CQ_RESULTS)writeFileSync(process.env.CQ_RESULTS,JSON.stringify(out,null,2));console.log(JSON.stringify({passed:out.passed,total:out.total,errors}));if(out.passed!==out.total||errors.length)process.exitCode=1;
}finally{await browser.close()}
