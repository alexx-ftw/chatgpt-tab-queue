(()=>{
 const $=id=>document.getElementById(id),{rpc}=CQClient;
 let state,refresh,report;
 const run=fn=>async()=>{try{await fn();}catch(e){report(e);await refresh();}};
 const dialog=$('local-dialog'),entries=$('local-entries');
 const tr=t=>globalThis.CQTranslate?.(t)||t;
 const make=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&dialog.open)dialog.close();});
 dialog.addEventListener('close',()=>entries.replaceChildren());
 async function list(){
  const drafts=await rpc('DRAFT_LIST');
  entries.replaceChildren(...drafts.map(d=>{
   const card=make('section',''),open=make('button',tr('Revisar texto')),remove=make('button',tr('Eliminar'));
   card.append(make('strong',d.title),make('small',new Date(d.at).toLocaleString()),make('pre',d.text),open,remove);
   open.onclick=run(async()=>{
    if(!(await rpc('DRAFT_LIST')).some(x=>x.key===d.key&&x.at===d.at))throw Error('La cuenta o el borrador cambió.');
    dialog.close();await CQPlanner.open(state);
    $('plan-text').value=d.text;$('plan-text').dispatchEvent(new Event('input',{bubbles:true}));
   });
   remove.onclick=run(async()=>{await rpc('DRAFT_LIST',{remove:d.key,at:d.at});await list();});
   return card;
  }));
  if(!drafts.length)entries.textContent=tr('No hay borradores guardados.');
 }
 dialog.onclose=()=>entries.replaceChildren();
 $('local-list').onclick=run(async()=>{await list();dialog.showModal();});
 $('localDrafts').onchange=run(async()=>{
  const enabled=$('localDrafts').checked;
  if(!enabled&&!confirm('¿Borrar todos los borradores locales guardados?'))return refresh();
  await rpc('DRAFT_OPT',{enabled});await refresh();
 });
 globalThis.CQChannel=i=>{
  const c=i.channel;
  $('channel-info').textContent=!c?'':c.error?'No se pudo verificar el canal de GitHub.':'Instalada '+i.version+' · Publicada '+c.version+' · '+new Date(c.at).toLocaleString();
 };
 $('channel').onchange=run(async()=>{
  const enabled=$('channel').checked;
  const origins=chrome.runtime.getManifest().optional_host_permissions;
  if(enabled&&!await chrome.permissions.request({origins}))throw Error('No se concedió el acceso al canal. Se mantienen las actualizaciones nativas.');
  await rpc('CHANNEL_OPT',{enabled});
  if(!enabled)await chrome.permissions.remove({origins});
  CQChannel(await rpc('UPDATE_INFO'));await refresh();
 });
 $('delay').onchange=run(async()=>{await rpc('SETTINGS',{delay:Number($('delay').value)});await refresh();});
 globalThis.CQAssist=(s,load,error)=>{
  state=s;refresh=load;report=error;
  for(const key of ['localDrafts','channel'])$(key).checked=!!s.settings[key];
  $('local-list').hidden=!s.settings.localDrafts;
  if(!s.settings.localDrafts&&dialog.open)dialog.close();
  $('decisionsOnly').disabled=!s.settings.questions;
  $('delay').value=String(s.settings.delay||0);
  if(!s.settings.channel)$('channel-info').textContent='';
  else if(!$('channel-info').textContent)rpc('UPDATE_INFO').then(CQChannel).catch(report);
 };
})();
