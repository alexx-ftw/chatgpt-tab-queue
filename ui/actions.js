(()=>{
 let lastSelected;
 const $=id=>document.getElementById(id),{rpc}=CQClient;
 const selected=new Set();
 const box=document.createElement('div');box.className='batch';$('queues').before(box);
 const make=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
 let state,refresh,report,drag,applying=false;
 async function apply(action,ids,destination){
  if(applying)return;applying=true;
  try{
   if(['merge','hybrid'].includes(action)){
    const params={ids,hybrid:action==='hybrid'};
    const preview=await rpc('MERGE',params),dialog=$('merge-preview');
    $('merge-count').textContent=ids.length+' mensajes → '+preview.length+' envíos';
    $('merge-output').replaceChildren(...preview.map((part,i)=>make('pre',(i+1)+' · '+part.text)));
    $('merge-back').onclick=()=>dialog.close();
    $('merge-apply').onclick=async()=>{
     try{await rpc('MERGE',{...params,preview});selected.clear();dialog.close();await refresh();}
     catch(e){dialog.close();report(e);}
    };
    dialog.showModal();return;
   }
   const prefix=action==='prefix'?prompt('Texto que se añadirá al inicio de cada mensaje'):null;
   if(action==='prefix'&&!prefix)return;
   if(['copy','move'].includes(action)){
    const c=state.conversations[destination];if(!c)throw Error('Selecciona el destino.');
    if(!confirm((action==='copy'?'¿Copiar ':'¿Mover ')+ids.length+' mensaje(s) y sus archivos a '+c.title+' · '+destination.slice(-8)+'?'))return;
   }
   if(action==='remove'&&!confirm('¿Retirar '+ids.length+' mensajes de la cola?'))return;
   await rpc('BATCH',{action,ids,prefix,destination,requestId:crypto.randomUUID()});selected.clear();await refresh();
  }catch(e){report(e);}finally{applying=false;}
 }
 const summary=make('span',''),dest=make('select','');dest.setAttribute('aria-label','Chat de destino');
 box.append(summary,dest);
 for(const [key,label] of Object.entries({merge:'Fusionar',hybrid:'Híbrido',move:'Mover',copy:'Copiar',prefix:'Añadir prefijo',remove:'Retirar',cancel:'Cancelar'})){
  const b=make('button',label);b.onclick=()=>{if(key==='cancel'){selected.clear();sync();}else apply(key,[...selected],dest.value);};box.append(b);
 }
 function sync(){
  for(const id of selected)if(!state.jobs.some(j=>j.id===id&&j.status==='queued'))selected.delete(id);
  box.hidden=!selected.size;summary.textContent=selected.size+' seleccionados';
  for(const el of $('queues').querySelectorAll('[data-job-id]')){
   const id=el.dataset.jobId,job=state.jobs.find(j=>j.id===id);
   let check=el.querySelector('.batch-check');
   if(!check){
    check=make('input','');check.type='checkbox';check.className='batch-check';check.setAttribute('aria-label','Seleccionar pendiente');
    check.onclick=e=>{
     const list=[...$('queues').querySelectorAll('.batch-check:not([hidden])')].filter(n=>n.getClientRects().length);
     const a=list.indexOf(lastSelected),b=list.indexOf(check);
     if(e.shiftKey&&a>=0&&b>=0)for(const item of list.slice(Math.min(a,b),Math.max(a,b)+1)){
      const key=item.closest('[data-job-id]').dataset.jobId;
      if(check.checked)selected.add(key);else selected.delete(key);
     }
     lastSelected=check;
    };
    check.onchange=()=>{if(check.checked)selected.add(id);else selected.delete(id);sync();};
    el.querySelector('.cq-body').prepend(check);
   }
   check.hidden=job?.status!=='queued';check.checked=selected.has(id);
   const handle=el.querySelector('.cq-number');
   if(job?.status==='queued'&&!el.dataset.editing&&handle.disabled&&!$('search').value&&!el.closest('[data-tone="review"]')){
    handle.disabled=false;handle.draggable=true;handle.title='Arrastrar a otro chat';
   }
  }
 }
 $('queues').addEventListener('dragstart',e=>{drag=e.target.closest('.cq-number')?.closest('[data-job-id]')?.dataset.jobId;});
 $('queues').addEventListener('dragend',()=>{drag=null;});
 $('queues').addEventListener('dragover',e=>{if(drag&&e.target.closest('[data-conversation-id]'))e.preventDefault();});
 $('queues').addEventListener('drop',e=>{
  const id=e.target.closest('[data-conversation-id]')?.dataset.conversationId;
  if(!id||!drag)return;e.preventDefault();
  if(id!==state.jobs.find(j=>j.id===drag)?.conversationId){
   const ids=selected.has(drag)?[...selected]:[drag];
   apply('move',ids,id);
  }
  drag=null;
 });
 $('recent').onclick=async()=>{
  try{
   const out=$('archive-list');out.replaceChildren();
   const entries=await rpc('ARCHIVE');
   if(!entries.length)out.textContent='Sin mensajes recuperables.';
   for(const item of entries){
    const row=make('div',(item.sent?'Enviado':'Retirado')+' · '+item.title+' · '+item.text+' · '+item.files+' adjuntos ');
    const b=make('button','Restaurar para revisar');row.append(b);
    b.onclick=async()=>{try{await rpc('RESTORE',{id:item.id});row.remove();await refresh();}catch(e){report(e);}};
    out.append(row);
   }
  }catch(e){report(e);}
 };
 $('parallel').onchange=()=>rpc('SETTINGS',{parallel:Number($('parallel').value)}).then(()=>refresh()).catch(report);
 globalThis.CQActions=(s,load,error)=>{
  state=s;refresh=load;report=error;document.body.classList.toggle('dense',!!s.settings.compact);
  $('parallel').value=String(s.settings.parallel||0);
  const list=JSON.stringify(Object.values(s.conversations).map(c=>[c.id,c.title,c.isNew]));
  if(dest.dataset.list!==list){
  dest.dataset.list=list;
  const old=dest.value;dest.replaceChildren(new Option('Elegir chat…',''));
  for(const c of Object.values(s.conversations))if(!c.isNew&&c.kind!=='dot')dest.add(new Option(c.title+' · '+c.id.slice(-8),c.id));
  dest.value=old;
  }
  for(const group of $('queues').querySelectorAll('[data-conversation-id]')){
   const id=group.dataset.conversationId;
   let b=group.querySelector('.priority');
   if(!b){
    b=make('button','');b.className='quiet priority';b.title='Prioridad alta cuando haya un límite de conversaciones';
    b.onclick=()=>rpc('PRIORITY',{id,high:!state.conversations[id].priority}).then(refresh).catch(report);
    group.querySelector('.conversation-head').prepend(b);
   }
   CQView.text(b,s.conversations[id]?.priority?'★':'☆');b.setAttribute('aria-label','Prioridad alta');b.setAttribute('aria-pressed',String(!!s.conversations[id]?.priority));
  }
  sync();
 };
})();
