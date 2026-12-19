/* Queue manager UI. Uses queue RPC commands only; never sends or navigates a chat automatically. */
(() => {
  'use strict';
  const {rpc}=CQClient,V=CQView,$=id=>document.getElementById(id);
  let state=null,loading=false,again=false,mode='all',updateMessage='';
  const views=new Map(),backupViews=new Map();
  document.head.append(V.style());$('search-icon').append(V.icon('search'));
  const notice=(value,error=false)=>{V.text($('notice'),value);$('notice-wrap').hidden=!value;$('notice-wrap').dataset.error=String(error);};
  const report=error=>notice(error.message||String(error),true);
  async function load(){
    if(loading){again=true;return;}loading=true;
    try {state=await rpc('GET_STATE');render();}catch(e){report(e);}
    finally {loading=false;if(again){again=false;queueMicrotask(load);}}
  }
  const editing=()=>!!document.querySelector('dialog[open]')||[...views.values()].some(v=>v.list.editing);
  const activity=()=>rpc('UI_ACTIVITY',{editing:editing()}).catch(()=>{});
  const action=(label,fn,icon)=>V.button(label,fn,icon,report);
  async function refresh(){await load();activity();}
  function makeGroup(c){
    const node=V.el('section',undefined,'conversation');node.dataset.conversationId=c.id;
    const head=V.el('div',undefined,'conversation-head'),titleBox=V.el('div',undefined,'conversation-title'),title=V.el('h3'),sub=V.el('div','','subtitle'),controls=V.el('div',undefined,'controls conversation-controls');
    titleBox.append(title,sub);head.append(titleBox,controls);
    const note=V.el('p','','conversation-note'),jobs=V.el('div',undefined,'group-jobs');node.append(head,note,jobs);
    const view={node,head,title,sub,note,jobs,c,list:null};
    const open=action('Abrir chat',()=>rpc('OPEN_CHAT',{conversationId:c.id}),'open');
    const pause=action('Pausar esta cola',async()=>{await rpc(V.pauseAction(view.c).type,{conversationId:c.id});await refresh();},'pause');view.pause=pause;
    const clear=action('Vaciar este chat',async()=>{
      const count=state.jobs.filter(j=>j.conversationId===c.id).length;if(!count)return;
      if(confirm(`¿Vaciar los ${count} pendientes de esta conversación y sus archivos locales? La respuesta en curso y el historial no se eliminan.`)){await rpc('CLEAR_CHAT',{conversationId:c.id});view.list.discardEdits();await refresh();}
    },'trash');view.clear=clear;controls.append(open,pause,clear);
    view.list=V.createJobList(jobs,{plan:job=>CQPlanner.open(state,job),rpc,notify:notice,refresh,onEditing:activity});
    return view;
  }
  const empty=V.el('section',undefined,'empty'),emptyHeading=V.el('h2'),emptyText=V.el('p'),reset=action('Limpiar filtros',()=>{$('search').value='';mode='all';render();});
  empty.append(V.icon('queue'),emptyHeading,emptyText,reset);
  let pins=new Set(),batch=new Set();
  chrome.storage?.local?.get('pinnedChats').then(r=>{pins=new Set(r.pinnedChats||[]);if(state)render();});
  const closedChats=async()=>{
   if(!chrome.tabs?.query)return [];
   const open=new Set((await chrome.tabs.query({url:['https://chatgpt.com/*']})).map(t=>t.url?.split(/[?#]/)[0]));
   return Object.values(state.conversations).filter(c=>!c.isNew&&c.kind!=='dot'&&
    /^https:\/\/chatgpt\.com\/(?:[^?#]*\/)?c\/[a-f0-9-]{20,64}$/i.test(c.url)&&
    (c.waiting||state.jobs.some(j=>j.conversationId===c.id))&&!open.has(c.url));
  };
  $('recover-tabs').onclick=async()=>{
   try{
    const chats=(await closedChats()).slice(0,8);
    if(!chats.length||!confirm('¿Abrir en segundo plano estas conversaciones con trabajo pendiente? La cola conserva su estado.\n\n'+chats.map(c=>c.title).join('\n')))return;
    for(const c of chats)await chrome.tabs.create({url:c.url,active:false});
    await load();
   }catch(e){report(e);}
  };
  let tabTimer;
  function render(){
    if(!state)return;
    $('new-plan').disabled=false;
    clearTimeout(tabTimer);tabTimer=setTimeout(()=>closedChats().then(chats=>{
     $('recover-tabs').hidden=!chats.length;
     V.text($('recover-tabs'),'Recuperar pestañas ('+chats.length+')');
    }).catch(()=>{}),250);
    for(const k of ['globalSearch','loopGuard','focusMode','decisionsOnly','questions','contradictions','minimal','notifications','unattended','monitor','recovery','archive','compact','floating','badges','duplicates'])$(k).checked=!!state.settings[k];
    const count=state.jobs.length,totalGroups=new Set(state.jobs.map(j=>j.conversationId)).size;
    const remaining=new Set(state.jobs.map(j=>j.id));
    for(const c of Object.values(state.conversations))if(c.waiting)remaining.add(c.lastDelivery?.jobId||c.waiting.receiptId);
    if(![...remaining].some(id=>batch.has(id)))batch.clear();
    for(const id of remaining)batch.add(id);
    $('overall').hidden=batch.size<2;$('overall').max=batch.size||1;$('overall').value=batch.size-remaining.size;
    const shortcut=state.settings.shortcut||'Tab';
    if(![...$('shortcut').options].some(o=>o.value===shortcut))$('shortcut').add(new Option(shortcut,shortcut));
    if(document.activeElement!==$('shortcut'))$('shortcut').value=shortcut;
    for(const k of document.querySelectorAll('.current-key'))V.text(k,shortcut);
    if(!$('activity').hidden)renderActivity();
    V.text($('summary'),`${count} mensaje${count===1?'':'s'} pendiente${count===1?'':'s'} · ${totalGroups} conversación${totalGroups===1?'':'es'}${state.paused?' · En pausa':''}`);
    V.text($('pause'),state.paused?'Reanudar todo':'Pausar todo');$('pause').disabled=!count&&!state.paused&&!Object.values(state.conversations).some(c=>c.waiting?.chain);$('clear').disabled=!count;$('preserve').checked=state.settings.preserveModel;
    V.text($('count-all'),count);V.text($('count-paused'),state.jobs.filter(j=>state.paused||state.conversations[j.conversationId]?.paused).length);V.text($('count-review'),state.jobs.filter(j=>(['held','error','uncertain'].includes(j.status)||j.expiresAt<=Date.now()||j.conflict||state.conversations[j.conversationId]?.question)).length);
    for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b.dataset.filter===mode));
    $('search-clear').hidden=!$('search').value;
    const keep=new Set([...views.values()].flatMap(v=>[...v.list.editingIds]));
    const groups=V.groups(state,$('search').value,mode,keep).sort((a,b)=>Number(pins.has(b.conversation.id))-Number(pins.has(a.conversation.id))),visible=new Set(groups.map(g=>g.conversation.id));
    // A pending edit removed from another view is retained for copying, never sent.
    for(const [cid,v] of views)if(v.list.editing&&!visible.has(cid)){groups.push({conversation:state.conversations[cid]||v.c,all:[],jobs:[]});visible.add(cid);}
    const nodes=[];
    for(const g of groups){
      const c=g.conversation;let v=views.get(c.id);if(!v){v=makeGroup(c);views.set(c.id,v);}v.c=c;
      v.node.dataset.tone=g.all.some(j=>V.phase(j).attention)?'review':state.paused||c.paused?'paused':'active';
      V.text(v.title,(c.project?c.project+' · ':'')+(c.title||'Conversación'));
      if(!v.pin){
       v.pin=V.el('button');v.pin.className='quiet pin';v.title.parentElement.append(v.pin);
       v.pin.onclick=async()=>{if(pins.has(c.id))pins.delete(c.id);else pins.add(c.id);await chrome.storage.local.set({pinnedChats:[...pins]});render();};
      }
      v.pin.setAttribute('aria-label','Fijar conversación');v.pin.setAttribute('aria-pressed',String(pins.has(c.id)));V.text(v.pin,pins.has(c.id)?'★':'☆');
      const filtered=g.jobs.length!==g.all.length;
      if(!v.progress){v.progress=document.createElement('progress');v.progress.setAttribute('aria-label','Progreso de la cola');v.title.parentElement.append(v.progress);}
      const remaining=g.all.length+Number(!!c.waiting);
      const members=new Set(g.all.map(j=>j.id));if(c.waiting)members.add(c.lastDelivery?.jobId||c.waiting.receiptId);
      if(!v.members||![...members].some(id=>v.members.has(id)))v.progress.max=remaining;
      else v.progress.max=Math.max(v.progress.max,remaining);
      v.members=members;v.progress.value=v.progress.max-remaining;
      v.progress.hidden=v.progress.max<2;
      V.text(v.sub,`${filtered?`${g.jobs.length} de ${g.all.length}`:g.all.length} pendiente${g.all.length===1?'':'s'} · ${V.queueStatus(c,g.all,{paused:state.paused})}`);
      const samples=(c.responseTimes||[]).filter(n=>n>0&&n<86400000).sort((a,b)=>a-b);
      if(samples.length>=3&&!c.paused&&!state.paused&&!c.hours&&g.all.every(j=>j.status==='queued'&&!j.link&&!j.notBefore&&!j.chain&&!j.after)){
        const estimate=samples[Math.floor(samples.length/2)]*(g.all.length+Number(!!c.waiting));
        V.text(v.sub,v.sub.textContent+' · ≈ '+Math.ceil(estimate/60000)+' min hasta terminar · '+new Date(Date.now()+estimate).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}));
      }
      const pause=V.pauseAction(c);v.pause.title=pause.label;v.pause.setAttribute('aria-label',pause.label);V.setIcon(v.pause,pause.icon);v.pause.disabled=V.reviewBlocksResume(c,g.all);
      if(v.pause.disabled)v.pause.title='Revisa los mensajes marcados antes de reanudar';
      v.clear.disabled=!g.all.length;
      const left=Math.ceil(((g.all[0]?.grace?.until||0)-Date.now())/1000);
      const note=left>0&&!state.paused&&!c.paused?'Envío en '+left+' s · Pausa para cancelar':v.pause.disabled?'Cola en pausa. Revisa los mensajes marcados para continuar.':g.all.some(j=>j.reason===c.reason)?'':c.reason;
      V.text(v.note,note||'');v.note.hidden=!note;
      const positions=new Map(g.all.map((j,i)=>[j.id,i]));const compact=count>120&&groups.length>5&&!$('search').value&&mode==='all'&&!v.expanded&&!v.list.editing;
      const perPage=compact?1:40,totalPages=Math.ceil(g.jobs.length/perPage);
      if(!v.nav){
       v.nav=V.el('div',undefined,'page-nav');v.node.append(v.nav);
       v.back=V.el('button','Anterior');v.forward=V.el('button','Siguiente');v.pageLabel=V.el('span');
       v.expand=V.el('button','Ver pendientes');v.expand.onclick=()=>{v.expanded=true;v.page=0;render();};
       v.nav.append(v.back,v.pageLabel,v.forward,v.expand);
       v.back.onclick=()=>{v.page--;render();v.head.scrollIntoView();};
       v.forward.onclick=()=>{v.page++;render();v.head.scrollIntoView();};
      }
      const query=mode+'|'+$('search').value;
      v.page=Math.max(0,Math.min(v.query===query?v.page:0,totalPages-1));v.query=query;
      v.expand.hidden=!compact;v.back.hidden=v.pageLabel.hidden=v.forward.hidden=compact;
      if(compact)V.text(v.expand,'Ver los '+g.jobs.length+' pendientes');
      v.nav.hidden=totalPages<=1;v.back.disabled=!v.page||v.list.editing;v.forward.disabled=v.page+1>=totalPages||v.list.editing;
      V.text(v.pageLabel,(v.page+1)+' / '+totalPages);
      const slice=g.jobs.filter((j,i)=>Math.floor(i/perPage)===v.page||keep.has(j.id));
      v.list.update(slice,{waitReason:note||(c.waiting?'Respuesta en curso':''),all:g.all,filtered,paused:state.paused||c.paused,positions});nodes.push(v.node);
    }
    // Keep filtered groups cached without touching their row identity. Their data
    // is reconciled against durable state again before they are shown.
    for(const [cid,v] of views)if(!visible.has(cid)){v.node.remove();if(!state.jobs.some(j=>j.conversationId===cid)&&!v.list.editing){v.list.dispose();views.delete(cid);}}
    if(!nodes.length){
      const filtered=count>0;V.text(emptyHeading,filtered?'Sin coincidencias':'Todo despejado');
      const waiting=Object.values(state.conversations).filter(c=>c.waiting).length;
      V.text(emptyText,filtered?'Prueba otra búsqueda o cambia el filtro. Tus mensajes siguen en la cola.':waiting?`${waiting} respuesta${waiting===1?' sigue':'s siguen'} en curso o pendiente de comprobar. No quedan mensajes en cola.`:'Escribe en ChatGPT y pulsa Tab para guardar tu siguiente mensaje.');reset.hidden=!filtered;nodes.push(empty);
    }
    V.sync($('queues'),nodes);CQActions(state,refresh,report);CQMore(state,refresh,report);CQReview(state,refresh,report);CQAssist(state,refresh,report);CQCommands(state);renderBackups();
    if(state.reason&&$('notice-wrap').hidden)notice(state.reason);
  }
  function renderBackups(){
    const ds=Object.values(state.draftBackups||{}).filter(d=>!d.active),out=$('draft-backups');out.hidden=!ds.length;
    if(!ds.length){backupViews.clear();out.replaceChildren();return;}
    let h=out.querySelector('h2');if(!h)h=V.el('h2','Borradores guardados para recuperar');const nodes=[h];
    for(const d of ds){let v=backupViews.get(d.token);if(!v){const node=V.el('div',undefined,'backup-row'),title=V.el('p'),controls=V.el('div',undefined,'controls');controls.append(action('Copiar borrador',async()=>{const b=await rpc('GET_DRAFT_BACKUP',{token:d.token});await navigator.clipboard.writeText(b.text);notice('Borrador copiado. Pégalo en la conversación correcta.');}),action('Eliminar copia',async()=>{if(confirm('¿Eliminar esta copia? Hazlo solo después de recuperar el borrador.')){await rpc('DISMISS_DRAFT_BACKUP',{token:d.token});await refresh();}}));node.append(title,controls);v={node,title};backupViews.set(d.token,v);}const cid=state.aliases[d.conversationId]||d.conversationId;V.text(v.title,state.conversations[cid]?.title||'Borrador conservado');nodes.push(v.node);}
    for(const id of backupViews.keys())if(!ds.some(d=>d.token===id))backupViews.delete(id);V.sync(out,nodes);
  }
  function renderActivity(){
    const items=[...(state.history||[]).map(h=>({...h,at:h.sentAt,status:'sent'})),...(state.failures||[])]
      .sort((a,b)=>b.at-a.at).slice(0,100);
    const durations=Object.values(state.conversations).flatMap(c=>c.responseTimes||[]).filter(n=>n>0&&n<86400000).sort((a,b)=>a-b);
    const total=status=>items.filter(h=>h.status===status).length;
    V.text($('stats'),total('sent')+' enviados · '+total('error')+' fallidos · '+total('uncertain')+' sin confirmar'+(durations.length?' · Mediana de respuesta '+Math.round(durations[Math.floor(durations.length/2)]/1000)+' s':''));
    const rows=items.map(h=>{
      const row=V.el('li'),date=new Date(h.at);
      const status=h.status==='sent'?(h.confirmation==='manual'?'Confirmado manualmente':'Enviado'):h.status==='uncertain'?'Sin confirmar':'Fallido';
      const cid=state.aliases[h.conversationId]||h.conversationId;
      row.dataset.status=h.status;
      row.append(V.el('strong',status),V.el('span',state.conversations[cid]?.title||'Conversación'),V.el('time',date.toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'})));
      return row;
    });
    $('event-list').replaceChildren(...(state.events||[]).slice(0,100).map(e=>{
      const phase={held:'Captura',queued:'En cola',preparing:'Preparación',submitting:'Confirmando',uncertain:'Envío incierto',error:'Error',sent:'Enviado',removed:'Retirado'};
      return V.el('li',new Date(e.at).toLocaleTimeString()+' · '+(phase[e.event]||'Cambio')+' · '+(state.conversations[e.cid]?.title||e.id.slice(0,8)));
    }));
    $('activity-list').replaceChildren(...(rows.length?rows:[V.el('li','Todavía no hay actividad.')]));
  }
  function activityOpen(open){
    $('activity').hidden=!open;$('activity-toggle').setAttribute('aria-expanded',String(open));
    if(open&&state)renderActivity();else $('activity-toggle').focus();
  }
  $('activity-toggle').onclick=()=>activityOpen($('activity').hidden);
  $('activity-close').onclick=()=>activityOpen(false);
  $('shortcut').onchange=async()=>{
    try{await rpc('SETTINGS',{shortcut:$('shortcut').value});await load();notice('Atajo actualizado.');}
    catch(e){report(e);await load();}
  };
  function tools(open){$('tools').hidden=!open;$('tools-toggle').setAttribute('aria-expanded',String(open));if(!open)$('tools-toggle').focus({preventScroll:true});}
  $('tools-toggle').addEventListener('click',()=>tools($('tools').hidden));$('tools-close').addEventListener('click',()=>tools(false));
  $('help-toggle').addEventListener('click',()=>{const open=$('help-content').hidden;$('help-content').hidden=!open;$('help-toggle').setAttribute('aria-expanded',String(open));});
  $('notice-close').addEventListener('click',()=>notice(''));
  $('search').addEventListener('input',render);$('search').addEventListener('keydown',e=>{if(e.key==='Escape'&&!e.isComposing){e.preventDefault();$('search').value='';render();}});
  $('search-clear').addEventListener('click',()=>{$('search').value='';render();$('search').focus({preventScroll:true});});
  for(const b of document.querySelectorAll('[data-filter]'))b.addEventListener('click',()=>{mode=b.dataset.filter;render();});
  async function runButton(b,fn){if(b.dataset.pending==='true')return;b.dataset.pending='true';b.setAttribute('aria-busy','true');try{await fn();}catch(e){report(e);}finally{b.dataset.pending='false';b.removeAttribute('aria-busy');}}
  $('pause').addEventListener('click',()=>runButton($('pause'),async()=>{await rpc(state.paused?'RESUME':'PAUSE');await refresh();}));
  $('clear').addEventListener('click',()=>runButton($('clear'),async()=>{if(!state?.jobs.length)return;if(!confirm(`¿Vaciar toda la cola? Se eliminarán ${state.jobs.length} mensajes pendientes de todas las conversaciones y sus archivos locales. No se detienen respuestas ni se borra el historial de ChatGPT.`))return;await rpc('CLEAR_ALL');for(const v of views.values())v.list.discardEdits();notice('Cola vaciada. Los mensajes ya enviados siguen en ChatGPT.');await refresh();}));
  $('diagnostics').addEventListener('click',()=>runButton($('diagnostics'),async()=>{
    const content=JSON.stringify(await rpc('DIAGNOSTICS'),null,2);
    try{await navigator.clipboard.writeText(content);$('diagnostic-output').hidden=true;notice('Diagnóstico copiado. No incluye mensajes, borradores ni nombres de archivos.');}
    catch{$('diagnostic-output').value=content;$('diagnostic-output').hidden=false;$('diagnostic-output').focus();$('diagnostic-output').select();notice('Selecciona y copia el diagnóstico mostrado.');}
  }));
  $('new-plan').onclick=()=>CQPlanner.open(state).catch(report);
  $('compat').onclick=()=>runButton($('compat'),async()=>{
    const result=await rpc('COMPATIBILITY');
    V.text($('compat-result'),result.length?result.map((r,i)=>(i+1)+'. '+r).join('\n'):'Abre ChatGPT para comprobar el editor.');
  });
  for(const key of ['globalSearch','loopGuard','focusMode','decisionsOnly','questions','contradictions','minimal','notifications','unattended','monitor','recovery','archive','compact','floating','badges','duplicates'])$(key).onchange=async()=>{
    const checked=$(key).checked;
    try{
      if(key==='notifications'&&checked&&!await chrome.permissions.request({permissions:['notifications']}))throw Error('Permiso de notificaciones no concedido.');
      if(key==='archive'&&!checked){
        if(!confirm('¿Eliminar las copias recuperables de enviados y retirados?')){$(key).checked=true;return;}
        $('archive-list').replaceChildren();
      }
      await rpc('SETTINGS',{[key]:checked});await load();
    }catch(e){report(e);$(key).checked=!checked;}
  };
  $('preserve').addEventListener('change',()=>rpc('SETTINGS',{preserveModel:$('preserve').checked}).catch(e=>{report(e);load();}));
  async function updateInfo(){const i=await rpc('UPDATE_INFO');V.text($('version'),'v'+i.version);V.text($('update-status'),i.pending?`Versión ${i.pending} descargada. Se aplicará cuando termine el envío o la edición.`:updateMessage||'El navegador gestiona las actualizaciones del paquete firmado.');
   if(i.channel&&state?.settings.channel)CQChannel(i);
   V.text($('update-status'),'Instalada '+i.version+' · '+(i.channel?.version?'Publicada '+i.channel.version+' · ':'')+(i.pending?'Pendiente '+i.pending+' · ':'')+$('update-status').textContent);
   if(i.last)V.text($('update-status'),$('update-status').textContent+' · Última consulta manual '+new Date(i.last.at).toLocaleString()+' · '+({throttled:'Limitada por el navegador',no_update:'Sin novedades',update_available:'Disponible '+i.last.version}[i.last.status]||i.last.status));}
  $('check-update').addEventListener('click',()=>runButton($('check-update'),async()=>{const r=await rpc('CHECK_UPDATE');updateMessage=r.status==='update_available'?'Actualización descargada. Se aplicará cuando sea seguro.':r.status==='throttled'?'El navegador ya lo ha comprobado recientemente. Espera antes de volver a intentarlo.':'No hay una versión nueva disponible.';await updateInfo();}));
  chrome.runtime.onMessage.addListener(m=>{if(m?.channel==='cq2'&&m.type==='STATE_CHANGED')load();});
  load();updateInfo().catch(report);setInterval(()=>{load();activity();},5000);
  setInterval(()=>{
   if(document.hidden||!state?.settings.delay||state.paused)return;
   for(const [id,v] of views){
    const first=state.jobs.find(j=>j.conversationId===id);
    if(!first?.grace||state.conversations[id]?.paused)continue;
    const left=Math.ceil((first.grace.until-Date.now())/1000);
    V.text(v.note,left>0?'Envío en '+left+' s · Pausa para cancelar':'Comprobando envío…');
   }
  },1000);
  if(location.hash==='#search')requestAnimationFrame(()=>$('search').focus());
  window.addEventListener('input',activity);window.addEventListener('pagehide',()=>rpc('UI_ACTIVITY',{editing:false}).catch(()=>{}));
})();
