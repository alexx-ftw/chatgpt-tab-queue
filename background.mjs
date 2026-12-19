import {resumeFlow,exhausted,gate} from './core/run.mjs';
import {resolveReply} from './core/plans.mjs';
import {draftList,newer,published,timedStats} from './core/assist.mjs';
import {conflicts,version,reviewAction,reversible,validUndo,restoreChange} from './core/review.mjs';
import {mergePlan,applyMerge,profile} from './core/control.mjs';
import {studioRequest,chainInfo} from './core/flows.mjs';
import {watchQueue,active} from './core/watch.mjs';
import {exportBackup,recoverOne} from './core/backup.mjs';
import {uiEditOwner} from './core/editing.mjs';
import './core/adapter.js';
import './core/frame-page.js';
import {createSurfaceIO,surfaceForSender} from './core/surfaces.mjs';
import * as store from './core/db.mjs';
import {batch} from './core/workflows.mjs';
import {addJob,targetFromURL,recoverAfterRestart,recoverAfterUpdate,migrateState} from './core/model.mjs';
import {createCoordinator} from './core/coordinator.mjs';
import {createPageRPC} from './core/page-rpc.mjs';
import {createNativeUpdates,reattachPages} from './core/native-updates.mjs';
import {collectDiagnostics} from './core/diagnostics.mjs';
const CHANNEL='cq2',reports=new Map(),captures=new Map(),uiActivity=new Map();let bootPromise,timer,activeHandlers=0;
const updates=createNativeUpdates({runtime:chrome.runtime,getState:store.getState,
 isBusy:()=>activeHandlers>0||[...captures.values()].some(t=>t.expires>Date.now())||[...uiActivity.values()].some(t=>t>Date.now())});
const topPage=createPageRPC({execute:args=>chrome.scripting.executeScript(args),func:globalThis.CQPage});
const surfaces=createSurfaceIO({api:chrome,page:topPage,frameFunc:globalThis.CQFrame});
const {page,listTabs}=surfaces;
const metrics={cycles:0,ms:0,started:Date.now()},seen=new Map();
let busy=false,stalled=[],backupTask=Promise.resolve(),savedKey='';
function snapshot(s){
 if(!s.settings.snapshots||!s.jobs.length||s.jobs.some(j=>j.status!=='queued')||Object.values(s.conversations).some(c=>c.editPause))return;
 const key=JSON.stringify([s.settings,s.jobs.map(j=>[j.id,j.editRevision,j.notBefore,j.conversationId,j.status,j.files.map(f=>f.id)])]);
 if(key===savedKey)return;
 savedKey=key;
 backupTask=backupTask.then(async()=>{
  const data=await exportBackup(true);
  if(!data.state.jobs.length||!data.state.settings.snapshots)return;
  const {queueRecovery,queueEarlier=[]}=await chrome.storage.local.get(['queueRecovery','queueEarlier']);
  const older=[queueRecovery,...queueEarlier].filter(x=>x&&x.createdAt!==data.createdAt).slice(0,2);
  await chrome.storage.local.set({queueRecovery:data,queueEarlier:older,recoveryIndex:[data,...older].map(x=>x.createdAt),recoveryStatus:new Date().toLocaleString('es-ES')+' · '+data.state.jobs.length+' pendientes'});
 }).catch(async e=>{savedKey='';await chrome.storage.local.set({recoveryStatus:e.message}).catch(()=>{});});
}
async function periodic(){
 const s=await store.getState();
 snapshot(s);
 if(!seen.size&&chrome.storage.session){
  const existing=(await chrome.storage.session.get('queueWatch')).queueWatch||[];
  for(const [id,value] of existing)seen.set(id,value);
 }
 const items=watchQueue(s,Date.now(),seen);
 stalled=items.map(x=>x.cid);
 for(const {cid,entry} of items){
  if(entry.checked)continue;
  try{
  const h=s.helpers[cid];
  if(s.settings.recovery&&h&&!h.jobId&&!h.configuring){
   if(Number.isInteger(h.tabId)){
    const attached=await reattachPages(chrome,h.tabId);
    if(!attached.length||attached.some(x=>x.status==='rejected'))continue;
   }
   await coordinator.change(state=>{
    const helper=state.helpers[cid],c=state.conversations[cid];
    if(!c||state.paused||c.paused||c.waiting||helper?.tabId!==h.tabId||helper.jobId||helper.configuring||state.jobs.find(j=>j.conversationId===cid)?.id!==entry.id)return;
    delete state.helpers[cid];c.reason='Comprobando de nuevo el editor tras tres minutos de espera.';
   });
  }
  if(s.settings.notifications&&chrome.notifications)queueNotice(cid,true);
  entry.checked=true;
  }catch{entry.checked=false;}
 }
 if(chrome.storage.session)await chrome.storage.session.set({queueWatch:[...seen]});
}
async function publicState(tabId){
 const s=await store.getState(),helpers=s.helpers||{};
 s.settings.localDrafts=(await chrome.storage.local.get('draftsEnabled')).draftsEnabled===true;
 for(const c of Object.values(s.conversations)){delete c.account;if(c.waiting)delete c.waiting.account;}
 const undo=validUndo(s,Date.now())?{label:s.undoChange.label,token:s.undoChange.token,expires:s.undoChange.expires}:null;
 delete s.undoChange;s.undo=undo;
 const warnings=new Set();
 if(s.settings.contradictions)for(const cid of new Set(s.jobs.map(j=>j.conversationId)))
  for(const id of conflicts(s.jobs.filter(j=>j.conversationId===cid)))warnings.add(id);
 for(const j of s.jobs){delete j.account;j.versionCount=j.versions?.length||0;delete j.versions;if(warnings.has(j.id))j.conflict=true;}
 return {...s,metrics,stalled,removals:undefined,conversations:Object.fromEntries(Object.entries(s.conversations).map(([id,{editPause,editReceipts,...c}])=>[id,{...c,waiting:c.waiting?{...c.waiting,chain:chainInfo(c.waiting),flow:undefined,recurrence:undefined}:null,editing:editPause?.sessions.length||0,editResume:editPause?editPause.resume!==false:null}])),jobs:s.jobs.map(({doc,attempt,flow,recurrence,...j})=>({...j,chain:chainInfo({flow,recurrence}),text:j.text.slice(0,40000),truncated:j.text.length>40000,attempt:attempt?{stage:attempt.stage,progress:attempt.progress}:null})),
   helpers:Object.fromEntries(Object.entries(helpers).map(([cid,h])=>[cid,{tabId:h.tabId,conversationId:cid}])),helper:null,
   draftBackups:Object.fromEntries(Object.entries(s.draftBackups||{}).map(([token,d])=>[token,{token,conversationId:d.conversationId,createdAt:d.createdAt,active:s.jobs.some(j=>j.attempt?.token===token&&['preparing','submitting'].includes(j.status))}])),
   isHelper:false};
}
const notified=new Set(),pendingNotices=new Map();let noticeTimer;
function queueNotice(cid,review){
 pendingNotices.set(cid,review||pendingNotices.get(cid)||false);
 if(noticeTimer)return;
 noticeTimer=setTimeout(async()=>{
  noticeTimer=null;
  const total=pendingNotices.size,attention=[...pendingNotices.values()].filter(Boolean).length;
  const id=total===1?[...pendingNotices.keys()][0]:null;
  pendingNotices.clear();
  const state=await store.getState().catch(()=>null);
  if(!state?.settings.notifications)return;
  const c=id&&state.conversations[id],options={type:'basic',title:'ChatGPT Queue',iconUrl:chrome.runtime.getURL('icons/128.png'),
   message:[attention?attention+' para revisar':'',total>attention?(total-attention)+' completadas':''].filter(Boolean).join(' · ')};
  if(c&&!c.isNew&&c.kind!=='dot'){
   const action=c.paused?'resume':'pause';
   const buttons=[{title:'Abrir chat'},{title:c.paused?'Reanudar':'Pausar'}];
   try{await chrome.notifications.create('cq-'+action+'-'+id,{...options,buttons});return;}catch{}
  }
  await chrome.notifications.create('queue-summary',options).catch(()=>{});
 },1500);
}
chrome.notifications?.onButtonClicked?.addListener((key,index)=>{
 const match=/^cq-(resume|pause)-([a-f0-9-]{20,64})$/i.exec(key);
 if(!match)return;
 const [,action,id]=match;
 const manager=()=>chrome.tabs.create({url:chrome.runtime.getURL('ui/manager.html')});
 (async()=>{
  const s=await store.getState(),c=s.conversations[id];
  if(!s.settings.notifications||!c||targetFromURL(c.url).id!==id)return;
  if(index===0)return chrome.tabs.create({url:c.url});
  if(index!==1)return;
  if(action==='pause')return coordinator.pause(id);
  await coordinator.change(state=>{
   const lane=state.conversations[id];
   if(!lane?.paused||state.paused||lane.reason!=='Pausa manual'||lane.interrupted||lane.question||lane.editPause||
     exhausted(lane.waiting?.flow,Date.now())||state.jobs.some(j=>j.conversationId===id&&(j.status!=='queued'||j.expiresAt<=Date.now()||exhausted(j.flow,Date.now()))))throw Error('Requiere revisión');
   lane.paused=false;lane.reason='';lane.nextCheckAt=0;
  });
  schedule();
 })().catch(manager).finally(()=>chrome.notifications.clear(key));
});
async function notifyActivity(s){
 if(!s.settings.notifications||!chrome.notifications)return;
 for(const [cid,c] of Object.entries(s.conversations)){
  const jobs=s.jobs.filter(j=>j.conversationId===cid);
  const review=jobs.find(j=>['error','uncertain'].includes(j.status));
  const finished=!jobs.length&&!c.waiting&&c.completedAt;
  const stamp=review?s.failures?.find(e=>e.id===review.id)?.at:c.question?c.reviewAt:finished;
  if(!stamp||stamp<=s.settings.notificationsSince||Date.now()-stamp>60000)continue;
  const key=cid+':'+stamp;
  if(notified.has(key))continue;
  notified.add(key);
  if(notified.size>200)notified.delete(notified.values().next().value);
  queueNotice(cid,!!review||c.interrupted||!!c.question);
 }
}
let peak=0,lastBar='';
async function progress(s){
 const total=s.jobs.length+Object.values(s.conversations).filter(c=>c.waiting).length;
 peak=Math.max(peak,total);
 const key=total+'-'+peak+'-'+s.paused;
 if(key===lastBar)return;lastBar=key;
 if(!total){peak=0;await chrome.action.setIcon({path:{16:'icons/16.png',32:'icons/32.png',48:'icons/48.png',128:'icons/128.png'}});return;}
 const canvas=new OffscreenCanvas(48,48),ctx=canvas.getContext('2d');
 const icon=await createImageBitmap(await(await fetch(chrome.runtime.getURL('icons/48.png'))).blob());
 try{
  ctx.drawImage(icon,0,0,48,48);ctx.fillStyle='#153e38';ctx.fillRect(2,1,44,7);
  ctx.fillStyle=s.paused?'#ffc664':'#79ffd1';ctx.fillRect(2,1,Math.round(44*(1-total/peak)),7);
  if(lastBar===key)await chrome.action.setIcon({imageData:ctx.getImageData(0,0,48,48)});
 }finally{icon.close();}
}
async function changed(){
 const s=await store.getState();busy=active(s,Date.now());progress(s).catch(()=>{});snapshot(s);notifyActivity(s).catch(()=>{});await chrome.action.setBadgeText({text:s.jobs.length?String(s.jobs.length):''});
 await chrome.action.setBadgeBackgroundColor({color:s.paused?'#b87528':'#22695c'});
 // Only invalidate; do not broadcast the contents of every queued message to every tab.
 for(const t of await listTabs())chrome.tabs.sendMessage(t.id,{channel:CHANNEL,type:'STATE_CHANGED'}).catch(()=>{});
 chrome.runtime.sendMessage({channel:CHANNEL,type:'STATE_CHANGED'}).catch(()=>{});
}
const wakeups=new Map();
function wakeAt(id,deadline){
 const prev=wakeups.get(id);
 if(prev?.deadline===deadline)return;
 if(prev)clearTimeout(prev.timer);
 const timer=setTimeout(()=>{wakeups.delete(id);schedule();},Math.max(0,deadline-Date.now()));
 wakeups.set(id,{deadline,timer});
}
const io={...surfaces,wakeAt,now:()=>Date.now(),changed,canStart:()=>!updates.pending,
 captureActive:cid=>[...captures.values()].some(t=>t.expires>Date.now()&&t.conversationId===cid),
 busyHint:id=>[...reports.values()].some(r=>r.at>Date.now()-9000&&((r.pathId===id&&r.state==='busy')||r.sidebar?.some(x=>x.id===id&&x.working)))
};
const coordinator=createCoordinator({store,io});
let saves=Promise.resolve();
async function identifiedAccount(){
   const tabs=(await listTabs()).filter(t=>!t.discarded&&!t.frozen);
   const ids=await Promise.all(tabs.map(async t=>{
    const x=await page(t.id,{cmd:'inspect'}).catch(()=>null);
    return x&&!x.accountConflict&&x.account;
   }));
   if(!ids[0]||ids.some(x=>x!==ids[0]))throw Error('Abre ChatGPT con una única cuenta identificable para recuperar borradores.');
   return ids[0];
}
function drafts(fn,enabled){
 const task=saves.then(async()=>{
  const {localDrafts=[],draftsEnabled=false}=await chrome.storage.local.get(['localDrafts','draftsEnabled']);
  if(typeof enabled==='boolean'){
   await chrome.storage.local.set({draftsEnabled:enabled,localDrafts:enabled&&draftsEnabled?draftList(localDrafts,Date.now()):[]});
   return [];
  }
  if(!draftsEnabled)return [];
  const list=draftList(localDrafts,Date.now());
  const next=await fn(list);
  if(next!==list||list.length!==localDrafts.length)await chrome.storage.local.set({localDrafts:next});
  return next;
 });
 saves=task.catch(()=>{});return task;
}
async function checkChannel(){
 const manifest=chrome.runtime.getManifest();
 if(!await chrome.permissions.contains({origins:manifest.optional_host_permissions}))return;
 let status={at:Date.now()};
 try{
  const feed='https://github.com/alexx-ftw/chatgpt-tab-queue/releases/latest/download/updates.xml';
  if(manifest.update_url&&manifest.update_url!==feed)throw Error('Canal no reconocido');
  const response=await fetch(feed,{credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)});
  if(!response.ok||!['github.com','release-assets.githubusercontent.com'].includes(new URL(response.url).hostname))throw Error();
  status.version=published(await response.text(),chrome.runtime.id);
  if(newer(status.version,manifest.version)){
   const r=await chrome.runtime.requestUpdateCheck().catch(()=>({status:'unknown'}));
   status.native=r.status;
   const {channel}=await chrome.storage.local.get('channel');
   if(channel?.notified===status.version)status.notified=status.version;
   else if((await store.getState()).settings.notifications&&chrome.notifications){
    await chrome.notifications.create('cq-release',{type:'basic',title:'ChatGPT Queue',iconUrl:chrome.runtime.getURL('icons/128.png'),message:'Disponible la versión '+status.version+'. El navegador gestiona la instalación.'});
    status.notified=status.version;
   }
  }
 }catch{status.error=true;}
 if((await store.getState()).settings.channel)await chrome.storage.local.set({channel:status});
}
async function boot(){
 if(!bootPromise)bootPromise=(async()=>{
  await store.changeState(migrateState);
  if(!await chrome.alarms.get('cq-monitor'))await chrome.alarms.create('cq-monitor',{periodInMinutes:5});
  if(!await chrome.alarms.get('cq-channel'))await chrome.alarms.create('cq-channel',{periodInMinutes:360});
  await chrome.alarms.create('cq-check',{periodInMinutes:0.5});
 })();return bootPromise;
}
function schedule(){if(timer)return;timer=setTimeout(async()=>{timer=null;try{
 for(const [id,expires] of uiActivity)if(expires<Date.now())uiActivity.delete(id);
 await boot();await coordinator.reconcileUIEdits(chrome.runtime);const t=performance.now();await coordinator.tick();metrics.cycles++;metrics.ms+=performance.now()-t;busy=active(await store.getState(),Date.now());await updates.applyWhenSafe();}catch(e){console.warn('[ChatGPT Queue]',e.message);}},80);}
function senderInfo(sender){
 if(sender.id!==chrome.runtime.id)throw Error('Remitente no autorizado.');
 const own=String(sender.url||'').startsWith(chrome.runtime.getURL(''));
 if(own)return {ui:true,owner:'extension-ui',tabId:sender.tab?.id};
 let origin;try{origin=new URL(sender.url||sender.tab?.url).origin;}catch{}
 if(origin!=='https://chatgpt.com'||sender.frameId!==0||!Number.isInteger(sender.tab?.id))throw Error('Solo se admiten la página de ChatGPT y la interfaz de esta extensión.');
 return {ui:false,tabId:sender.tab.id,owner:`tab:${sender.tab.id}:${sender.documentId||'main'}`};
}
const base64=bytes=>{let s='';const a=new Uint8Array(bytes);for(let at=0;at<a.length;at+=8192)s+=String.fromCharCode(...a.subarray(at,at+8192));return btoa(s);};
async function handle(m,sender){
 const who=senderInfo(sender);await boot();
 switch(m.type){
  case 'LOCAL_DRAFT':{
   if(who.ui||typeof m.text!=='string'||m.text.length>100000||typeof m.key!=='string'||m.key.length>250)throw Error('Borrador no compatible.');
   if(typeof m.account!=='string'||!m.account)return false;
   const scope=await store.checksum(new TextEncoder().encode(m.account));
   await drafts(list=>{
    const entry={scope,key:scope+'-'+who.tabId+'-'+m.key,text:m.text,title:String(m.title||'Chat').slice(0,200),at:Date.now()};
    if(m.sentText&&list.find(d=>d.key===entry.key)?.text!==m.sentText)return list;
    return draftList(list,entry.at,entry);
   });return true;
  }
  case 'DRAFT_LIST':{
   if(!who.ui)throw Error('Abre el gestor.');
   if(!(await chrome.storage.local.get('draftsEnabled')).draftsEnabled)return [];
   const scope=await store.checksum(new TextEncoder().encode(await identifiedAccount()));
   return (await drafts(list=>m.clear||m.remove?list.filter(d=>d.scope!==scope||!m.clear&&(d.key!==m.remove||d.at!==m.at)):list)).filter(d=>d.scope===scope);
  }
  case 'DRAFT_OPT':{
   if(!who.ui)throw Error('Abre el gestor.');
   await drafts(null,m.enabled===true);await changed();return true;
  }
  case 'CHANNEL_OPT':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{s.settings.channel=m.enabled===true;});
   if(m.enabled)await checkChannel();else await chrome.storage.local.remove('channel');
   return true;
  }
  case 'STATS':{
   if(!who.ui)throw Error('Abre el gestor.');
   const s=await store.getState();
   return {timings:timedStats(s.history),compat:(await chrome.storage.local.get('compatSummary')).compatSummary};
  }
  case 'CONTINUE_FLOW':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{
    const c=s.conversations[m.cid],flow=c?.waiting?.flow||s.jobs.find(j=>j.conversationId===m.cid)?.flow;
    if(!flow||flow.id!==m.id||flow.step!==m.step||exhausted(flow,Date.now())&&!m.renew)throw Error('Actualiza el diagnóstico y revisa los límites.');
    resumeFlow(s,flow.id,Date.now());
   });schedule();return true;
  }
  case 'REVIEW':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>m.action==='undo'?restoreChange(s,m.token,Date.now()):reviewAction(s,m,Date.now()));schedule();return true;
  }
  case 'VERSIONS':{
   if(!who.ui)throw Error('Abre el gestor.');
   return (await store.getState()).jobs.find(j=>j.id===m.id)?.versions||[];
  }
  case 'PREVIEW':
  case 'SOURCE_REPLY':{
   if(!who.ui)throw Error('Abre el gestor.');
   const s=await store.getState(),c=s.conversations[m.cid];
   const j=m.type==='PREVIEW'?s.jobs.find(x=>x.id===m.id&&x.conversationId===m.cid):null;
   if(m.type==='PREVIEW'&&!j)throw Error('El mensaje ya no está pendiente.');
   const preview=text=>{
    const now=Date.now(),ahead=s.jobs.filter(x=>x.conversationId===m.cid).indexOf(j);
    const reason=j.status!=='queued'?j.reason||j.status:s.paused?'Pausa global':c.paused?c.reason||'Chat en pausa':c.waiting?'Esperando respuesta':ahead?ahead+' por delante':j.expiresAt&&j.expiresAt<=now?'Caducado':gate(j,c,now)||(j.notBefore>now?'Programado para '+new Date(j.notBefore).toLocaleString():j.after?'Espera una dependencia':j.grace?'Cuenta atrás':c.reason||'Pendiente de verificar el editor');
    return {text,reason,files:j.files,model:j.model};
   };
   if(j&&!j.link)return preview(j.text);
   if(!c||c.isNew||c.kind==='dot'||c.waiting)throw Error('Espera a que termine el chat de origen.');
   const tabs=(await listTabs()).filter(t=>!t.discarded&&!t.frozen&&t.url?.split(/[?#]/)[0]===c.url);
   if(tabs.length!==1)throw Error('Abre una única pestaña del chat de origen.');
   const read=()=>page(tabs[0].id,{cmd:'inspect',conversationId:c.id,account:c.account});
   const a=await read();
   const ok=x=>x?.ready&&x.state==='idle'&&x.pathId===c.id&&!x.blocked&&!x.interrupted&&x.finalId&&x.lastUser?.id&&!x.accountConflict&&(!c.account||c.account===x.account)&&(!c.strictAccount||x.account);
   if(!ok(a))throw Error('No se pudo verificar el último turno.');
   const reply=await page(tabs[0].id,{cmd:'readReply',account:a.account,conversationId:c.id,beforeUser:a.lastUser.id,finalId:a.finalId});
   const b=await read();
   if(!ok(b)||b.account!==a.account||b.lastUser.id!==a.lastUser.id||b.finalId!==a.finalId||!reply?.text||reply.id!==a.finalId)throw Error('La respuesta cambió o no es legible.');
   return j?preview(resolveReply(j,c,b,reply)):reply.text;
  }
  case 'STEER':{
   if(who.ui||updates.pending)throw Error('Abre el chat para redirigir una respuesta.');
   await coordinator.steer(m.id,who.tabId);schedule();return true;
  }
  case 'PROFILE':{
   if(!who.ui)throw Error('Abre Todas las colas.');
   await coordinator.change(s=>profile(s,m));schedule();return true;
  }
  case 'MERGE':{
   if(!who.ui)throw Error('Abre Todas las colas.');
   if(!m.preview)return mergePlan(await store.getState(),m.ids,m.hybrid);
   const {result}=await coordinator.change(s=>reversible(s,s.jobs.filter(j=>m.ids.includes(j.id)).map(j=>j.conversationId),'Fusión',()=>applyMerge(s,m),Date.now()));schedule();return result;
  }
  case 'STUDIO':{
   if(!who.ui)throw Error('Abre el gestor.');
   const {result}=await coordinator.change(s=>studioRequest(s,m,Date.now()));
   if(m.at>Date.now())await chrome.alarms.create('queue-planned-'+crypto.randomUUID(),{when:m.at}).catch(()=>{});
   schedule();return result;
  }
  case 'RECOVER_ONE':{
   if(!who.ui)throw Error('Abre el gestor.');
   const {queueRecovery,queueEarlier=[]}=await chrome.storage.local.get(['queueRecovery','queueEarlier']);
   const data=[queueRecovery,...queueEarlier].find(x=>x&&x.createdAt===m.at);
   if(!data)throw Error('La copia ya no está disponible.');
   return recoverOne(data,m.id,coordinator.change);
  }
  case 'SNAPSHOTS':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{s.settings.snapshots=m.enabled===true;});
   if(!m.enabled){await backupTask;savedKey='';await chrome.storage.local.remove(['queueRecovery','recoveryStatus','queueEarlier','recoveryIndex']);}
   return true;
  }
  case 'PING':return {version:chrome.runtime.getManifest().version};
  case 'CAPTURE_BEGIN':{
   if(updates.pending)throw Error('Actualizando la extensión. Tu borrador no se ha tocado; vuelve a pulsar Tab en un momento.');
   const cid=m.annotationConversationId||null;
   if(cid){
    if(who.ui)throw Error('Encola desde el cuadro de ChatGPT.');
    const tab=await chrome.tabs.get(who.tabId),target=targetFromURL(tab.url,cid);
    if(target.id!==cid||target.isNew)throw Error('El chat cambió antes de capturar las anotaciones.');
    if(io.captureActive(cid))throw Error('Ya se está guardando una anotación en esta conversación.');
   }
   const lease={expires:Date.now()+300000,conversationId:cid};captures.set(who.owner,lease);
   // Serialize against markSubmitting: an already dispatched click must finish
   // before an annotation capture can detach any native context.
   try{if(cid){const result=await store.inspectState(s=>s.jobs.some(j=>j.conversationId===cid&&j.status==='submitting'));if(result)throw Error('Hay un envío en curso. El borrador se conserva; vuelve a encolar al terminar su confirmación.');}}
   catch(e){if(captures.get(who.owner)===lease)captures.delete(who.owner);throw e;}
   return true;
  }
  case 'CAPTURE_END':captures.delete(who.owner);schedule();return true;
  case 'UI_ACTIVITY':if(who.ui){const key=sender.documentId||who.owner;if(m.editing)uiActivity.set(key,Date.now()+20000);else uiActivity.delete(key);}return true;
  case 'UPDATE_INFO':return {channel:(await chrome.storage.local.get('channel')).channel,last:(await chrome.storage.local.get('lastUpdateCheck')).lastUpdateCheck,version:chrome.runtime.getManifest().version,pending:updates.pending,url:chrome.runtime.getManifest().update_url||null};
  case 'CHECK_UPDATE':if(!who.ui)throw Error('Abre la vista de la extensión.');{
    const r=await chrome.runtime.requestUpdateCheck();
    await chrome.storage.local.set({lastUpdateCheck:{at:Date.now(),status:r.status,version:r.version||''}});return r;
   }
  case 'HELLO':case 'GET_STATE':return publicState(who.tabId);
  case 'REPORT':if(!who.ui){reports.set(who.tabId,{pathId:m.pathId,state:m.state,sidebar:Array.isArray(m.sidebar)?m.sidebar.slice(0,300):[],at:Date.now()});schedule();}return true;
  case 'CAPTURE':if(who.ui)throw Error('Abre ChatGPT para encolar desde su cuadro.');return page(who.tabId,m.annotationCapture===true?{cmd:'captureAnnotated',expectedRoute:m.expectedRoute,expectedLocalId:m.expectedLocalId,sourceText:m.sourceText,annotationCount:m.annotationCount}:{cmd:'capture'});
  case 'ENQUEUE':{
   if(who.ui)throw Error('Encola desde el cuadro de ChatGPT.');
   const tab=await chrome.tabs.get(who.tabId),target=targetFromURL(tab.url,m.target?.id);
   if(target.id!==m.target?.id)throw Error('Has cambiado de conversación mientras se guardaba el mensaje.');
   if(target.kind==='dot'){const live=await page(who.tabId,{cmd:'inspect'});if(!live?.ready||live.pathId!==target.id)throw Error('El hilo del dot cambió. Tu borrador no se ha tocado.');}
   const files=[];for(const id of m.fileIds||[]){const f=await store.getFile(id);if(!f?.ready||f.owner!==who.owner)throw Error('No se ha guardado un archivo completo. No se ha vaciado el borrador.');files.push(f);}
   const {result:j}=await coordinator.change(s=>addJob(s,{account:m.account,anchor:m.anchor,requestId:m.requestId,target:{...target,localId:m.target.localId||null,title:m.target.title},text:m.text,doc:m.doc,files,sourceTabId:who.tabId,model:m.model,options:m.options||[],hold:true}));
   return {id:j.id};
  }
  case 'CLEAR_COMPOSER':{
   const state=await store.getState(),job=state.jobs.find(j=>j.id===m.jobId);
   if(who.ui||!job||job.sourceTabId!==who.tabId||job.status!=='held')throw Error('El mensaje se ha retirado o cambió. No se ha tocado el borrador.');
   return page(who.tabId,{cmd:m.annotationEntries?.length?'clearAnnotated':'clear',conversationId:job.conversationId,localId:state.conversations[job.conversationId]?.localId,expectText:job.text,expectDoc:job.doc,expectedFiles:m.nativeFiles||[],sourceText:m.sourceText,sourceDoc:m.sourceDoc,selectedTexts:m.selectedTexts,annotationEntries:m.annotationEntries});
  }
  case 'RELEASE':{
   const {result:r}=await coordinator.change(s=>{const j=s.jobs.find(j=>j.id===m.id);if(!j||j.sourceTabId!==who.tabId||j.status!=='held')throw Error('El mensaje ya no está en espera.');j.status='queued';return store.consolidate(s);});await coordinator.cleanup(r);schedule();return true;
  }
  case 'DIAGNOSTICS':{
   if(!who.ui)throw Error('Abre Todas las colas para obtener el diagnóstico.');
   return collectDiagnostics(await store.getState(),io,chrome.runtime.getManifest().version);
  }
  case 'GET_DRAFT_BACKUP':{
   if(!who.ui)throw Error('Recupera el borrador desde Todas las colas.');
   const s=await store.getState(),d=s.draftBackups?.[m.token];if(!d)throw Error('La copia ya se ha restaurado o eliminado.');
   if(!d.account||d.account!==await identifiedAccount())throw Error('No se pudo verificar la cuenta de esta copia.');
   return d.backup;
  }
  case 'DISMISS_DRAFT_BACKUP':{
   if(!who.ui)throw Error('Gestiona las copias desde Todas las colas.');
   return coordinator.change(s=>{if(s.jobs.some(j=>j.attempt?.token===m.token&&['preparing','submitting'].includes(j.status)))throw Error('Espera a que finalice el envío antes de eliminar esta copia.');if(s.draftBackups)delete s.draftBackups[m.token];});
  }
  case 'GET_JOB':{const s=await store.getState(),j=s.jobs.find(j=>j.id===m.id);if(!j)throw Error('El mensaje ya no está pendiente.');return {id:j.id,text:j.text,files:j.files,status:j.status};}
  case 'FILE_BEGIN':{
   const info=await navigator.storage?.estimate?.().catch(()=>null);
   if(info&&info.quota-info.usage<m.meta.size+65536)throw Error('Espacio local insuficiente para el adjunto.');
   return store.beginFile(m.meta,who.owner);
  }
  case 'FILE_PART':await store.writePart(m.id,m.index,m.data,who.owner);return true;
  case 'FILE_FINISH':return store.finishFile(m.id,who.owner);
  case 'FILE_DELETE':{
   const f=await store.getFile(m.id),s=await store.getState();if(!f)return true;
   if((f.owner!==who.owner&&!who.ui)||[...s.jobs,...(s.removals||[]).map(r=>r.job)].some(j=>j.files.some(x=>x.id===m.id)))throw Error('Ese archivo pertenece a un mensaje pendiente.');
   await store.deleteFile(m.id);return true;
  }
  case 'FILE_READ':{
   const s=await store.getState(),j=s.jobs.find(j=>j.id===m.jobId);
   if(!j||j.status!=='preparing'||j.attempt?.token!==m.token||j.attempt.tabId!==surfaceForSender(who.tabId,m.frameToken)||!j.files.some(f=>f.id===m.fileId)||s.paused||s.conversations[j.conversationId]?.paused)throw Error('Subida cancelada.');
   const expected=j.files.find(f=>f.id===m.fileId);
   if(expected.signature&&m.index===0&&(await store.getFile(m.fileId))?.signature!==expected.signature)throw Error('El adjunto cambió. Vuelve a añadirlo.');
   const bytes=await store.readPart(m.fileId,m.index);return bytes?base64(bytes):null;
  }
  case 'UPLOAD_RESULT':{
   const s=await store.getState(),j=s.jobs.find(j=>j.id===m.jobId);
   if(j?.attempt?.tabId!==surfaceForSender(who.tabId,m.frameToken)||j?.attempt?.token!==m.token)return false;
   await coordinator.uploadResult(j.id,m.token,m.error||null);schedule();return true;
  }
  case 'CLEAR_ALL':return coordinator.clear();
  case 'CLEAR_CHAT':return coordinator.clear(m.conversationId);
  case 'BATCH':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{
    if(typeof m.requestId!=='string'||!m.requestId||m.requestId.length>80)throw Error('Vuelve a abrir el gestor.');
    if(s.batchIds?.includes(m.requestId))return store.NO_CHANGE;
    const ids=s.jobs.filter(j=>m.ids.includes(j.id)).map(j=>j.conversationId);
    if(['copy','move'].includes(m.action))ids.push(m.destination);
    return reversible(s,ids,m.action==='remove'?'Retirada':'Lote',()=>batch(s,m,Date.now()),Date.now());
   });schedule();return true;
  }
  case 'PRIORITY':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{const c=s.conversations[m.id];c.rank=[-1,0,1,2].includes(m.rank)?m.rank:m.high?1:0;c.priority=Number(c.rank>0);});schedule();return true;
  }
  case 'RECENT_TEXT':{
   if(!who.ui)throw Error('Abre el gestor.');
   const s=await store.getState();
   const r=s.removals?.find(e=>e.sent&&e.job.id===m.id&&e.expires>Date.now());
   if(!r)throw Error('Mensaje caducado.');
   return r.job.text;
  }
  case 'SEARCH':{
   if(!who.ui)throw Error('Abre Todas las colas.');
   const s=await store.getState(),query=String(m.query||'').trim().toLowerCase();
   if(!query)return [];
   const {queueTemplates=[],flowLibrary=[]}=await chrome.storage.local.get(['queueTemplates','flowLibrary']);
   const hits=[];
   function add(kind,title='',body=''){
    const all=title+' '+body,at=all.toLowerCase().indexOf(query);
    if(at>=0&&hits.length<50)hits.push({kind,text:all.slice(Math.max(0,at-45),at+95)});
   }
   for(const t of queueTemplates)add('Plantilla',t.name,t.text);
   for(const f of flowLibrary)add('Flujo',f.name,f.nodes.map(n=>n.text).join(' '));
   for(const r of s.removals||[])if(r.expires>Date.now())add(r.sent?'Enviado':'Retirado',s.conversations[r.job.conversationId]?.title,r.job.text);
   for(const h of s.history)add('Historial',s.conversations[h.conversationId]?.title,new Date(h.sentAt).toLocaleString());
   return hits;
  }
  case 'ARCHIVE':{
   if(!who.ui)throw Error('Abre el gestor.');
   const s=await store.getState();
   return (s.removals||[]).filter(r=>r.expires>Date.now()).reverse().map(({job:j,sent})=>({id:j.id,title:s.conversations[j.conversationId]?.title,text:j.text.slice(0,100),files:j.files.length,sent:!!sent}));
  }
  case 'RESTORE':{
   if(!who.ui)throw Error('Abre el gestor.');
   await coordinator.change(s=>{
    const entry=s.removals?.find(r=>r.job.id===m.id&&r.expires>Date.now());
    if(!entry)throw Error('Ya no está disponible.');
    const j=entry.job,c=s.conversations[s.aliases[j.conversationId]||j.conversationId];
    if(!c||c.isNew||c.editPause||s.jobs.some(x=>x.conversationId===c.id&&['preparing','submitting'].includes(x.status)))throw Error('Espera a que el destino esté disponible.');
    addJob(s,{target:c,text:j.text,files:j.files,model:j.model,options:j.options});
    c.paused=true;c.reason='Mensaje restaurado. Revisa antes de reanudar.';
    s.removals.splice(s.removals.indexOf(entry),1);
   });return true;
  }
  case 'PLAN_JOB':{
   if(!who.ui)throw Error('Abre el gestor para planificar.');
   const uploaded=[];
   for(const id of m.uploads||[]){
    const f=await store.getFile(id);
    if(!f?.ready||f.owner!==who.owner)throw Error('La carga del archivo no terminó.');
    uploaded.push({id:f.id,signature:f.signature,name:f.name,size:f.size,type:f.type,lastModified:f.lastModified});
   }
   const id=await coordinator.plan({...m,owner:uiEditOwner(sender)},uploaded);
   if(m.at>Date.now())await chrome.alarms.create('queue-planned-'+id,{when:m.at});
   schedule();return id;
  }
  case 'COMPATIBILITY':{
   if(!who.ui)throw Error('Abre Todas las colas.');
   return Promise.all((await listTabs()).map(async t=>{
    if(t.frozen||t.discarded)return 'Pestaña suspendida. Actívala para recuperar su editor.';
    try{
     const snap=await page(t.id,{cmd:'inspect'});
     if(!snap?.ready)return 'Editor no identificado. Espera a que cargue el chat o recarga la pestaña.';
     if(snap.blocked)return 'Editor bloqueado. Comprueba los avisos, menús y la conexión.';
     if(snap.state==='unknown')return 'Estado desconocido. Se espera una señal de ChatGPT antes de enviar.';
     return 'Editor reconocido · '+(snap.state==='busy'?'Trabajando':'Disponible');
    }catch{return 'Sin respuesta. Vuelve a abrir la conversación.';}
   }));
  }
  case 'MOVE_JOB':await coordinator.move(m.id,m.to,m.priority===true);schedule();return true;
  case 'DISCARD_JOB':return coordinator.discard(m.id);
  case 'UNDO_JOB':await coordinator.undo(m.id);schedule();return true;
  case 'IMAGE_PREVIEW':{
   const s=await store.getState(),file=s.jobs.find(j=>j.id===m.id)?.files.find(f=>f.id===m.fileId);
   if(!file||!/^image\/(png|jpeg|gif|webp|avif)$/i.test(file.type)||file.size>12*1024*1024)throw Error('Vista previa no disponible para esta imagen.');
   const chunks=[];let total=0;
   for(let i=0;total<file.size&&i<80;i++){
    const bytes=await store.readPart(file.id,i);if(!bytes||total+bytes.byteLength>file.size)break;
    total+=bytes.byteLength;chunks.push(new Uint8Array(bytes));
   }
   if(!total||total!==file.size)throw Error('Imagen incompleta.');
   const bitmap=await createImageBitmap(new Blob(chunks,{type:file.type}),{resizeWidth:240,resizeQuality:'medium'});
   try{
    const w=Math.min(240,Math.max(1,Math.round(240*bitmap.width/bitmap.height))),h=Math.min(240,bitmap.height);
    const canvas=new OffscreenCanvas(w,h);canvas.getContext('2d').drawImage(bitmap,0,0,w,h);
    return 'data:image/png;base64,'+base64(await (await canvas.convertToBlob()).arrayBuffer());
   }finally{bitmap.close();}
  }
  case 'REMOVE':return coordinator.remove(m.id);
  case 'CONFIRM_DELIVERED':{const result=await coordinator.confirmDelivered(m.id);schedule();return result;}
  case 'PAUSE':return coordinator.pause(m.conversationId||null);
  case 'RESUME':await coordinator.resume(m.conversationId||null);schedule();return true;
  case 'RETRY':await coordinator.retry(m.id);schedule();return true;
  case 'EDIT_BEGIN':{
   const owner=who.ui?uiEditOwner(sender):who.owner;
   if(who.ui){
    const contexts=await chrome.runtime.getContexts({documentIds:[sender.documentId]});
    if(!contexts.some(c=>c.documentId===sender.documentId))throw Error('La vista de edición ya se ha cerrado.');
   }
   return coordinator.beginEdit({id:m.id,token:m.token,owner});
  }
  case 'EDIT_ACK':return coordinator.ackEdit({id:m.id,token:m.token,owner:who.ui?uiEditOwner(sender):who.owner});
  case 'EDIT_END':{const result=await coordinator.endEdit({id:m.id,token:m.token,owner:who.ui?uiEditOwner(sender):who.owner,save:m.save===true,base:m.base,text:m.text});schedule();return result;}
  case 'EDIT':return coordinator.change(s=>{const j=s.jobs.find(j=>j.id===m.id);if(!j||!['queued','held','error'].includes(j.status))throw Error('Ese mensaje ya se está enviando.');if(typeof m.text!=='string'||m.text.length>2000000||(!m.text.trim()&&!j.files.length))throw Error('Texto inválido.');if(j.text!==m.text)version(j);j.text=m.text;j.doc=null;j.editRevision=(j.editRevision||0)+1;});
  case 'SETTINGS':return coordinator.change(s=>{
   if(who.ui){
    for(const k of ['globalSearch','loopGuard','decisionsOnly','focusMode','questions','contradictions','minimal','titles','monitor','recovery','archive','compact','floating','badges','duplicates'])if(typeof m[k]==='boolean')s.settings[k]=m[k];
    if([0,5,10,30].includes(m.delay)){
     s.settings.delay=m.delay;for(const j of s.jobs)delete j.grace;
    }
    if(m.archive===false)for(const r of s.removals||[])r.expires=0;
    if(m.palette==='off'||typeof m.palette==='string'&&/^(?:Ctrl\+Alt|Ctrl|Alt)(?:\+Shift)?\+(?:[A-Z0-9]|Enter)$/.test(m.palette))s.settings.palette=m.palette;
    if(Number.isInteger(m.parallel)&&m.parallel>=0&&m.parallel<=8)s.settings.parallel=m.parallel;
   }
   if(who.ui&&typeof m.notifications==='boolean'){s.settings.notifications=m.notifications;s.settings.notificationsSince=Date.now();}
   if(who.ui&&typeof m.unattended==='boolean')s.settings.unattended=m.unattended;
   if(m.shortcut!==undefined){
    if(!who.ui||typeof m.shortcut!=='string'||! /^(Tab|(?:Ctrl\+Alt|Ctrl|Alt)(?:\+Shift)?\+(?:[A-Z0-9]|Enter))$/.test(m.shortcut))throw Error('Atajo no válido.');
    s.settings.shortcut=m.shortcut;
   }
   if(m.folded!==undefined&&typeof m.folded==='boolean')s.settings.folded=m.folded;
   if(typeof m.preserveModel==='boolean')s.settings.preserveModel=m.preserveModel;});
  case 'OPEN_MANAGER':await chrome.tabs.create({url:chrome.runtime.getURL('ui/manager.html')+(m.search?'#search':'')});return true;
  case 'OPEN_CHAT':{const s=await store.getState(),id=s.aliases[m.conversationId]||m.conversationId,c=s.conversations[id];if(!c)throw Error('Conversación no encontrada.');await chrome.tabs.create({url:c.url});return true;}
  case 'MANUAL_STOP':{
   const s=await store.getState();const id=m.conversationId;if(s.conversations[id])await coordinator.pause(id);return true;
  }
  default:throw Error('Operación de cola desconocida.');
 }
}
chrome.runtime.onMessage.addListener((m,sender,respond)=>{
 if(m?.channel!==CHANNEL||m.type==='STATE_CHANGED')return;
 activeHandlers++;
 handle(m,sender).then(value=>respond({ok:true,value}),e=>respond({ok:false,error:e.message}))
  .finally(()=>{activeHandlers--;if(updates.pending)schedule();});return true;
});
chrome.alarms.onAlarm.addListener(async a=>{
 if(a.name==='cq-channel'){
  const s=await store.getState();
  if(s.settings.channel)await checkChannel().catch(()=>{});
  await drafts(list=>list);
 }
});
const misses=new Map();
async function monitor(){
 const s=await store.getState();if(!s.settings.monitor)return;
 const summary={at:Date.now(),checked:0,unknown:0,unsupported:0,suspended:0};
 const tabs=await listTabs();
 for(const id of misses.keys())if(!tabs.some(t=>t.id===id))misses.delete(id);
 for(const t of tabs){
  if(!t.url?.includes('/c/'))continue;
  if(t.discarded||t.frozen){summary.suspended++;continue;}
  if(t.status!=='complete')continue;
  summary.checked++;
  const snap=await page(t.id,{cmd:'inspect'}).catch(()=>null);
  if(snap?.attachments?.unsupported)summary.unsupported++;
  if(!snap?.ready||snap.state==='unknown')summary.unknown++;
  if(snap?.ready&&snap.state!=='unknown'){misses.delete(t.id);continue;}
  const n=(misses.get(t.id)||0)+1;misses.set(t.id,n);
  if(n===2&&s.settings.notifications&&chrome.notifications)await chrome.notifications.create('cq-monitor',{type:'basic',title:'ChatGPT Queue',iconUrl:chrome.runtime.getURL('icons/128.png'),message:'Un editor sigue sin reconocerse. Comprueba la compatibilidad en Ajustes.'});
 }
 await chrome.storage.local.set({compatSummary:summary});
}
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='cq-monitor')monitor().catch(()=>{});});
chrome.alarms.onAlarm.addListener(a=>{if(a.name==='cq-check')periodic().catch(()=>{});if(a.name==='cq-check'||a.name.startsWith('queue-planned-'))schedule();});
chrome.runtime.onStartup.addListener(()=>{store.changeState(recoverAfterRestart).then(boot).then(schedule).catch(console.error);});
chrome.runtime.onInstalled.addListener(details=>{
 (async()=>{await boot();if(details.reason==='update'){
   await store.changeState(s=>{
    const ids=s.jobs.map(j=>j.id),original=structuredClone(s);
    recoverAfterUpdate(s);
    if(ids.length!==s.jobs.length||ids.some((id,i)=>s.jobs[i].id!==id)){
     Object.assign(s,original);s.paused=true;s.reason='Revisa la cola tras la actualización.';
    }
   });
  }await store.cleanOrphans();await reattachPages(chrome);await changed();schedule();})().catch(console.error);
});
chrome.runtime.onUpdateAvailable.addListener(details=>{updates.available(details);schedule();});
chrome.tabs.onRemoved.addListener(id=>{reports.delete(id);coordinator.abandonTabEdits(id).then(schedule).catch(console.error);});
chrome.tabs.onUpdated.addListener((_id,info)=>{if(info.status==='loading')coordinator.abandonTabEdits(_id).then(schedule).catch(console.error);if(info.status==='complete'||info.frozen===false){reattachPages(chrome,_id).catch(()=>{});schedule();}});
chrome.action.onClicked.addListener(()=>chrome.tabs.create({url:chrome.runtime.getURL('ui/manager.html')}));
// Fast while a worker is awake; alarms and content events recover after worker suspension.
setInterval(()=>{if(busy||updates.pending)schedule();},1000);
boot().then(schedule).catch(console.error);
