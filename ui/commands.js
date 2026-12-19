(()=>{
 const $=id=>document.getElementById(id);
 const commands=$('commands'),filter=$('command-query'),items=$('command-list');
 let shortcut='off',windowId;
 chrome.windows?.getCurrent?.().then(w=>{windowId=w.id;}).catch(()=>{});
 const side=async()=>{
  if(!chrome.sidePanel?.open||windowId===undefined)throw Error('El panel lateral no está disponible en este navegador.');
  await chrome.sidePanel.open({windowId});
 };
 const actions=[
  ['Nuevo mensaje y adjuntos',()=>$('new-plan').click()],
  ['Flujos entre chats',()=>location.assign('studio.html')],
  ['Flujos paralelos',()=>location.assign('network.html')],
  ['Pausar o reanudar todas las colas',()=>$('pause').click()],
  ['Importar y repetir',()=>location.assign('studio.html#import')],
  ['Supervisión y copias',()=>location.assign('studio.html#health')],
  ['Panel lateral',side],
  ['Recuperar pestañas pendientes',()=>$('recover-tabs').click()],
  ['Historial',()=>$('activity-toggle').click()],
  ['Buscar pendientes',()=>$('search').focus()],
  ['Ajustes',()=>$('tools-toggle').click()]
 ];
 function populate(){
  items.replaceChildren();
  for(const [label,fn] of actions){
   if(![label,globalThis.CQTranslate?.(label)||label].some(t=>t.toLowerCase().includes(filter.value.toLowerCase())))continue;
   const b=document.createElement('button');b.textContent=label;
   b.onclick=async()=>{try{await fn();commands.close();}catch(e){$('cmd-error').textContent=e.message;}};
   items.append(b);
  }
 }
 function show(){filter.value='';$('cmd-error').textContent='';populate();commands.showModal();filter.focus();}
 $('command-open').onclick=show;$('command-close').onclick=()=>commands.close();
 filter.oninput=populate;filter.onkeydown=e=>{if(e.key==='Enter')items.firstElementChild?.click();if(e.key==='ArrowDown')items.firstElementChild?.focus();};
 document.addEventListener('keydown',e=>{
  const key=e.key.length===1?e.key.toUpperCase():e.key;
  if(shortcut==='off'||e.repeat||e.isComposing||e.metaKey||e.defaultPrevented||e.getModifierState?.('AltGraph')||[e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',key].filter(Boolean).join('+')!==shortcut||document.querySelector('dialog[open]'))return;
  e.preventDefault();show();
 });
 $('palette').onchange=()=>{shortcut=$('palette').value;CQClient.rpc('SETTINGS',{palette:shortcut}).catch(()=>{});};
 $('titles').onchange=()=>CQClient.rpc('SETTINGS',{titles:$('titles').checked});
 $('recent-prompt').onclick=async()=>{
  const past=await CQClient.rpc('ARCHIVE'),out=$('prompt-list');out.replaceChildren();
  for(const p of past.filter(x=>x.sent).slice(0,12)){
   const b=document.createElement('button');b.type='button';b.textContent=p.text||'Solo adjuntos';b.disabled=!p.text;
   b.onclick=async()=>{
    if($('plan-text').value&&!confirm('¿Reemplazar el texto del borrador?'))return;
    try{
     const value=await CQClient.rpc('RECENT_TEXT',{id:p.id});
     $('plan-text').value=value;out.replaceChildren();render();
    }catch(e){out.textContent=e.message;}
   };out.append(b);
  }
  if(!out.children.length)out.textContent='Activa el historial local de 24 h para reutilizar próximos mensajes enviados.';
 };
 const preview=$('md-preview'),body=$('plan-text');
 function render(){if(preview.open)CQMarkdown($('md-content'),body.value);}
 preview.ontoggle=render;body.addEventListener('input',render);
 $('plan-form').addEventListener('paste',e=>{
  const files=Array.from(e.clipboardData?.files||[]);if(!files.length)return;
  e.preventDefault();const data=new DataTransfer();
  for(const f of [...$('plan-upload').files,...files])data.items.add(f);
  $('plan-upload').files=data.files;$('file-progress').textContent=data.files.length+' archivos adjuntos';
 });
 globalThis.CQCommands=s=>{
  shortcut=s.settings.palette||'off';if(![...$('palette').options].some(o=>o.value===shortcut))$('palette').add(new Option(shortcut,shortcut));$('palette').value=shortcut;$('titles').checked=!!s.settings.titles;
  $('command-open').title=shortcut==='off'?'Comandos':shortcut;
  const waiting=Object.values(s.conversations).filter(c=>c.waiting).length;
  const flagged=s.stalled?.length||0;
  $('studio-link').textContent=flagged?flagged+' sin progreso':waiting?waiting+' en curso':'Supervisión';
 };
})();
