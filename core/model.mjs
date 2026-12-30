import {clearQueueEdits,interruptQueueEdits} from './editing.mjs';
/** Pure queue transitions. All external side effects belong to background.mjs. */
export const canonical = value => String(value ?? '').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').trim();
export const comparable = value => canonical(value).replace(/\s+/g,' ');
export function targetFromURL(input, draftId) {
  const u=new URL(input);
  if(u.origin!=='https://chatgpt.com'||u.username||u.password) throw Error('Solo se admiten conversaciones de https://chatgpt.com.');
  const dot=u.pathname.match(/^\/dots\/([a-f0-9-]{20,64}~[a-f0-9-]{20,64})\/?$/i);
  if(dot){
    const base='dot:'+dot[1]+':', id=draftId||base+'main';
    const suffix=typeof id==='string'&&id.startsWith(base)?id.slice(base.length):'';
    if(suffix!=='main'&&!/^reply:[a-f0-9]{32}~[a-f0-9]{32}~CalpicoMessage~(?:Sentinel_)?[a-zA-Z0-9_-]{1,160}$/.test(suffix))throw Error('El destino Replies no pertenece a este dot.');
    return {id,url:u.origin+u.pathname.replace(/\/$/,''),isNew:false,kind:'dot'};
  }
  const m=u.pathname.match(/(?:^|\/)c\/([a-f0-9-]{20,64})(?:\/|$)/i);
  if(m) return {id:m[1],url:u.origin+u.pathname.replace(/\/$/,''),isNew:false};
  if(draftId?.startsWith('draft:') && (u.pathname==='/'||/^\/g\/[a-zA-Z0-9_-]+(?:\/project)?\/?$/.test(u.pathname)))
    return {id:draftId,url:u.origin+u.pathname,isNew:true};
  throw Error('Abre una conversación o un chat nuevo antes de encolar.');
}
export const newState = () => ({version:4,revision:0,cancelEpoch:0,paused:false,reason:'',jobs:[],conversations:{},aliases:{},history:[],helpers:{},helper:null,draftBackups:{},settings:{idleMs:1200,ackMs:45000,uploadMs:180000,checkMs:10000,preserveModel:true}});
/** Upgrade v0.2 state in place, retaining pending text, file IDs and uncertain attempts. */
export function migrateState(s) {
  if(!s.draftBackups||typeof s.draftBackups!=='object')s.draftBackups={};
  if(s.version!==4){
    // Drop ownership of old auxiliary tabs, but never close them or lose pending bytes.
    for(const j of s.jobs||[]){
      if(j.status==='preparing'){j.status='error';j.reason='Preparación de la versión anterior interrumpida. Revisa y reintenta.';}
      else if(j.status==='submitting'){j.status='uncertain';j.reason='Posible envío de la versión anterior. No se repetirá sin confirmación.';}
    }
    s.helpers={};
  }
  if(!s.helpers||typeof s.helpers!=='object')s.helpers={};
  s.helper=null;
  if(String(s.reason||'').startsWith('Esperando al navegador:'))s.reason='';
  // Old releases persisted an unconditional global pause on browser startup,
  // even when only a previously sent response was running. Remove that exact
  // automatic pause, never a manual/import/unknown pause. Unsafe jobs are
  // isolated per conversation before safe queued work becomes runnable again.
  if(s.paused && s.reason===LEGACY_RESTART_PAUSE){
    isolateInterruptedJobs(s);
    s.paused=false;s.reason='';
  }
  s.settings??={};
  for(const key of ['loopGuard','questions','decisionsOnly'])delete s.settings[key];
  for(const c of Object.values(s.conversations)){
    // Only migrate known automatic holds. Never infer consent from an unknown pause.
    if(c.paused&&!c.editPause&&/^(Pausa después del envío confirmado\.|ChatGPT parece pedir una aclaración\.|No se pudo verificar la respuesta\. Revisa el chat|Respuesta repetida en el mismo paso\.)/.test(c.reason||'')){
      c.paused=false;c.reason='';
    }
    delete c.pauseAfter;delete c.question;delete c.approvedTurn;delete c.reviewAt;
  }
  s.version=4;
  return s;
}
export const pendingFor=(s,id)=>s.jobs.filter(j=>j.conversationId===(s.aliases[id]||id));
// A capture still being saved and a click awaiting confirmation remain ordered.
// Failed or explicitly held items never get retried by this selector.
export const dispatchQueue=(s,id)=>pendingFor(s,id).filter(j=>j.status!=='error'&&!(j.status==='held'&&j.reason));
export function addJob(s,p,now=Date.now()) {
  if(p?.requestId){const old=s.jobs.find(j=>j.requestId===p.requestId);if(old)return old;}
  if(!p?.target?.id||typeof p.text!=='string'||!Array.isArray(p.files)) throw Error('Mensaje de cola inválido.');
  if(!canonical(p.text)&&!p.files.length) throw Error('Escribe un mensaje o añade un archivo.');
  if(p.text.length>2_000_000||p.files.length>80) throw Error('El mensaje supera el límite local de la cola.');
  const t=targetFromURL(p.target.url,p.target.id);
  let id=s.aliases[t.id]||t.id;
  if(!s.conversations[id]) s.conversations[id]={...t,id,localId:p.target.localId||null,title:String(p.target.title||'Chat nuevo').slice(0,250),paused:false,reason:'',waiting:null,nextCheckAt:0};
  const c=s.conversations[id];
  if(p.account&&!c.account)c.account=p.account;
  const preset=c.defaults;
  const job={...(p.account||c.account?{account:p.account||c.account}:{}),...(p.anchor?{anchor:p.anchor}:{}),id:globalThis.crypto.randomUUID(),requestId:p.requestId||null,conversationId:id,text:p.text,doc:p.doc||null,files:p.files.map(f=>({id:f.id,...(f.signature?{signature:f.signature}:{}),name:f.name,type:f.type||'',size:f.size,lastModified:f.lastModified||0})),sourceTabId:p.sourceTabId,model:p.model||(preset?.engine||preset?.effort?{engine:preset.engine||null,effort:preset.effort||null}:null),options:p.options||[],createdAt:now,status:p.hold?'held':'queued',reason:'',attempt:null};
  s.jobs.push(job); delete c.completedAt; c.nextCheckAt=0; return job;
}
export function markPreparing(s,id,tabId,baseline,now=Date.now()) {
  const j=s.jobs.find(j=>j.id===id),c=j&&s.conversations[j.conversationId];
  if(!j||j.status!=='queued'||(j.notBefore||0)>now||dispatchQueue(s,j.conversationId)[0]!==j||c.editPause?.sessions.some(e=>e.id===id)||c.waiting||c.paused||s.paused) throw Error('Este mensaje no está listo para enviarse.');
  j.status='preparing'; j.attempt={token:crypto.randomUUID(),tabId,startedAt:now,beforeUser:baseline?.lastUser?.id||null,beforeFinal:baseline?.finalId||null};
  return j;
}
export function markSubmitting(s,id,now=Date.now()) {
  const j=s.jobs.find(j=>j.id===id);
  if(!j||j.status!=='preparing'||s.paused||s.conversations[j.conversationId]?.paused) throw Error('Intento de envío duplicado o fuera de orden.');
  j.status='submitting';j.attempt.clickedAt=now;return j;
}
export function receiptMatches(j,user) {
  if(!user?.id||user.id===j.attempt?.beforeUser) return false;
  const texts=[user.text,...(Array.isArray(user.textCandidates)?user.textCandidates:[])].filter(t=>typeof t==='string');
  if(!texts.some(t=>comparable(t)===comparable(j.text))) return false;
  const names=[...(user.files||[])];
  let unnamedImages=0;
  for(const f of j.files){const at=names.indexOf(f.name);if(at>=0)names.splice(at,1);else if(f.type?.startsWith('image/'))unnamedImages++;else return false;}
  return !unnamedImages||(Number(user.imageCount)>=j.files.filter(f=>f.type?.startsWith('image/')).length);

}
/** Select only a verified immediate successor when the baseline is loaded.
 * A missing known baseline cannot prove chronology; new chats have no baseline. */
export function confirmedReceipt(job,snapshot){
  if(!snapshot||snapshot.receiptAnchorAmbiguous)return null;
  if(snapshot.receiptAnchorFound===false&&job.attempt?.beforeUser)return null;
  const candidate=snapshot.receiptAnchorFound?snapshot.submittedUser:snapshot.lastUser;
  return receiptMatches(job,candidate)?candidate:null;
}
export const ACK_TIMEOUT_REASON='ChatGPT no ha confirmado el envío. Revisa esta pestaña antes de continuar.';
export function acknowledge(s,id,user,snapshot,now=Date.now()) {
  const i=s.jobs.findIndex(j=>j.id===id),j=s.jobs[i];
  if(!j||!['submitting','uncertain'].includes(j.status)||!receiptMatches(j,user)) throw Error('El envío no está confirmado.');
  let cid=j.conversationId,c=s.conversations[cid];
  if(c.isNew&&snapshot.target&&!snapshot.target.isNew&&snapshot.target.id!==cid) {
    const real=targetFromURL(snapshot.target.url);const old=cid;cid=real.id;
    if(s.conversations[cid]&&s.conversations[cid]!==c) throw Error('La conversación de destino ya tiene otra cola.');
    delete s.conversations[old];Object.assign(c,real,{id:cid});s.conversations[cid]=c;s.aliases[old]=cid;
    for(const job of s.jobs)if(job.conversationId===old)job.conversationId=cid;
    if(s.helper?.conversationId===old)s.helper.conversationId=cid;
    if(s.helpers?.[old]){const helper=s.helpers[old];delete s.helpers[old];helper.conversationId=cid;helper.url=real.url;s.helpers[cid]=helper;}
  }

  for(const other of s.jobs)if(other.conversationId===cid&&other.anchor===j.attempt.beforeUser)other.anchor=user.id;
  c.lastDelivery={jobId:j.id,receiptId:user.id};
  c.waiting={receiptId:user.id,beforeFinal:j.attempt.beforeFinal,sawBusy:snapshot.state==='busy',since:now};
  if(j.account)c.waiting.account=j.account;
  c.waiting.measuredModel={engine:snapshot.model?.engine||null,effort:snapshot.model?.effort||null};
  if(j.flow)c.waiting.flow=j.flow;
  if(j.recurrence){c.waiting.cid=cid;c.waiting.recurrence={...j.recurrence,text:j.text,id:j.recurrence.id||j.id};}
  c.nextCheckAt=0;
  finishDelivered(s,i,j,c,now);
  return j;
}

function finishDelivered(s,i,j,c,now,manual=false){
  const cid=c.id;
  s.jobs.splice(i,1);
  // A proven late receipt resolves the timeout that paused this lane. Preserve
  // manual/global/import/unknown pauses and other jobs requiring review.
  const autoReview=j.status==='uncertain'&&c.reason===j.reason&&(
    j.reason===ACK_TIMEOUT_REASON||
    /^Envío incierto; no se repetirá automáticamente\. El borrador queda guardado\. /.test(j.reason)||
    /^No se sabe si ChatGPT recibió el envío\. No se reintentará solo\. /.test(j.reason)||
    ['El navegador se cerró durante un posible envío. No se reintentará solo.',
     'Posible envío de la versión anterior. No se repetirá sin confirmación.',
     'Actualización durante un posible envío. Se comprobará su confirmación, sin reenviarlo.'].includes(j.reason));
  if(c.paused&&autoReview&&
     !s.jobs.some(x=>x.conversationId===cid&&['held','error','uncertain','submitting','preparing'].includes(x.status))){
    c.paused=false;c.reason='';
  }
  if(s.settings.archive)(s.removals??=[]).push({sent:true,job:{...j,attempt:null,doc:null},expires:now+86400000});
  s.history.unshift({id:j.id,conversationId:cid,sentAt:now,fileCount:j.files.length,...(manual?{confirmation:'manual'}:{})});s.history=s.history.slice(0,100);
}

/** Only after the user explicitly verifies the complete delivered message and finished response.
 * No synthetic receipt ID, no resend, no clearing existing response waits. */
export function confirmDelivered(s,id,now=Date.now()){
  const i=s.jobs.findIndex(j=>j.id===id);
  if(i<0)return null;
  const j=s.jobs[i],c=s.conversations[j.conversationId];
  if(!c||j.status!=='uncertain'||!Number.isFinite(j.attempt?.clickedAt))throw Error('Solo se puede confirmar un posible envío pendiente de revisión.');
  if(c.isNew)throw Error('Primero debe confirmarse el destino de este chat nuevo. Los pendientes se conservan.');
  finishDelivered(s,i,j,c,now,true);
  return j;
}
export function reconcileWait(s,id,snap,now=Date.now()) {
  const c=s.conversations[id],w=c?.waiting;
  if(!w)return false;
  if(snap.state==='busy') w.sawBusy=true;
  if(snap.lastUser?.id!==w.receiptId) return false;
  const finalChanged=!!snap.finalId&&snap.finalId!==w.beforeFinal;
  if(snap.state==='idle'&&snap.idleStable&&!snap.blocked&&(w.sawBusy||finalChanged)) {
    if(w.since&&now>w.since){
      const samples=[...(c.responseTimes||[]),now-w.since].slice(-30);
      c.responseTimes=samples;c.completedAt=now;
      const h=s.history.find(h=>h.id===c.lastDelivery?.jobId);
      if(h&&w.measuredModel){h.duration=now-w.since;h.engine=w.measuredModel.engine;h.effort=w.measuredModel.effort;}
    }
    c.completedJob=c.lastDelivery?.jobId;c.interrupted=false;
    c.waiting=null;c.nextCheckAt=now;return true;
  }
  return false;
}
const LEGACY_RESTART_PAUSE='Colas recuperadas tras reiniciar el navegador. Revisa y pulsa Reanudar.';
/** A restart is not a user pause. Only interrupted or unconfirmed work needs
 * review; other conversations keep their previous running/paused state. */
function isolateInterruptedJobs(s){
  for(const j of s.jobs||[]){
    if(j.status==='submitting'){j.status='uncertain';j.reason='El navegador se cerró durante un posible envío. No se reintentará solo.';}
    else if(j.status==='preparing'){j.status='error';j.reason='La preparación quedó interrumpida. El mensaje sigue guardado.';}
    if(j.status==='held'&&!j.reason)j.reason='Captura interrumpida. Revisa el borrador antes de reintentar.';
    if(['held','error','uncertain'].includes(j.status)){
      const c=s.conversations?.[j.conversationId];
      // Preserve explicit pause reasons. Status gates and original attempts are
      // retained, so restarting cannot retry an unconfirmed send or clear a draft.
      if(c&&!c.paused){c.reason=j.reason||'Pendiente recuperado para revisión. Comprueba el borrador y el historial antes de continuar.';}
    }
  }
}
export function recoverAfterRestart(s) {
  migrateState(s);
  isolateInterruptedJobs(s);
  for(const j of s.jobs)delete j.grace;
  interruptQueueEdits(s);
  // Destinations/leases belong to the previous browser session, not the queue.
  s.helper=null;s.helpers={};
}

/** Remove pending entries only. Never stop an already submitted response. */
export function clearQueue(s,conversationId=null){
  const cid=s.aliases[conversationId]||conversationId;
  for(const c of Object.values(s.conversations))if((!cid||cid===c.id)&&c.waiting){delete c.waiting.flow;delete c.waiting.recurrence;}
  const removed=s.jobs.filter(j=>!cid||j.conversationId===cid);
  s.jobs=s.jobs.filter(j=>!removed.includes(j));s.cancelEpoch=(s.cancelEpoch||0)+1;
  for(const j of removed)s.conversations[j.conversationId].interrupted=true;
  for(const j of removed)if(['submitting','uncertain'].includes(j.status)){
    const c=s.conversations[j.conversationId];if(!c.paused)c.reason='Cola vaciada durante un posible envío. Comprueba el historial.';
  }
  clearQueueEdits(s,cid);
  return removed;
}

/** An extension upgrade is not a browser restart. Keep safe queues and manual pauses. */
export function recoverAfterUpdate(s){
  for(const j of s.jobs)delete j.grace;
  migrateState(s);
  interruptQueueEdits(s,'La edición se interrumpió durante la actualización. Revisa el pendiente antes de reanudar.');
  for(const j of s.jobs){
    if(j.status==='submitting'){j.status='uncertain';j.reason='Actualización durante un posible envío. Se comprobará su confirmación, sin reenviarlo.';}
    else if(j.status==='preparing'){
      if(!j.attempt?.localBackup&&(j.attempt?.stage||'model')==='model'){j.status='queued';j.attempt=null;}
      else{j.status='error';j.reason='Preparación interrumpida por la actualización. El borrador sigue guardado.';}
    }
  }
  s.helpers={};return s;
}
