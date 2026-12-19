/** Real Chromium; fixture pages and mocked extension RPC only. No user profile or ChatGPT requests. */
import {readFileSync,existsSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.CQ_PLAYWRIGHT||'playwright');
const root=new URL('../',import.meta.url),A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const state=()=>({revision:1,paused:false,reason:'',aliases:{},isHelper:false,helpers:{},draftBackups:{},settings:{preserveModel:true},conversations:{[A]:{id:A,title:'Comparar opciones',paused:false,waiting:{receiptId:'r'}},[B]:{id:B,title:'Revisión del proyecto',paused:true}},jobs:[{id:'j1',conversationId:A,text:'Compara las dos propuestas y señala sus diferencias principales.',files:[{id:'f1',name:'propuesta.pdf',type:'application/pdf',size:245760}],status:'queued'},{id:'j2',conversationId:A,text:'Después, prepara un resumen con la opción recomendada.',files:[],status:'queued'},{id:'j3',conversationId:B,text:'Revisa la última versión del documento.',files:[],status:'error',reason:'No se ha podido preparar el mensaje. El borrador sigue guardado.'}]});
const fixture=`<!doctype html><html><head><meta charset="utf-8"><title>ChatGPT · Queue UI fixture</title><style>:root{color-scheme:light dark;--text-primary:#242424;--text-secondary:#686868;--main-surface-primary:#fff;--main-surface-secondary:#f3f3f3;--border-light:#e5e5e5;--font-sans:system-ui}body{margin:0;background:var(--main-surface-primary);color:var(--text-primary);font:14px/1.5 system-ui}main{max-width:760px;padding:30px 20px;margin:auto}h1{font-size:23px;font-weight:600}#transcript{min-height:180px;color:var(--text-secondary)}#bottom{display:flex;flex-direction:column}form{border-radius:26px;background:var(--main-surface-secondary);padding:16px 20px}[contenteditable]{min-height:26px;outline:none;font-size:15px}form p{margin:0}footer{display:flex;gap:10px;align-items:center;margin-top:12px}footer button{border:0;background:none;color:inherit;font:14px system-ui;padding:4px}footer button:last-child{margin-left:auto}[hidden]{display:none!important}@media(prefers-color-scheme:dark){:root{--text-primary:#eee;--text-secondary:#aaa;--main-surface-primary:#212121;--main-surface-secondary:#303030;--border-light:#ffffff26}}</style></head><body><main><h1>ChatGPT</h1><div id="transcript">ChatGPT está preparando su respuesta…</div><div id="bottom"><form data-chatgpt-composer id="native"><div data-composer-attachments hidden></div><div data-composer-markdown contenteditable="true" role="textbox" aria-label="Ask ChatGPT"><p>Mi siguiente borrador, sin enviar</p></div><footer><button type="button" aria-label="Add files and more">+</button><button type="button" data-selected-reasoning-effort="medium" aria-label="Select ChatGPT model">Pro</button><button type="button" aria-label="Stop">■</button></footer></form></div></main></body></html>`;
const errors=[],results=[],browser=await chromium.launch({headless:true});
async function setup(mode='manager',options={}){
 const ctx=await browser.newContext({viewport:{width:1100,height:900},colorScheme:'dark',permissions:['clipboard-read','clipboard-write'],...options});
 await ctx.route('**/*',r=>{const p=new URL(r.request().url()).pathname;if(p.startsWith('/fixture/')){const path=new URL(p.slice(9),root);if(existsSync(path)){const ext=p.split('.').pop();return r.fulfill({body:readFileSync(path),contentType:({js:'text/javascript',css:'text/css',html:'text/html',png:'image/png'})[ext]||'text/plain'});}}return r.fulfill({contentType:'text/html',body:fixture});});
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>d.accept());page.setDefaultTimeout(8000);page.setDefaultNavigationTimeout(15000);
 await page.addInitScript(({seed})=>{
  window.__state=seed;window.__calls=[];window.__listeners=[];window.__changed=()=>{__state.revision++;for(const f of __listeners)f({channel:'cq2',type:'STATE_CHANGED'},{id:'fixture'},()=>{});};
  window.chrome={runtime:{id:'fixture',getManifest:()=>({version:'0.6.3'}),getURL:p=>'https://chatgpt.com/fixture/'+p,onMessage:{addListener:f=>__listeners.push(f),removeListener:f=>__listeners=__listeners.filter(x=>x!==f)},sendMessage:async m=>{__calls.push(m);let value=true;switch(m.type){
   case 'GET_STATE':if(window.__holdNext){__holdNext=false;return new Promise(r=>window.__release=()=>r({ok:true,value:structuredClone(__state)}));}value=structuredClone(__state);break;
   case 'GET_JOB':{const j=__state.jobs.find(j=>j.id===m.id);if(!j)return {ok:false,error:'El mensaje ya no está pendiente.'};value=structuredClone(j);break;}
   case 'PAUSE':case 'RESUME':if(m.conversationId)__state.conversations[m.conversationId].paused=m.type==='PAUSE';else __state.paused=m.type==='PAUSE';__changed();break;
   case 'EDIT_BEGIN':{const j=__state.jobs.find(j=>j.id===m.id),c=__state.conversations[j.conversationId];window.__edits??=new Map();__edits.set(m.token,{id:j.id,resume:!c.paused});c.paused=true;c.editing=(c.editing||0)+1;value={token:m.token,job:structuredClone(j)};__changed();break;}
   case 'EDIT_END':{const e=window.__edits?.get(m.token),j=__state.jobs.find(j=>j.id===m.id);if(e){const c=__state.conversations[j?.conversationId||'11111111-1111-4111-8111-111111111111'];if(m.save){if(!j||!m.text.trim())return {ok:false,error:'Texto inválido.'};j.text=m.text;}c.editing--;if(e.resume&&!c.editing)c.paused=false;__edits.delete(m.token);value={paused:c.paused,editing:!!c.editing};__changed();}break;}
   case 'EDIT':{const j=__state.jobs.find(j=>j.id===m.id);if(!j||!['queued','held','error'].includes(j.status))return {ok:false,error:'El mensaje ya no se puede editar.'};if(!m.text.trim()&&!j.files.length)return {ok:false,error:'Texto inválido.'};j.text=m.text;__changed();break;}
   case 'MOVE_JOB':{const i=__state.jobs.findIndex(j=>j.id===m.id),k=m.priority?0:__state.jobs.findIndex(j=>j.id===m.to);__state.jobs.splice(k,0,...__state.jobs.splice(i,1));__changed();break;}
   case 'DISCARD_JOB':window.__removed=__state.jobs.find(j=>j.id===m.id);value={id:m.id,expires:Date.now()+15000};__state.jobs=__state.jobs.filter(j=>j.id!==m.id);__changed();break;
   case 'UNDO_JOB':__state.jobs.unshift(__removed);__changed();break;
   case 'IMAGE_PREVIEW':value='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';break;
   case 'REMOVE':__state.jobs=__state.jobs.filter(j=>j.id!==m.id);__changed();break;
   case 'CLEAR_ALL':__state.jobs=[];__changed();break;
   case 'CLEAR_CHAT':__state.jobs=__state.jobs.filter(j=>j.conversationId!==m.conversationId);__changed();break;
   case 'RETRY':__state.jobs.find(j=>j.id===m.id).status='queued';__changed();break;
   case 'UPDATE_INFO':value={version:'0.6.3',pending:null};break;
   case 'CHECK_UPDATE':value={status:'throttled'};break;
   case 'DIAGNOSTICS':value={version:'0.6.3',conversations:[]};break;
   case 'SETTINGS':Object.assign(__state.settings,m);__changed();break;
  }return {ok:true,value};}}};
 },{seed:state()});
 try{await page.goto(mode==='manager'?'https://chatgpt.com/fixture/ui/manager.html':'https://chatgpt.com/c/'+A);}catch(e){await ctx.close();throw e;}
 if(mode==='panel'){for(const file of ['core/adapter.js','core/client.js','core/file-matching.js','ui/view.js','content.js'])if(existsSync(new URL(file,root)))await page.addScriptTag({content:readFileSync(new URL(file,root),'utf8')});}
 await page.waitForTimeout(300);return {page,ctx,close:()=>ctx.close(),row:id=>page.locator('[data-job-id="'+id+'"]')};
}
async function run(name,fn,mode='manager'){let s;try{s=await setup(mode);await fn(s);results.push({name,passed:true});}catch(e){results.push({name,passed:false,error:e.message});}finally{await s?.close();}console.log(JSON.stringify(results.at(-1)));}
const sleep=page=>page.waitForTimeout(260);
try{
 await run('manager: move, send priority and undo',async({page,row})=>{
  await row('j1').locator('.cq-number').dragTo(row('j2'));await sleep(page);
  assert.equal(await page.evaluate('__state.jobs[0].id'),'j2');
  await row('j1').getByRole('button',{name:'Enviar ahora'}).click();await sleep(page);
  assert.equal(await page.evaluate('__state.jobs[0].id'),'j1');
  await row('j1').getByRole('button',{name:'Retirar pendiente'}).click();
  await page.getByRole('button',{name:'Deshacer'}).click();await sleep(page);
  assert.equal(await page.evaluate('__state.jobs.length'),3);
 });
 await run('manager: history, configurable shortcut and image preview',async({page,row})=>{
  await page.evaluate(()=>{__state.history=[{conversationId:__state.jobs[0].conversationId,sentAt:Date.now()}];__state.jobs[0].files[0].type='image/png';__state.jobs[0].model={engine:'Test',effort:'high'};__state.jobs[0].createdAt=Date.now()-120000;__changed()});await sleep(page);
  assert.match(await row('j1').locator('.cq-meta').innerText(),/Test · high · 2 min/);
  await row('j1').getByRole('button',{name:/Vista previa/}).click();
  await row('j1').locator('.cq-preview').waitFor();
  await page.locator('#activity-toggle').click();assert.match(await page.locator('#activity-list').innerText(),/Enviado/);
  await page.locator('#tools-toggle').click();await page.locator('#shortcut').selectOption('Alt+Enter');await sleep(page);
  assert.equal(await page.evaluate('__state.settings.shortcut'),'Alt+Enter');
 });
 await run('panel: collapse persists through refresh without pausing or clearing',async({page})=>{
  const panel=page.locator('#cq2-panel');
  await panel.getByRole('button',{name:'Plegar cola'}).click();
  await page.evaluate('__changed()');await sleep(page);
  assert.equal(await panel.locator('.job:visible').count(),0);
  assert.equal(await page.evaluate('__state.paused||Object.values(__state.conversations)[0].paused'),false);
  await panel.getByRole('button',{name:'Desplegar cola'}).click();
  assert.equal(await panel.locator('.job:visible').count(),2);
 },'panel');
 await run('manager: review action visible beside error and blocked resume explained',async({page})=>{
  const group=page.locator('.conversation').last();
  assert.equal(await group.locator('.cq-review button:visible').innerText(),'Reintentar');
  assert.equal(await group.getByRole('button',{name:'Reanudar esta cola'}).isDisabled(),true);
  assert.match(await group.locator('.conversation-note').innerText(),/mensajes marcados/);
 });
 for(const mode of ['manager','panel'])await run(mode+': long previews keep expansion on refresh',async({page})=>{
  await page.evaluate('__state.jobs[0].text="Texto largo ".repeat(100);__changed()');await sleep(page);
  const row=page.locator('.job').first();
  await row.getByRole('button',{name:'Ver más'}).click();
  await page.evaluate('__changed()');await sleep(page);
  assert.equal(await row.locator('.cq-text').getAttribute('data-folded'),'false');
  await row.getByRole('button',{name:'Ver menos'}).click();
  assert.equal(await row.locator('.cq-text').getAttribute('data-folded'),'true');
 },mode);
 await run('manager: search text and accented conversation title',async({page})=>{const q=page.getByRole('searchbox');await q.fill('revision');await sleep(page);assert.equal(await page.locator('.conversation:visible .job').count(),1);await q.fill('recomendada');await sleep(page);assert.equal(await page.locator('.conversation:visible .job').count(),1);await q.press('Escape');assert.equal(await q.inputValue(),'');});
 await run('manager: button filters do not change the actual queue',async({page})=>{await page.getByRole('button',{name:/^En pausa/}).click();assert.equal(await page.locator('.conversation:visible .job:visible').count(),1);await page.getByRole('button',{name:/^Revisar/}).click();assert.equal(await page.locator('.conversation:visible .job:visible').count(),1);assert.equal(await page.evaluate('__state.jobs.length'),3);});
 await run('manager: no matches is not an empty queue',async({page})=>{await page.getByRole('searchbox').fill('zzzznotfound');assert.match(await page.locator('#queues').innerText(),/Sin coincidencias/);assert.equal(await page.evaluate('__state.jobs.length'),3);});
 for(const mode of ['manager','panel']){
  await run(mode+': unchanged rows preserve focus and selection',async({page})=>{const row=page.locator('.job').first(),b=row.getByRole('button',{name:/Editar/});await b.focus();await row.evaluate(e=>window.__rowBefore=e);await page.evaluate('__state.revision++;__changed()');await sleep(page);assert.ok(await page.evaluate('__rowBefore.isConnected'));assert.ok(await b.evaluate(e=>e.getRootNode().activeElement===e));const t=row.locator('.text').first();await t.evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);const s=window.getSelection();s.removeAllRanges();s.addRange(r);window.__selected=s.toString();});await page.evaluate('__changed()');await sleep(page);assert.ok(await page.evaluate('__selected.length>0&&getSelection().toString()===__selected'));},mode);
  await run(mode+': Ctrl+Enter saves inline, Escape cancels, no native send',async({page})=>{const row=page.locator('.job').first();await row.getByRole('button',{name:/Editar/}).click();const t=row.locator('textarea');await t.fill('Cambio guardado desde el teclado');await t.press('Control+Enter');await sleep(page);assert.equal(await page.evaluate('__state.jobs[0].text'),'Cambio guardado desde el teclado');assert.equal(await page.evaluate('__calls.filter(m=>m.type==="EDIT_END"&&m.save).length'),1);await row.getByRole('button',{name:/Editar/}).click();await row.locator('textarea').fill('Esto no se guarda');await row.locator('textarea').press('Escape');await sleep(page);assert.equal(await page.evaluate('__state.jobs[0].text'),'Cambio guardado desde el teclado');assert.equal(await row.locator('textarea:visible').count(),0);assert.equal(await page.evaluate('__calls.filter(m=>["RELEASE","ENQUEUE","CLEAR_COMPOSER"].includes(m.type)).length'),0);},mode);
  await run(mode+': other jobs refresh while editing without erasing input',async({page})=>{const row=page.locator('.job').first();await row.getByRole('button',{name:/Editar/}).click();await row.locator('textarea').fill('Edición aún sin guardar');await page.evaluate('__state.jobs[1].text="Cambio en otra fila";__changed()');await sleep(page);assert.equal(await row.locator('textarea').inputValue(),'Edición aún sin guardar');assert.match(await page.locator('.job').nth(1).innerText(),/Cambio en otra fila/);},mode);
  await run(mode+': file chips include icon and safe filename; no HTML execution',async({page})=>{await page.evaluate('__state.jobs[0].text="<img src=x onerror=alert(1)>";__state.jobs[0].files[0].name="<script>no</script>.pdf";__changed()');await sleep(page);const row=page.locator('.job').first();assert.equal(await row.locator('.text img').count(),0);assert.ok(await row.locator('.file svg').count()>0);assert.match(await row.innerText(),/<script>no<\/script>.pdf/);},mode);
  await run(mode+': copy gets complete text',async({page})=>{await page.locator('.job').first().getByRole('button',{name:/Copiar texto/}).click();assert.ok(await page.evaluate('__calls.some(m=>m.type==="GET_JOB"&&m.id==="j1")'));},mode);
 }
 await run('panel: header separates response waiting from pending count',async({page})=>{assert.match(await page.locator('#cq2-panel .status').innerText(),/2 en cola.*Esperando respuesta/);assert.equal(await page.locator('#cq2-panel .job').count(),2);assert.equal(await page.locator('#native [contenteditable]').innerText(),'Mi siguiente borrador, sin enviar');},'panel');
 await run('manager: filters retain active edit and show it even if it stops matching',async({page})=>{const row=page.locator('.job').first();await row.getByRole('button',{name:/Editar/}).click();await row.locator('textarea').fill('Borrador de edición');await page.getByRole('searchbox').fill('zzzz');assert.ok(await row.locator('textarea').isVisible());assert.equal(await row.locator('textarea').inputValue(),'Borrador de edición');});
 await run('manager: secondary tools are tucked away, native update feedback accurate',async({page})=>{assert.equal(await page.locator('#check-update').isVisible(),false);await page.getByRole('button',{name:'Ajustes y herramientas',exact:true}).click();await page.locator('#check-update').click();assert.match(await page.locator('#update-status').innerText(),/recientemente|limitado|espera/i);assert.doesNotMatch(await page.locator('#update-status').innerText(),/No hay una versión nueva/);});
 await run('manager: removed active edit is kept for copying, cannot be sent',async({page})=>{const row=page.locator('.job').first();await row.getByRole('button',{name:/Editar/}).click();await row.locator('textarea').fill('Trabajo sin guardar');await page.evaluate('__state.jobs=__state.jobs.filter(j=>j.id!=="j1");__changed()');await sleep(page);assert.equal(await row.locator('textarea').inputValue(),'Trabajo sin guardar');assert.equal(await row.getByRole('button',{name:'Guardar',exact:true}).isDisabled(),true);});
 await run('manager: missed state event while loading is reconciled',async({page})=>{await page.evaluate('__holdNext=true;__changed()');await page.waitForFunction('typeof __release==="function"');await page.evaluate('__state.jobs[1].text="Actualizado durante lectura";__changed();__release()');await sleep(page);assert.match(await page.locator('#queues').innerText(),/Actualizado durante lectura/);});
 await run('panel: clearing queue leaves native editor and controls intact',async({page})=>{await page.locator('#cq2-panel').getByRole('button',{name:'Vaciar toda la cola',exact:true}).click();await sleep(page);assert.equal(await page.locator('#cq2-panel').count(),0);assert.equal(await page.locator('#native [contenteditable]').innerText(),'Mi siguiente borrador, sin enviar');assert.ok(await page.getByRole('button',{name:'Stop',exact:true}).isVisible());},'panel');
 for(const mode of ['manager','panel'])for(const scheme of ['light','dark'])await run(mode+': '+scheme+' desktop + touch/390/320px responsive',async({page})=>{
  await page.emulateMedia({colorScheme:scheme,reducedMotion:'reduce'});await page.evaluate('__state.jobs[0].files[0].name="documento-de-nombre-muy-largo-que-no-debe-cortar-la-interfaz.pdf";__changed()');await sleep(page);
  const out=process.env.CQ_EVIDENCE;if(out){mkdirSync(out,{recursive:true});await page.screenshot({path:out+'/'+mode+'-'+scheme+'.png',fullPage:true});}
  for(const width of [390,320]){await page.setViewportSize({width,height:844});await sleep(page);assert.ok(await page.evaluate('document.documentElement.scrollWidth<=innerWidth'),'Horizontal overflow at '+width);if(out&&width===390)await page.screenshot({path:out+'/'+mode+'-'+scheme+'-mobile.png',fullPage:true});}
  const actions=page.locator('.job').first().getByRole('button',{name:/Editar/});await actions.focus();assert.ok(await actions.isVisible());
 },mode);
 const report={passed:results.filter(r=>r.passed).length,total:results.length,results,errors,environment:'Isolated Chromium with intercepted fixture pages and mocked extension RPC. Browser plugin not available. No personal profile or live ChatGPT.'};
 if(process.env.CQ_RESULTS)writeFileSync(process.env.CQ_RESULTS,JSON.stringify(report,null,2));console.log(JSON.stringify({passed:report.passed,total:report.total,errors}));if(report.passed!==report.total||errors.length)process.exitCode=1;
}finally{await browser.close();}
