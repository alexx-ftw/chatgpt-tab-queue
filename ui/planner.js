(()=>{
 'use strict';
 const $=id=>document.getElementById(id),{rpc,storeFile}=CQClient;
 const dialog=$('planner'),form=$('plan-form'),dest=$('destination'),body=$('plan-text');
 let latest,source=null,token=null,files=[],templates=[],pending=false,requestId;
 const error=e=>$('plan-error').textContent=e?.message||String(e||'');
 function renderFiles(){
  $('plan-files').replaceChildren(...files.map(f=>{
   const b=document.createElement('button');b.type='button';b.textContent=f.name+' ×';
   b.setAttribute('aria-label','Quitar '+f.name);b.onclick=()=>{files=files.filter(x=>x!==f);renderFiles();};return b;
  }));
 }
 function templateList(){
  templates.sort((a,b)=>Number(!!b.favorite)-Number(!!a.favorite));
  $('star-template').hidden=true;
  $('template').replaceChildren(new Option('Usar plantilla…',''),...templates.map((t,i)=>new Option((t.favorite?'★ ':'')+t.name,String(i))));
  $('delete-template').hidden=true;
 }
 $('template').onchange=()=>{
  const t=templates[$('template').value];$('delete-template').hidden=!t;
  $('star-template').hidden=!t;$('star-template').textContent=t?.favorite?'★ Desfijar':'☆ Favorita';
  if(t&&(!body.value||confirm('¿Sustituir el texto actual por la plantilla?')))body.value=t.text;
 };
 async function persist(next){
  try{await chrome.storage.local.set({queueTemplates:next});templates=next;templateList();}catch(e){error(e);}
 }
 $('save-template').onclick=()=>{
  if(!body.value.trim())return error('Escribe primero el texto de la plantilla.');
  const name=prompt('Nombre de la plantilla')?.trim();if(!name)return;
  if(templates.some(t=>t.name===name)&&!confirm('¿Reemplazar la plantilla existente?'))return;
  persist([...templates.filter(t=>t.name!==name),{name,text:body.value}]);
 };
 $('star-template').onclick=()=>persist(templates.map((t,i)=>String(i)===$('template').value?{...t,favorite:!t.favorite}:t));
 $('delete-template').onclick=()=>{if(confirm('¿Eliminar esta plantilla?'))persist(templates.filter((_,i)=>String(i)!==$('template').value));};
 $('insert-reply').onclick=()=>{body.setRangeText('{{respuesta}}',body.selectionStart,body.selectionEnd,'end');body.focus();};
 function destination(){
  $('plan-url').hidden=!!dest.value;
  $('plan-submit').textContent=!source?'Encolar':dest.value===source.conversationId?'Guardar cambios':'Mover a este chat';
 }
 dest.onchange=destination;
 function lock(value){
  pending=value;
  for(const e of form.elements)e.disabled=value;
 }
 async function finish(saved){
  if(token){
   const key={token,id:source.id};
   if(!saved)await rpc('EDIT_END',{...key,save:false});
   token=null;await rpc('EDIT_ACK',key).catch(()=>{});
  }
  dialog.close();form.reset();source=null;files=[];lock(false);
 }
 async function cancel(){if(pending)return;lock(true);try{await finish(false);}catch(e){lock(false);error(e);}}
 dialog.oncancel=e=>{e.preventDefault();cancel();};$('plan-close').onclick=cancel;
 async function open(state,job=null){
  if(dialog.open||pending)return;
  $('prompt-list').replaceChildren();$('md-preview').open=false;$('md-content').replaceChildren();
  form.reset();latest=state;error('');source=job;token=null;requestId=crypto.randomUUID();
  lock(true);dialog.showModal();
  try{
   templates=(await chrome.storage.local.get('queueTemplates')).queueTemplates||[];templateList();
   $('file-progress').textContent='';
   $('sequence').open=!!job?.after;
   for(const k of ['turn-label','stop-label','sequence-help','extra'])$(k).hidden=!!job;
   $('extra').replaceChildren();
   $('after').replaceChildren(new Option('Sin dependencia',''));
   const chats=Object.values(state.conversations).filter(c=>!c.isNew&&c.url);
   for(const c of chats){
    const name=(c.title||'Chat')+' · '+c.id.slice(-8);
    if(c.id===job?.after||c.waiting||state.jobs.some(x=>x.conversationId===c.id))$('after').add(new Option(name,c.id));
    if(!job&&c.kind!=='dot'){
     const l=document.createElement('label'),b=document.createElement('input');b.type='checkbox';b.value=c.id;l.className='setting';l.append(b,'También en '+name);$('extra').append(l);
    }
   }
   $('after').value=job?.after||'';
   dest.replaceChildren(...chats.map(c=>new Option((c.title||'Chat')+' · '+c.id.slice(-8),c.id)),new Option('Pegar enlace de ChatGPT…',''));
   if(job&& !chats.some(c=>c.id===job.conversationId))throw Error('Espera a que el chat tenga un destino confirmado.');
   if(job)dest.value=job.conversationId;else dest.value='';
   for(const option of dest.options)option.dataset.url=state.conversations[option.value]?.url||'';
   $('plan-title').textContent=job?'Planificar pendiente':'Nuevo mensaje';$('plan-copy').hidden=!job;
   $('plan-rules').open=!!job?.link;destination();
   $('models').replaceChildren(...[...new Set(state.jobs.map(j=>j.model?.engine).filter(Boolean))].map(x=>new Option(x,x)));
   const effort=$('plan-effort');
   effort.replaceChildren(new Option('Actual del chat',''),...[...new Set(['minimal','low','medium','high','xhigh','max',job?.model?.effort].filter(Boolean))].map(x=>new Option(x,x)));
   if(job){
    const t=crypto.randomUUID(),r=await rpc('EDIT_BEGIN',{id:job.id,token:t});token=t;
    files=[...r.job.files];body.value=r.job.text;
    $('plan-model').value=job.model?.engine||'';effort.value=job.model?.effort||'';
    $('plan-condition').value=job.link?.condition||'';$('plan-match').value=job.link?.negative?'no':'yes';
    if(job.notBefore){const d=new Date(job.notBefore);$('plan-date').value=new Date(+d-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}
   }else files=[];
   renderFiles();lock(false);body.focus();
  }catch(e){lock(false);await finish(false);throw e;}
 }
 async function submit(copy){
  if(pending||!form.reportValidity())return;
  const url=dest.value?dest.selectedOptions[0].dataset.url:$('plan-url').value.trim();
  if(!url)return error('Selecciona el chat o pega su enlace.');
  if(source&&dest.value!==source.conversationId&&!confirm('¿Enviar el contenido y sus adjuntos al destino seleccionado?'))return;
  const extra=Array.from($('extra').querySelectorAll('input:checked'),b=>b.value);
  const count=source?1:Number($('turns').value);
  if((count>1||extra.length)&&!confirm('¿Programar hasta '+count+' turno(s) en '+(1+extra.length)+' destino(s), incluidos los archivos del primer mensaje?'))return;
  let text=body.value;
  const values=new Map();
  for(const [token,name] of text.matchAll(/\{\{campo:([^{}]+)\}\}/g)){
   if(values.has(token))continue;
   const value=prompt(name);if(!value?.trim())return;
   values.set(token,value);
  }
  if(text.includes('{{proyecto}}')){
   const project=latest.conversations[dest.value]?.project;
   if(!project||extra.length)return error('Selecciona un único chat con proyecto.');
   values.set('{{proyecto}}',project);
  }
  text=text.replace(/\{\{(?:campo:[^{}]+|proyecto)\}\}/g,k=>values.get(k));
  if(!source){
   const current=latest;
   if(current?.settings.duplicates&&current.jobs.some(j=>(extra.includes(j.conversationId)||current.conversations[j.conversationId]?.url===url)&&j.text===text&&j.files.length===$('plan-upload').files.length)&&!confirm('Este mensaje ya está pendiente. ¿Repetirlo?'))return;
  }
  if(text.includes('{{seleccion}}')){
   const selected=prompt('Texto seleccionado para insertar',body.value.substring(body.selectionStart,body.selectionEnd));
   if(!selected)return;text=text.replaceAll('{{seleccion}}',()=>selected);
  }
  const date=new Date();
  text=text.replaceAll('{{fecha}}',date.toLocaleDateString('es-ES')).replaceAll('{{hora}}',date.toLocaleTimeString('es-ES'));
  const uploads=[];lock(true);error('');
  try{
   for(const file of $('plan-upload').files)uploads.push((await storeFile(file,(n,total)=>$('file-progress').textContent=file.name+' · '+Math.round(n/total*100)+' % guardado')).id);
   await rpc('PLAN_JOB',{id:source?.id,token,requestId,url,destination:dest.value,mode:copy?'copy':source?'update':'create',
    extra,count,stop:$('stop-phrase').value,after:$('after').value,text,keep:files.map(f=>f.id),uploads,engine:$('plan-model').value,effort:$('plan-effort').value,
    condition:$('plan-condition').value,negative:$('plan-match').value==='no',at:$('plan-date').value?new Date($('plan-date').value).getTime():0});
   await finish(true);
  }catch(e){
   await Promise.all(uploads.map(id=>rpc('FILE_DELETE',{id}).catch(()=>{})));
   lock(false);error(e);
  }
 }
 form.onsubmit=e=>{e.preventDefault();submit(false);};$('plan-copy').onclick=()=>submit(true);
 globalThis.CQPlanner={open};
})();
