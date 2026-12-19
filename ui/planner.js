(()=>{
 'use strict';
 const $=id=>document.getElementById(id),{rpc,storeFile}=CQClient;
 const dialog=$('planner'),form=$('plan-form'),dest=$('destination'),body=$('plan-text');
 let source=null,token=null,files=[],templates=[],pending=false,requestId;
 const error=e=>$('plan-error').textContent=e?.message||String(e||'');
 function renderFiles(){
  $('plan-files').replaceChildren(...files.map(f=>{
   const b=document.createElement('button');b.type='button';b.textContent=f.name+' ×';
   b.setAttribute('aria-label','Quitar '+f.name);b.onclick=()=>{files=files.filter(x=>x!==f);renderFiles();};return b;
  }));
 }
 function templateList(){
  $('template').replaceChildren(new Option('Usar plantilla…',''),...templates.map((t,i)=>new Option(t.name,String(i))));
  $('delete-template').hidden=true;
 }
 $('template').onchange=()=>{
  const t=templates[$('template').value];$('delete-template').hidden=!t;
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
  form.reset();error('');source=job;token=null;requestId=crypto.randomUUID();
  lock(true);dialog.showModal();
  try{
   templates=(await chrome.storage.local.get('queueTemplates')).queueTemplates||[];templateList();
   const chats=Object.values(state.conversations).filter(c=>!c.isNew&&c.url);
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
  const uploads=[];lock(true);error('');
  try{
   for(const file of $('plan-upload').files)uploads.push((await storeFile(file)).id);
   await rpc('PLAN_JOB',{id:source?.id,token,requestId,url,destination:dest.value,mode:copy?'copy':source?'update':'create',
    text:body.value,keep:files.map(f=>f.id),uploads,engine:$('plan-model').value,effort:$('plan-effort').value,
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
