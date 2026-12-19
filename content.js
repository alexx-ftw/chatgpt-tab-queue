(() => {
 'use strict';
 const VERSION=chrome.runtime.getManifest().version,previous=globalThis.__CQ2Content;
 if(previous?.version===VERSION)return;previous?.dispose?.();
 const titleTag=/^⟦\d+ · [▶Ⅱ…]⟧ /;
 function updateTitle(count=0,status='…'){
  const title=(count?'⟦'+count+' · '+status+'⟧ ':'')+document.title.replace(titleTag,'');
  if(title!==document.title)document.title=title;
 }
 let draftTimer,pendingDraft,countdown,disposed=false,observer=null,interval=null;const listeners=[];
 function listen(target,type,fn,opts){target.addEventListener(type,fn,opts);listeners.push(()=>target.removeEventListener(type,fn,opts));}
 globalThis.__CQ2Content={version:VERSION,dispose(){flushDraft();disposed=true;clearTimeout(draftTimer);clearInterval(countdown);updateTitle();for(const remove of listeners)remove();observer?.disconnect();clearInterval(interval);clearTimeout(refreshTimer);clearTimeout(heartbeatTimer);clearTimeout(toastTimer);document.querySelectorAll('[data-cq-count]').forEach(n=>n.remove());jobList?.dispose();host?.remove();toast?.remove();for(const task of uploads.values())task.cancelled=true;try{chrome.runtime.onMessage.removeListener(onRuntimeMessage);}catch{}},nativeFiles:previous?.nativeFiles||new Map(),uiDrafts:previous?.uiDrafts||new Map()};
 const {rpc,storeFile,prettySize}=globalThis.CQClient;
 const FORM='form[data-chatgpt-composer],form[data-testid="composer"],form[data-thread-find-composer][data-composer-placement="thread"],form[data-type="unified-composer"],[data-role="composer"]';
 const EDITOR='[data-composer-markdown][contenteditable="true"],#prompt-textarea[contenteditable="true"],textarea#prompt-textarea,.ProseMirror[contenteditable="true"][role="textbox"],[data-testid="prompt-textarea"][contenteditable="true"][role="textbox"]';
 const clean=s=>String(s??'').trim();
 let state=null,host,shadow,list,statusNode,pauseButton,clearButton,noticeNode,jobList,mountedCid;
 let saving=false,composing=false,capturedTab=false,refreshing=false,refreshAgain=false,signature='',refreshTimer;
 let draftSeed=crypto.randomUUID(),lastLocal=null,lastPath=location.pathname,heartbeatTimer,toast,toastTimer;
 const uiDrafts=globalThis.__CQ2Content.uiDrafts;
 const nativeFiles=globalThis.__CQ2Content.nativeFiles,seenCards=new Map(),uploads=new Map();
 function inspect(){try{const s=CQPage({cmd:'inspect'});if(s&&typeof s==='object')return s;}catch{}
  return {ready:false,text:'',pathId:null,attachments:{count:0,items:[],unsupported:false,loading:false}};
 }
 function target(snap=inspect()){
  const path=location.pathname;
  if(path!==lastPath){if(!/\/c\//.test(path))draftSeed=crypto.randomUUID();lastPath=path;}
  if(snap.localId&&snap.localId!==lastLocal){if(!snap.pathId)draftSeed=crypto.randomUUID();lastLocal=snap.localId;}
  return {id:snap.pathId||`draft:${draftSeed}`,url:location.origin+path,isNew:!snap.pathId,localId:snap.localId||null,title:(snap.surfaceKind==='dot-replies'?'Replies · ':'')+(snap.title||document.title||'Chat nuevo')};
 }
 function nativeCaptured(key=target().id){if(!nativeFiles.has(key))nativeFiles.set(key,[]);return nativeFiles.get(key);}
 const element=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 function button(label,action,icon){
  label=globalThis.CQTranslate?.(label)||label;
  const b=element('button',icon||label);b.type='button';b.title=label;b.setAttribute('aria-label',label);
  b.addEventListener('click',()=>Promise.resolve().then(action).catch(e=>notify(e.message)));return b;
 }
 const paths={fold:'m5 12 5-5 5 5',unfold:'m5 8 5 5 5-5',pause:'M7 4v12M13 4v12',play:'m7 4 9 6-9 6z',trash:'M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8 8v6M12 8v6',open:'M4 4h5M4 4v12h12v-5M11 3h6v6M17 3l-8 8',remove:'m5 5 10 10M5 15 15 5',edit:'m4 13 9-9 3 3-9 9-4 1z',retry:'M16 6a7 7 0 1 0 1 6M16 2v5h-5'};
 function setIcon(b,name){
  if(b.dataset.icon===name)return;b.dataset.icon=name;
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 20 20');svg.setAttribute('width','16');svg.setAttribute('height','16');svg.setAttribute('fill','none');svg.setAttribute('stroke','currentColor');svg.setAttribute('stroke-width','1.4');svg.setAttribute('stroke-linecap','round');svg.setAttribute('stroke-linejoin','round');svg.setAttribute('aria-hidden','true');
  const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',paths[name]);svg.append(p);b.replaceChildren(svg);
 }
 function iconButton(label,action,name){const b=button(label,action);setIcon(b,name);return b;}
 function notify(text){
  // Feedback only after an explicit queue action; never a permanent empty queue toolbar.
  if(!document.body)return;
  if(!toast){toast=element('div');toast.id='cq2-notice';toast.setAttribute('role','status');toast.style.cssText='position:fixed;inset:auto 16px 22px auto;max-width:min(440px,calc(100vw - 32px));padding:10px 14px;border:1px solid var(--border-light,var(--color-border,#8884));border-radius:14px;z-index:2147483646;font:13px/1.4 system-ui;color:var(--text-primary,var(--color-text,inherit));background:var(--main-surface-primary,var(--color-surface,Canvas));box-shadow:0 3px 20px #0001';document.body.append(toast);}
  toast.textContent=String(text);clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast?.remove();toast=null;},6500);
 }
 async function refresh(){
  if(disposed)return;if(refreshing){refreshAgain=true;return;}refreshing=true;
  try{const fresh=await rpc('GET_STATE');if(disposed)return;state=fresh;render();}catch(e){if(!disposed)console.debug('[ChatGPT Queue]',e.message);}
  finally{refreshing=false;if(refreshAgain){refreshAgain=false;scheduleRefresh();}}
 }
 function scheduleRefresh(){if(disposed||refreshTimer)return;refreshTimer=setTimeout(()=>{refreshTimer=null;refresh();},100);}
 function unmount(){clearInterval(countdown);countdown=null;jobList?.dispose();jobList=null;host?.remove();host=null;shadow=null;mountedCid=null;signature='';}
 function mount(cid){
  const anchor=globalThis.CQPage({cmd:'uiAnchor'}),form=anchor?.form;
  if(!form||!anchor.editor){unmount();return false;}
  if(mountedCid&&mountedCid!==cid)unmount();
  if(!host){
   const V=globalThis.CQView;mountedCid=cid;
   host=element('div');host.id='cq2-panel';host.style.cssText='display:block;min-width:0;width:100%;margin:0;position:relative;z-index:4';
   shadow=host.attachShadow({mode:'open'});
   const style=element('style');style.textContent=`
    :host{--q-font:var(--font-sans,system-ui,sans-serif);--q-fg:var(--text-primary,var(--color-text,CanvasText));--q-muted:var(--text-secondary,var(--color-text-secondary,var(--color-text,GrayText)));--q-bg:var(--main-surface-primary,var(--color-surface,Canvas));--q-soft:var(--main-surface-secondary,var(--color-bg-primary-ghost-hover,#8881));--q-hover:var(--main-surface-secondary,var(--color-bg-primary-ghost-hover,#8882));--q-line:var(--border-light,var(--color-border,#8883));--q-warning:var(--text-primary,var(--color-text,CanvasText));font:12px/1.45 var(--q-font);color:var(--q-muted)}
    *{box-sizing:border-box}[hidden]{display:none!important}
    .panel{padding:0 8px 5px;background:transparent}.bar{display:flex;align-items:center;gap:2px;min-height:32px;padding:0 0 4px}.status{flex:1;min-width:0;font-size:12px;line-height:1.5;margin-right:6px}
    .bar button{display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:30px;height:30px;color:inherit;background:transparent;border:0;border-radius:9px;padding:6px;cursor:pointer}
    .bar button:hover{background:var(--q-hover);color:var(--q-fg)}.bar button:focus-visible{outline:2px solid var(--q-fg);outline-offset:2px}.bar button:disabled{opacity:.4;cursor:default}
    .list{max-height:min(35vh,340px);overflow:auto;scrollbar-width:thin;scrollbar-color:var(--q-line) transparent;overscroll-behavior:contain}.queue-notice{font-size:11px;color:var(--q-muted);padding:5px 0;white-space:pre-wrap;overflow-wrap:anywhere}
    @media(prefers-reduced-motion:no-preference){
     .status[data-working=true][data-tone=active]::before{animation:cq-pulse 1.6s ease-in-out infinite}
     @keyframes cq-pulse{50%{box-shadow:0 0 0 4px color-mix(in srgb,currentColor 10%,transparent);opacity:.55}}
    }
    .panel .cq-job{padding:6px 0}.panel .cq-meta{margin-top:2px}.panel .cq-files{margin-top:4px}.panel .cq-text{font-size:13px;line-height:1.55}
    .panel{border:1px solid var(--q-line);border-radius:17px;margin-bottom:8px;padding:5px 12px;container-type:inline-size;background:var(--q-bg);--q-warning:light-dark(#94500b,#ffc478)}
    .bar{padding:0;gap:3px}.status{color:var(--q-fg);font-weight:550;overflow-wrap:anywhere}
    .status::before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:light-dark(#077c70,#55d4be);margin-right:8px;vertical-align:1px}
    .status[data-tone=review]::before,.status[data-tone=paused]::before{background:var(--q-warning)}
    .bar button[data-icon=play]{background:var(--q-soft);color:var(--q-fg)}
    .bar button[data-icon=trash]:hover{color:light-dark(#ac332c,#ffa298)}
    .queue-notice{font-size:12px;padding:6px 8px;background:var(--q-soft);border-radius:8px;margin-block:4px}
    .list{scrollbar-gutter:stable;scrollbar-color:var(--q-muted) transparent}
    @media(hover:none),(pointer:coarse){.bar button{width:36px;height:36px}}
    @media(max-width:440px){.panel{padding-inline:4px}.bar{gap:0}.status{font-size:11px}.list{max-height:36vh}.panel .cq-job{padding:8px 0}}
   `;
   const panel=element('section',undefined,'panel');panel.setAttribute('aria-label','Mensajes en cola');
   const bar=element('div',undefined,'bar');statusNode=element('span','','status');statusNode.setAttribute('role','status');statusNode.setAttribute('aria-live','polite');statusNode.setAttribute('aria-atomic','true');
   pauseButton=iconButton('Pausar esta cola',async()=>{const current=state.aliases[target().id]||target().id;const action=V.pauseAction(state.conversations[current],state.paused,true);await rpc(action.type,{conversationId:action.global?null:current});await refresh();},'pause');
   clearButton=iconButton('Vaciar toda la cola',async()=>{
    const n=state?.jobs.length||0;if(!n)return;
    if(confirm(`¿Vaciar toda la cola? Se eliminarán ${n} pendientes de todas las conversaciones y sus archivos locales. No se detiene la respuesta en curso.`)){await rpc('CLEAR_ALL');for(const d of uiDrafts.values())d.clear();jobList?.discardEdits();await refresh();}
   },'trash');
   const all=iconButton('Todas las colas',()=>rpc('OPEN_MANAGER'),'open');
   function applyFold(collapsed){
    list.hidden=collapsed;noticeNode.hidden=collapsed||!noticeNode.textContent;
    fold.title=collapsed?'Desplegar cola':'Plegar cola';
    fold.setAttribute('aria-label',fold.title);fold.setAttribute('aria-expanded',String(!collapsed));
    setIcon(fold,collapsed?'unfold':'fold');
   }
   const fold=iconButton('Plegar cola',async()=>{
    const collapsed=!list.hidden;
    if(collapsed&&jobList.editing){notify('Guarda o cancela la edición antes de plegar la cola.');return;}
    applyFold(collapsed);
    if(state?.settings?.minimal){host.dataset.manual=String(!collapsed);return;}
    try{await rpc('SETTINGS',{folded:collapsed});}
    catch(e){applyFold(!collapsed);throw e;}
   },'fold');
   host.addEventListener('pointerenter',()=>{
    if(host.dataset.minimal&&list.hidden&&host.dataset.manual!=='true'){applyFold(false);host.dataset.peek='true';}
   });
   host.addEventListener('pointerleave',()=>{
    if(host.dataset.peek&&!jobList.editing&&!shadow.activeElement&&host.dataset.minimal)applyFold(true);
    delete host.dataset.peek;
   });
   fold.setAttribute('aria-expanded','true');fold.setAttribute('aria-controls','cq-items');
   statusNode.onpointerdown=e=>{
    if(!state.settings.floating||e.button!==0)return;
    const rect=host.getBoundingClientRect();statusNode.setPointerCapture(e.pointerId);
    statusNode.onpointermove=m=>{
     host.style.left=Math.max(0,Math.min(innerWidth-host.offsetWidth,rect.left+m.clientX-e.clientX))+'px';
     host.style.top=Math.max(0,Math.min(innerHeight-40,rect.top+m.clientY-e.clientY))+'px';
     host.style.bottom='auto';host.style.right='auto';
    };
    statusNode.onlostpointercapture=()=>{statusNode.onpointermove=null;};
   };
   bar.append(fold,statusNode,pauseButton,all,clearButton);list=element('div',undefined,'list');list.id='cq-items';noticeNode=element('div','','queue-notice');noticeNode.hidden=true;panel.append(bar,list,noticeNode);shadow.append(style,V.style(),panel);
   if(state?.settings?.folded&&!uiDrafts.get(cid)?.size)applyFold(true);
   if(!uiDrafts.has(cid))uiDrafts.set(cid,new Map());
   jobList=V.createJobList(list,{rpc,notify,refresh,compact:true,drafts:uiDrafts.get(cid),isAlive:()=>!disposed});
  }
  if(host.parentNode!==form.parentNode||host.nextSibling!==form)form.before(host);
  return true;
 }
 function render(current){
  if(disposed||!state)return;
  const snap=current||inspect(),key=target(snap).id,cid=state.aliases[key]||key,c=state.conversations[cid],jobs=state.jobs.filter(j=>j.conversationId===cid);
  updateTitle(state.settings.titles?jobs.length+Number(!!c?.waiting):0,state.paused||c?.paused?'Ⅱ':c?.waiting||snap.state==='busy'?'▶':'…');
  // Only pending queues are shown. Keep an actively edited, concurrently removed
  // item available for copying rather than silently destroying unsaved user text.
  for(const row of document.querySelectorAll('[data-sidebar-chatgpt-conversation-key]')){
   const id=row.querySelector('a[href*="/c/"]')?.getAttribute('href')?.match(/\/c\/([^/?#]+)/)?.[1];
   const count=state.settings.badges&&id?state.jobs.filter(j=>j.conversationId===id).length:0;
   let badge=row.querySelector('[data-cq-count]');
   if(!count){badge?.remove();continue;}
   if(!badge){badge=element('span');badge.dataset.cqCount='';badge.style.cssText='display:inline-block;background:#24695c;color:white;border-radius:20px;padding:1px 7px;font:12px system-ui;pointer-events:none';row.append(badge);}
   if(badge.textContent!==String(count))badge.textContent=String(count);
  }
  const hasEdit=uiDrafts.get(cid)?.size>0;
  const first=jobs[0],urgent=hasEdit||c?.paused||state.paused||c?.reason||snap.blocked||snap.interrupted||first?.grace||jobs.some(j=>j.conflict||j.expiresAt<=Date.now()||['error','held','uncertain'].includes(j.status));
  if(state.isHelper||(!jobs.length&&!hasEdit)||state.settings.focusMode&&!urgent&&(snap.state==='busy'||c?.waiting)){unmount();return;}
  if(!document.body||!mount(cid))return;
  if(!!state.settings.floating!==host.hasAttribute('data-float')){
   host.toggleAttribute('data-float',!!state.settings.floating);
   host.style.cssText=state.settings.floating?'display:block;position:fixed;right:16px;bottom:110px;width:min(420px,94vw);max-width:96vw;min-width:min(280px,90vw);min-height:70px;max-height:80vh;overflow:auto;resize:both;z-index:45':'display:block;min-width:0;width:100%;margin:0;position:relative;z-index:4';
   statusNode.style.cursor=state.settings.floating?'move':'';
  }
  list.style.maxHeight=state.settings.compact?'110px':state.settings.floating?'none':'';
  const V=globalThis.CQView,paused=state.paused||c?.paused;
  statusNode.dataset.working=String(snap.state==='busy'||!!c?.waiting);
  statusNode.dataset.tone=jobs.some(j=>['held','uncertain','error'].includes(j.status))?'review':paused?'paused':'active';
  V.text(statusNode,jobs.length?`${jobs.length} en cola · ${V.queueStatus(c,jobs,{paused:state.paused,busy:snap.state==='busy'})}`:'Edición sin guardar');
  const pause=V.pauseAction(c,state.paused,true);
  if(globalThis.CQTranslate){pause.label=CQTranslate(pause.label);V.text(statusNode,CQTranslate(statusNode.textContent));}
  pauseButton.title=pause.label;pauseButton.setAttribute('aria-label',pause.label);setIcon(pauseButton,pause.icon);pauseButton.disabled=!pause.global&&V.reviewBlocksResume(c,jobs);
  if(pauseButton.disabled)pauseButton.title='Revisa los mensajes marcados antes de reanudar';
  clearButton.disabled=saving||!state.jobs.length;
  jobList.update(jobs,{paused});
  for(const row of list.querySelectorAll('[data-job-id]')){
   const j=jobs[0],show=snap.canSteer&&!paused&&!c?.waiting&&!snap.text&&j?.id===row.dataset.jobId&&j.status==='queued'&&!j.files.length&&!j.chain&&!j.link&&!j.run&&!j.after&&!j.boundReply&&!(j.notBefore>Date.now());
   let b=row.querySelector('.cq-steer');
   if(show&&!b){
    b=button('Redirigir respuesta',async()=>{if(confirm('¿Usar el primer pendiente como instrucción en la respuesta actual?'))await rpc('STEER',{id:j.id});});b.className='cq-steer';row.querySelector('.cq-body').append(b);
   }else if(!show)b?.remove();
  }
  if(state.settings.minimal&&!hasEdit&&!paused&&!snap.canSteer&&jobs.every(j=>j.status==='queued')&&!c?.reason){
   const fold=shadow.querySelector('[aria-controls="cq-items"]');
   if(fold&&!host.dataset.minimal){host.dataset.minimal='true';if(!list.hidden)fold.click();}
   V.text(statusNode,String(jobs.length));
  }else if(host.dataset.minimal){
   delete host.dataset.minimal;
   if(list.hidden){list.hidden=false;const fold=shadow.querySelector('[aria-controls="cq-items"]');fold?.setAttribute('aria-expanded','true');}
  }
  clearInterval(countdown);countdown=null;
  if(first?.grace&&!paused&&first.status==='queued'){
   const draw=()=>{
    const left=Math.ceil((first.grace.until-Date.now())/1000);
    V.text(statusNode,left>0?'Envío en '+left+' s · Pausa para cancelar':'Comprobando envío…');
    if(left<=0){clearInterval(countdown);countdown=null;}
   };
   countdown=setInterval(draw,500);draw();
  }
  const annotationWait=!saving&&!paused&&jobs.some(j=>j.status==='queued')&&snap.attachments.annotationError;
  const reason=V.reviewBlocksResume(c,jobs)?'Cola en pausa. Revisa los mensajes marcados para continuar.':String(annotationWait?'La cola espera: el borrador contiene anotaciones nativas y se conserva intacto.':c?.reason||'');V.text(noticeNode,reason.startsWith('Esperando al navegador:')?'Reconectando con el chat. Los mensajes siguen guardados.':reason);noticeNode.title=reason;noticeNode.hidden=list.hidden||!reason;
 }
 async function enqueue(trigger,expected){
  if(saving||state?.isHelper||document.querySelector('[data-cq-reservation]'))return;saving=true;
  const uploaded=[];let jobId=null;
  try{
   await rpc('CAPTURE_BEGIN',trigger?.attachments?.annotationCaptureAvailable?{annotationConversationId:trigger.pathId}:{});
   const snap=await rpc('CAPTURE',trigger?.attachments?.annotationCaptureAvailable?{annotationCapture:true,expectedRoute:trigger.route,expectedLocalId:trigger.localId,sourceText:trigger.text,annotationCount:trigger.attachments.annotationCount}:{}),t=target(snap);
   if(expected&&(t.id!==expected.id||snap.text!==expected.text||snap.attachments.count))throw Error('El borrador cambió. No se encoló la sugerencia.');
   if(snap.oldUserscript)throw Error('Desactiva el userscript anterior y recarga ChatGPT antes de encolar.');
   const native=globalThis.CQSelectCapturedFiles(snap.attachments,nativeFiles.get(t.id)||[]);
   const queueText=snap.queueText??snap.text,queueDoc=Object.hasOwn(snap,'queueDoc')?snap.queueDoc:snap.doc;
   if(!clean(queueText)&&!native.length)return;
   // Snapshot first. Never prevent typing, Enter, paste, menus or native attachment selection.
   if(state?.settings?.duplicates&&state.jobs.some(j=>j.conversationId===t.id&&j.text===queueText&&j.files.length===native.length&&j.files.every((f,i)=>f.name===native[i].name&&f.size===native[i].size))&&!confirm('Ya hay un mensaje igual en esta cola. ¿Encolarlo otra vez?'))return;
   for(const file of native)uploaded.push(await storeFile(file,(n,total)=>notify(file.name+' · '+Math.round(n/total*100)+' % guardado')));
   const answer=await rpc('ENQUEUE',{requestId:crypto.randomUUID(),target:t,account:snap.account,anchor:snap.lastUser?.id,text:queueText,doc:queueDoc,model:snap.model,options:snap.options||[],fileIds:uploaded.map(f=>f.id)});jobId=answer.id;
   await rpc('CLEAR_COMPOSER',{jobId,sourceText:snap.text,sourceDoc:snap.doc,selectedTexts:snap.attachments.selections||[],annotationEntries:snap.attachments.annotationEntries||[],nativeFiles:native.map(f=>({name:f.name,type:f.type,size:f.size}))});
   let empty=false;
   for(let n=0;n<20;n++){
    const fresh=inspect();if(target(fresh).id!==t.id)break;
    if(!clean(fresh.text)&&fresh.attachments.count===0){empty=true;break;}
    await new Promise(r=>setTimeout(r,100));
   }
   if(!empty)throw Error('El borrador cambió durante el guardado. El pendiente está conservado pero no se enviará hasta que lo revises.');
   await rpc('RELEASE',{id:jobId});nativeFiles.delete(t.id);seenCards.delete(t.id);
   if(state?.settings.localDrafts){
    if(pendingDraft?.key===t.id)pendingDraft=null;
    rpc('LOCAL_DRAFT',{account:snap.account,key:t.id,text:''}).catch(()=>{});
   }
  }catch(e){
   notify(e.message);if(!jobId)for(const f of uploaded)await rpc('FILE_DELETE',{id:f.id}).catch(()=>{});
  }finally{saving=false;await rpc('CAPTURE_END').catch(()=>{});signature='';await refresh();}
 }
 async function runUpload(m,task){
  try{
   const files=[];
   for(const f of m.files){const parts=[];let total=0,index=0;
    // Even an empty file checks the live lease before touching the helper input.
    do{if(task.cancelled)throw Error('Subida cancelada.');const encoded=await rpc('FILE_READ',{jobId:m.jobId,token:m.token,frameToken:m.frameToken,fileId:f.id,index:index++});if(encoded===null)break;const raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));parts.push(bytes);total+=bytes.length;if(f.size)notify(f.name+' · '+Math.round(total/f.size*100)+' % preparado');}while(total<f.size);
    if(total!==f.size)throw Error('No se pudo recuperar el archivo completo: '+f.name);
    files.push(new File(parts,f.name,{type:f.type,lastModified:f.lastModified}));
   }
   if(task.cancelled)throw Error('Subida cancelada.');
   const fresh=globalThis.CQPage({cmd:'inspect',frameToken:m.frameToken});if(!fresh.ready||fresh.accountConflict||(m.account&&fresh.account!==m.account)||(!m.conversationId.startsWith('draft:')&&fresh.pathId!==m.conversationId)||fresh.attachments.count||fresh.attachments.unsupported)throw Error('El editor cambió o contiene otros adjuntos.');
   let targetDocument=document;
   if(m.frameToken){
    const frame=[...document.querySelectorAll('iframe[data-cq-frame-token]')].find(f=>f.getAttribute('data-cq-frame-token')===m.frameToken);
    if(!frame?.isConnected||!frame.contentDocument)throw Error('El contexto interno se cerró. No se adjuntará nada a tu chat visible.');
    targetDocument=frame.contentDocument;
   }
   const anchor=globalThis.CQPage({cmd:'uiAnchor',frameToken:m.frameToken}),form=anchor?.form,inputs=[...(form?.querySelectorAll('input[type="file"]')||[])];
   const input=inputs.find(x=>!x.accept||/^(\*\/\*)$/.test(x.accept)||/^(attach files|adjuntar archivos)$/i.test(x.getAttribute('aria-label')||''))||inputs[inputs.length-1];
   if(!input)throw Error('No se encuentra la entrada nativa de archivos.');
   const dt=new DataTransfer();for(const f of files)dt.items.add(f);input.files=dt.files;input.dispatchEvent(new Event('change',{bubbles:true}));
   await rpc('UPLOAD_RESULT',{jobId:m.jobId,token:m.token,frameToken:m.frameToken});
  }catch(e){await rpc('UPLOAD_RESULT',{jobId:m.jobId,token:m.token,frameToken:m.frameToken,error:e.message}).catch(()=>{});}
  finally{uploads.delete(m.token);}
 }
 function onRuntimeMessage(m,sender,respond){
  if(m?.channel!=='cq2'||sender.id!==chrome.runtime.id)return;
  if(m.type==='PING'){respond({ok:true,version:VERSION});return;}
  if(m.type==='STATE_CHANGED'){scheduleRefresh();return;}
  if(m.type==='UPLOAD'){if(uploads.has(m.token)){respond({ok:true});return;}const task={cancelled:false};uploads.set(m.token,task);respond({ok:true});runUpload(m,task);return;}
  if(m.type==='CANCEL_UPLOAD'){const task=uploads.get(m.token);if(task)task.cancelled=true;respond({ok:true});}
 }
 chrome.runtime.onMessage.addListener(onRuntimeMessage);
 // Some builds remove only the Tab hint, leaving the provisional widget.
 // Remember the first press, never the hint or a different draft.
 let pendingSuggestion=null;
 function suggestionText(editor,content){
  const widget=content.parentElement,p=widget.parentElement;
  if(!p?.matches('p[data-empty-paragraph="true"]')||p.parentElement!==editor||
     editor.childNodes.length!==1||editor.querySelectorAll('.cumberbatch-content').length!==1||
     !widget.matches('[inert][aria-hidden="true"]')||
     [...p.childNodes].some(n=>n!==widget&&!n.matches?.('img.ProseMirror-separator,br.ProseMirror-trailingBreak')))return '';
  const row=content.firstElementChild;
  if(content.childNodes.length!==1||!row?.matches('p')||[...row.querySelectorAll('*')].some(n=>!n.matches('span')))return '';
  return clean(row.textContent);
 }
 function nativeTabContext(editor){
  const node=window.getSelection?.()?.anchorNode,parent=node?.nodeType===1?node:node?.parentElement;
  if(parent?.closest('td,th,pre,[role="gridcell"]'))return true;
  return globalThis.CQPage({cmd:'uiAnchor'}).tabBlocked;
 }
 listen(document,'keydown',e=>{
  if(e.isTrusted&&!e.isComposing&&!composing&&!e.defaultPrevented&&!e.altKey&&!e.metaKey&&!e.shiftKey&&!state?.isHelper){
   if(e.ctrlKey&&e.key.toLowerCase()==='k'&&state?.settings.globalSearch){
    e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)rpc('OPEN_MANAGER',{search:true}).catch(()=>{});return;
   }
   if(e.key==='Enter'&&!e.ctrlKey&&!e.repeat&&state?.settings.localDrafts&&e.target===CQPage({cmd:'uiAnchor'}).editor){
    const before=inspect();
    if(before.ready&&before.account&&!before.accountConflict&&clean(before.text)){
     const key=target(before).id;
     flushDraft();
     let left=40;
     setTimeout(function verify(){
      if(disposed||!state?.settings.localDrafts)return;
      const after=inspect(),u=after.lastUser;
      if(after.account!==before.account||after.accountConflict||target(after).id!==key)return;
      if(after.ready&&!clean(after.text)&&u?.id&&u.id!==before.lastUser?.id&&(u.textCandidates||[u.text]).some(t=>clean(t)===clean(before.text))){
       rpc('LOCAL_DRAFT',{key,account:before.account,sentText:before.text,text:''}).catch(()=>{});
      }else if(--left)setTimeout(verify,250);
     },250);
    }
   }
  }
  const shortcut=state?.settings?.shortcut||'Tab';
  const key=e.key.length===1?e.key.toUpperCase():e.key;
  const matches=[e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',key].filter(Boolean).join('+')===shortcut&&!e.getModifierState?.('AltGraph');
  if(!matches||e.metaKey||e.defaultPrevented||e.isComposing||composing||state?.isHelper)return;
  if(capturedTab&&e.repeat){e.preventDefault();e.stopImmediatePropagation();return;}
  const editor=e.target?.closest?.(EDITOR),anchor=globalThis.CQPage({cmd:'uiAnchor'});if(!editor||!anchor?.form||anchor.editor!==editor||editor.closest('[data-cq-reservation]')||nativeTabContext(editor))return;
  const suggestion=editor.querySelector('.ProseMirror-widget[data-cumberbatch][contenteditable="false"] > .cumberbatch-content');
  const previous=pendingSuggestion;
  if(!e.repeat)pendingSuggestion=null;
  if(suggestion){
   if(e.key!=='Tab'){e.preventDefault();e.stopImmediatePropagation();notify('Acepta primero la sugerencia con Tab.');return;}
   if(e.repeat||saving||!e.isTrusted||document.querySelector('[data-cq-reservation]'))return;
   const text=suggestionText(editor,suggestion),before=inspect(),id=target(before).id;
   if(!text||!before.ready||before.attachments.count||before.oldUserscript)return;
   if(previous?.editor!==editor||previous.text!==text||previous.id!==id){
    pendingSuggestion={editor,text,id};
    return;
   }
   e.preventDefault();e.stopImmediatePropagation();capturedTab=true;
   // Insert at a collapsed caret. Never select or replace the existing draft.
   window.getSelection().collapse(suggestion.parentElement.parentElement,0);
   document.execCommand('insertText',false,text);
   setTimeout(()=>{
    const fresh=inspect();
    if(editor.isConnected&&CQPage({cmd:'uiAnchor'}).editor===editor&&fresh.ready&&
       target(fresh).id===id&&fresh.text===text&&!fresh.attachments.count&&!fresh.attachments.unsupported&&!saving)
     enqueue(fresh,{id,text});
    else notify('No se pudo confirmar la sugerencia. Revisa el borrador antes de encolar.');
   },50);
   return;
  }
  const snap=inspect();if(!snap.ready||(!clean(snap.text)&&!snap.attachments.count&&!snap.attachments.unsupported))return;
  // Recognized annotation pills use a verified popover capture. Unknown
  // contexts keep native keyboard navigation and never start a partial capture.
  if(snap.attachments.annotationError&&!snap.attachments.annotationCaptureAvailable){if(!e.repeat)notify(snap.attachments.annotationError);return;}
  e.preventDefault();e.stopImmediatePropagation();capturedTab=true;if(!e.repeat)enqueue(snap);
 },true);
 listen(document,'keyup',e=>{if(e.key==='Tab'||e.key==='Enter'||e.key.toLowerCase()==='q')capturedTab=false;},true);
 listen(window,'blur',()=>{capturedTab=false;pendingSuggestion=null;});
 function flushDraft(){
  clearTimeout(draftTimer);const entry=pendingDraft;pendingDraft=null;
  if(entry&&state?.settings.localDrafts&&!disposed)rpc('LOCAL_DRAFT',entry).catch(()=>{});
 }
 listen(document,'input',e=>{
  if(pendingSuggestion?.editor===e.target)pendingSuggestion=null;
  if(!state?.settings.localDrafts||!e.isTrusted||e.isComposing||saving||state.isHelper||document.querySelector('[data-cq-reservation]'))return;
  const anchor=CQPage({cmd:'uiAnchor'});
  if(!anchor.editor||anchor.editor!==e.target||anchor.tabBlocked)return;
  const snap=inspect();if(!snap.ready||snap.accountConflict||!snap.account)return;
  const t=target(snap);
  if(pendingDraft&&pendingDraft.key!==t.id)flushDraft();
  pendingDraft={account:snap.account,key:t.id,text:snap.text,title:t.title};clearTimeout(draftTimer);draftTimer=setTimeout(flushDraft,600);
 },true);
 listen(window,'pagehide',flushDraft);
 listen(window,'blur',flushDraft);
 listen(document,'visibilitychange',()=>{if(document.hidden)flushDraft();});
 listen(document,'compositionstart',()=>{composing=true;},true);
 listen(document,'compositionend',()=>{composing=false;},true);
 function captureFiles(e){
  if(state?.isHelper||document.querySelector('[data-cq-reservation]')||e.composedPath().includes(host))return;
  let files=[];
  // The native picker may be rendered in a portal, outside the composer form.
  if(e.type==='change'&&e.target?.matches?.('input[type="file"]'))files=[...(e.target.files||[])];
  else if(e.type==='paste'&&e.target?.closest?.(EDITOR))files=[...(e.clipboardData?.files||[])];
  else if(e.type==='drop')files=[...(e.dataTransfer?.files||[])];
  if(!files.length||!inspect().ready)return;
  const key=target().id,a=nativeCaptured(key);
  for(const f of files)if(!a.includes(f))a.push(f);
  // Observe only: no cancellation, synthetic replacement, picker or extra attachment UI.
  seenCards.set(key,{...seenCards.get(key),capturedAt:Date.now()});scheduleHeartbeat();
 }
 for(const name of ['change','paste','drop'])listen(document,name,captureFiles,true);
 listen(document,'click',e=>{
  const b=e.target?.closest?.('button');
  if(b?.closest(FORM)&&/^(stop|stop generating|detener|detener generación)$/i.test(b.getAttribute('aria-label')||'')){
   const id=inspect().pathId;if(id)rpc('MANUAL_STOP',{conversationId:id}).catch(()=>{});
  }
 },true);
 let lastReport='';
 async function heartbeat(force=false){
  if(disposed)return;
  // State invalidations are best-effort. Recover from a missed notification on
  // navigation/visibility and on the existing five-second heartbeat.
  if(force||!state){await refresh();if(disposed||!state)return;}
  if(!host&&!state.jobs.length&&!nativeFiles.size&&!Object.values(state.conversations||{}).some(c=>c.waiting))return;
  const snap=inspect(),t=target(snap);
  for(const [id,drafts] of uiDrafts)if(id!==t.id&&!drafts.size)uiDrafts.delete(id);
  for(const [id,card] of seenCards)if(id!==t.id&&!nativeFiles.has(id)&&!card.capturedAt)seenCards.delete(id);
  const seen=seenCards.get(t.id)||{};
  if(snap.attachments.count)seenCards.set(t.id,{...seen,hadCards:true});
  else if(seen.hadCards&&!saving&&Date.now()-(seen.capturedAt||0)>1500){nativeFiles.delete(t.id);seenCards.delete(t.id);}
  if(!state.jobs.length&&!Object.values(state.conversations||{}).some(c=>c.waiting)&&!host)return;
  const sidebar=globalThis.CQPage({cmd:'sidebar'});
  const report=JSON.stringify([snap.pathId,snap.state,snap.lastUser?.id||null,snap.finalId||null,location.pathname,state.isHelper,sidebar]);
  if(force||report!==lastReport){lastReport=report;await rpc('REPORT',{pathId:snap.pathId,state:snap.state,sidebar}).catch(()=>{});}
  if(!disposed&&!force)render(snap);
 }
 function scheduleHeartbeat(){if(disposed||heartbeatTimer)return;heartbeatTimer=setTimeout(()=>{heartbeatTimer=null;heartbeat().catch(()=>{});},120);}
 function start(){
  heartbeat(true).catch(()=>{});
  const receiptSelector='[data-user-message-bubble="true"],[data-message-author-role="user"],[data-chatgpt-search-unit-key$=":user"]';
  const completionSelector='[data-talvt-turn-state],[data-final-response]';
  observer=new MutationObserver(records=>{
   if(document.hidden&&state&&!state.jobs.length&&!nativeFiles.size&&!Object.values(state.conversations).some(c=>c.waiting))return;
   if(records.some(r=>{
    // React may remove only our sibling panel while keeping the same form.
    if(host&&[...r.removedNodes].some(n=>n===host||n.contains?.(host)))return true;
    if(r.target===host||r.target===toast||host?.contains(r.target))return false;
    const changed=r.target?.nodeType===1?r.target:r.target?.parentElement;
    if(changed?.closest?.(FORM+',.typing-indicator,.typing-bubble,[data-orbit-profile-identity],[data-orbit-profile-trigger],[data-orbit-thread-only],.reply-chain-panel,[data-role="messages-scroll"],[data-role="reply-chain-scroll"]'))return true;
    // Receipt changes matter independently of the composer. Ignore streaming assistant text.
    if(state?.jobs?.length&&(changed?.closest?.(receiptSelector)||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.(receiptSelector)||n.querySelector?.(receiptSelector)))))return true;
    // Only react to completion markers or insertion/removal, not token streaming.
    if(r.type==='attributes'&&r.target?.matches?.(completionSelector)&&['data-talvt-turn-state','data-final-response','hidden','aria-hidden','data-chatgpt-search-message-ids'].includes(r.attributeName))return true;
    if(r.type==='attributes'&&['hidden','aria-hidden'].includes(r.attributeName)&&r.target?.querySelector?.(completionSelector))return true;
    if(r.type==='childList'&&[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.(completionSelector)||n.querySelector?.(completionSelector))))return true;
    if(r.type==='attributes'&&r.target?.querySelector?.(FORM))return true;
    return [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches?.(FORM)||n.querySelector?.(FORM)));
   }))scheduleHeartbeat();
  });
  observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','disabled','aria-disabled','data-map-composer-conversation','data-above-composer-conversation-id','hidden','aria-hidden','inert','class','style','data-visible','data-active','data-message-id','data-chatgpt-search-message-ids','data-chatgpt-search-unit-key','data-talvt-turn-state','data-final-response','data-accepted-prompt-id']});
  let idleChecks=0;
  interval=setInterval(()=>{
   if(document.hidden&&state&&!state.jobs.length&&!nativeFiles.size&&!Object.values(state.conversations).some(c=>c.waiting))return;
   if(!state?.jobs?.length&&!nativeFiles.size&&!Object.values(state?.conversations||{}).some(c=>c.waiting)&&++idleChecks%6)return;
   heartbeat(true).catch(()=>{});
  },5000);
  for(const name of ['pageshow','online','popstate'])listen(window,name,()=>heartbeat(true).catch(()=>{}));
  listen(document,'visibilitychange',()=>heartbeat(true).catch(()=>{}));
 }
 if(document.readyState==='loading')listen(document,'DOMContentLoaded',start,{once:true});else start();
})();
