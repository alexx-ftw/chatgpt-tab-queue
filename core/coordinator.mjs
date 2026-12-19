import {gate,cutoff,exhausted} from './run.mjs';
import {flowMark,isDecision,waitGrace} from './assist.mjs';
import {asks,reversible} from './review.mjs';
import {logChanges,mismatch} from './control.mjs';
import {nextStep} from './flows.mjs';
import {schedulePlan,available,readyAfter,stopReason} from './workflows.mjs';
import {resolveReply} from './plans.mjs';
import {beginQueueEdit,endQueueEdit,hasEdits,retainPause,abandonTabEdits,abandonOwnerEdits,uiEditOwners,missingUIEditOwners,acknowledgeQueueEdit,EDIT_REASON} from './editing.mjs';
import {canonical,addJob,markPreparing,markSubmitting,acknowledge,confirmedReceipt,confirmDelivered as confirmDeliveredState,ACK_TIMEOUT_REASON,reconcileWait,clearQueue,targetFromURL,migrateState} from './model.mjs';

/** Durable per-conversation lanes; browser waits in A never block B. io is the only browser dependency (also used by tests). */
export function createCoordinator({store,io}) {
  let maintenance=0;
  const running=new Set(),maintained=new Map();
  const enterMaintenance=cid=>{if(!cid)maintenance++;else maintained.set(cid,(maintained.get(cid)||0)+1);};
  const leaveMaintenance=cid=>{if(!cid)maintenance--;else{const n=(maintained.get(cid)||1)-1;if(n)maintained.set(cid,n);else maintained.delete(cid);}};
  const idle=new Map(),pendingFileCleanup=new Set();
  const now=()=>io.now?.()??Date.now();
  const emit=async()=>{try{await io.changed?.();}catch{}};
  const change=async (fn,attachments)=>{const v=await store.changeState(s=>{
    const prior=new Map(s.jobs.map(j=>[j.id,j.status]));
    const result=fn(s);
    for(const j of s.jobs)if(['error','uncertain'].includes(j.status)&&prior.get(j.id)!==j.status){
      // Record only metadata, never message text, filenames or raw errors.
      (s.failures??=[]).unshift({id:j.id,conversationId:j.conversationId,status:j.status,at:now(),fileCount:j.files.length});
      s.failures.length=Math.min(100,s.failures.length);
    }
    if(store.NO_CHANGE&&result===store.NO_CHANGE)return result;
    logChanges(s,prior,now());return result;
  },attachments);await emit();return v;};
  const find=(s,id)=>s.jobs.find(j=>j.id===id);
  async function live(id,status=null){const s=await store.getState(),j=find(s,id);return j&&(!status||j.status===status)&&!s.paused&&!s.conversations[j.conversationId]?.paused?j:null;}
  async function fail(id,reason,uncertain=false){
    const {result:j}=await change(s=>{const x=find(s,id);if(!x)return null;x.status=uncertain?'uncertain':'error';x.reason=String(reason).slice(0,600);const c=s.conversations[x.conversationId];retainPause(c);if(!c.paused||!c.reason||c.reason===EDIT_REASON)c.reason=x.reason;c.paused=true;return x;});
    if(j){
      if(j.attempt)try{await io.sendTab(j.attempt.tabId,{channel:'cq2',type:'CANCEL_UPLOAD',token:j.attempt.token});}catch{}
      await endGuards(j);
    }
  }
  async function mutateAttempt(id,fn){return change(s=>{const j=find(s,id);if(j?.attempt)fn(j,s);return j;});}
  async function inspect(tabId,c){
    const raw=await io.page(tabId,{cmd:'inspect',conversationId:c?.id,expectedFiles:[]});
    // Loading/navigation may legitimately produce no serializable result.
    if(!raw || typeof raw!=='object' || typeof raw.route!=='string') {
      idle.delete(tabId);
      return {ready:false,state:'unknown',route:c?.url||'',pathId:null,text:'',attachments:{count:0,items:[],unsupported:false,loading:false},idleStable:false};
    }
    const key=`${raw.route}|${raw.pathId||''}|${raw.lastUser?.id||''}`;
    const prev=idle.get(tabId);
    if(raw.state!=='idle'||!raw.ready||raw.blocked) idle.delete(tabId);
    else if(!prev||prev.key!==key)idle.set(tabId,{key,since:now()});
    const state=await store.getState(),stable=idle.get(tabId);
    return {...raw,attachments:raw.attachments||{count:0,items:[],unsupported:false,loading:false},
      target:raw.pathId?targetFromURL(raw.route,raw.pathId):null,
      idleStable:!!stable&&now()-stable.since>=state.settings.idleMs};
  }
  async function endGuards(job){
    for(const id of job.attempt?.guardTabs||[])try{await io.page(id,{cmd:'guardEnd',token:job.attempt.token});}catch{}
    if(job.attempt?.localBackup&&!job.attempt.restored){
      try{
        const r=await io.page(job.attempt.tabId,{cmd:'localEnd',token:job.attempt.token,conversationId:job.conversationId,
          expectedFiles:job.files,afterSend:['submitting','uncertain'].includes(job.status)});
        if(r?.ok)await forgetBackup(job);
      }catch{}
    }
  }
  async function deleteUnreferenced(jobs){
    const ids=new Set(jobs.flatMap(j=>j.files.map(f=>f.id)));
    for(const id of ids)pendingFileCleanup.add(id);
    await retryFileCleanup();
  }
  async function retryFileCleanup(){
    for(const id of [...pendingFileCleanup]){
      // Confirmation has already committed. A storage cleanup error must not
      // turn it into a failed send or trigger another dispatch.
      try{const s=await store.getState();if(![...s.jobs,...(s.removals||[]).map(r=>r.job)].some(j=>j.files.some(f=>f.id===id)))await store.deleteFile(id);pendingFileCleanup.delete(id);}catch{}
    }
  }
  async function tidy(job){
    if(!job.attempt)return;
    try{await io.sendTab(job.attempt.tabId,{channel:'cq2',type:'CANCEL_UPLOAD',token:job.attempt.token});}catch{}
    await endGuards(job);
  }
  async function plan(p,uploaded){
    const {result}=await change(s=>{
      const first=schedulePlan(s,p,uploaded,now());
      const primary=find(s,first.id);
      if(p.mode==='create')for(const id of new Set(p.extra||[])){
        if(id===primary.conversationId)continue;
        const c=s.conversations[id];
        if(!c||c.kind==='dot'||c.isNew)throw Error('Destino no disponible.');
        schedulePlan(s,{...p,url:c.url,destination:id,requestId:p.requestId+'-'+id},uploaded,now());
      }
      for(const id of store.consolidate?.(s)||[])first.removed.push({id});
      return first;
    });
    await deleteUnreferenced([{files:result.removed}]);
    return result.id;
  }
  async function move(id,to,priority=false){
    return (await change(s=>{
      const j=find(s,id),cid=j?.conversationId,c=s.conversations[cid];
      if(!j||!c||j.status!=='queued'||hasEdits(c))throw Error('Termina la edición o espera al envío en curso.');
      const lane=s.jobs.filter(x=>x.conversationId===cid),from=lane.indexOf(j);
      const dest=priority?0:lane.findIndex(x=>x.id===to);
      if(j.flow?.network&&lane.slice(Math.min(from,dest),Math.max(from,dest)+1).some(x=>x!==j&&x.flow?.id===j.flow.id))
        throw Error('Mantén el orden de los nodos de este flujo.');
      if(dest<0||lane.slice(Math.min(from,dest),Math.max(from,dest)+1).some(x=>x.status!=='queued'))
        throw Error('Solo puedes mover pendientes del mismo chat sin cruzar un envío o revisión.');
      if(priority&&(s.paused||c.paused))throw Error('Reanuda la cola antes de enviar o cambia el orden con las flechas.');
      if(priority&&j.notBefore>now())throw Error('Modifica la fecha en Planificar antes de adelantar el envío.');
      return reversible(s,[cid],'Orden',()=>{
      lane.splice(from,1);lane.splice(dest,0,j);
      let i=0;s.jobs=s.jobs.map(x=>x.conversationId===cid?lane[i++]:x);
      c.nextCheckAt=0;return true;},now());
    })).result;
  }
  async function discard(id){
    return (await change(s=>{
      const j=find(s,id);
      if(!j||j.status!=='queued'||j.attempt||hasEdits(s.conversations[j.conversationId]))throw Error('El pendiente cambió. Revisa la cola.');
      const index=s.jobs.indexOf(j),expires=now()+(s.settings.archive?86400000:15000);
      s.conversations[j.conversationId].interrupted=true;
      (s.removals??=[]).push({job:j,index,expires});
      s.jobs.splice(index,1);s.cancelEpoch=(s.cancelEpoch||0)+1;
      return {id,expires};
    })).result;
  }
  async function undo(id){
    return (await change(s=>{
      const entry=s.removals?.find(r=>r.job.id===id);
      if(!entry||entry.sent||entry.expires<=now()||find(s,id))throw Error('Ya no se puede deshacer esta retirada.');
      const j=entry.job,cid=s.aliases[j.conversationId]||j.conversationId;
      if(!s.conversations[cid])throw Error('El destino ha cambiado.');
      j.conversationId=cid;
      if(j.flow?.network&&s.jobs.some(x=>x.flow?.id===j.flow.id&&x.conversationId===cid&&
        ((x.flow.step<j.flow.step)!==(s.jobs.indexOf(x)<entry.index))))throw Error('El orden del flujo cambió. Revisa los nodos antes de restaurar.');
      const active=s.jobs.findLastIndex(x=>x.conversationId===cid&&x.status!=='queued');
      s.jobs.splice(Math.max(active+1,entry.index),0,j);
      s.removals.splice(s.removals.indexOf(entry),1);
      return true;
    })).result;
  }
  async function clear(conversationId=null){
    const state=await store.getState(),scope=state.aliases[conversationId]||conversationId;
    enterMaintenance(scope);try{
    const {result:removed}=await change(s=>{delete s.undoChange;const items=clearQueue(s,conversationId);
      s.removals=(s.removals||[]).filter(r=>{
        if(scope&&(s.aliases[r.job.conversationId]||r.job.conversationId)!==scope)return true;
        items.push(r.job);return false;
      });for(const h of Object.values(s.helpers||{}))if(items.some(j=>j.id===h.jobId))h.jobId=null;return items;});
    for(const j of removed)await tidy(j);
    await deleteUnreferenced(removed);return {removed:removed.length};
    }finally{leaveMaintenance(scope);}
  }
  async function remove(id){
    const state=await store.getState(),scope=find(state,id)?.conversationId;if(!scope)return false;
    enterMaintenance(scope);try{
    const {result:j}=await change(s=>{const index=s.jobs.findIndex(j=>j.id===id);if(index<0)return null;const j=s.jobs[index];s.jobs.splice(index,1);
      s.conversations[j.conversationId].interrupted=true;s.cancelEpoch=(s.cancelEpoch||0)+1;
      if(['submitting','uncertain'].includes(j.status)){retainPause(s.conversations[j.conversationId]);s.conversations[j.conversationId].paused=true;s.conversations[j.conversationId].reason='Se retiró un posible envío. Revisa antes de reanudar.';}
      for(const h of Object.values(s.helpers||{}))if(h.jobId===j.id)h.jobId=null;return j;});
    if(j){await tidy(j);await deleteUnreferenced([j]);}return !!j;
    }finally{leaveMaintenance(scope);}
  }
  async function confirmDelivered(id){
    const initial=await store.getState(),scope=find(initial,id)?.conversationId;if(!scope)return false;
    enterMaintenance(scope);try{
      const {result:j}=await change(s=>{const sent=confirmDeliveredState(s,id,now());if(sent)for(const h of Object.values(s.helpers||{}))if(h.jobId===id)h.jobId=null;return sent;});
      if(j){await endGuards(j);await deleteUnreferenced([j]);}return !!j;
    }finally{leaveMaintenance(scope);}
  }
  async function pause(conversationId=null){
    const {result:preparing}=await change(s=>{const id=s.aliases[conversationId]||conversationId;if(id){const c=s.conversations[id];if(c){retainPause(c);c.paused=true;c.reason='Pausa manual';}}else{s.paused=true;s.reason='Pausa manual';}
      for(const j of s.jobs)if(!id||j.conversationId===id)delete j.grace;
      return s.jobs.filter(j=>j.status==='preparing'&&(!id||j.conversationId===id));});
    for(const j of preparing){await tidy(j);await mutateAttempt(j.id,x=>{x.status='queued';x.attempt=null;});}
  }
  async function resume(conversationId=null){
    return change(s=>{const id=s.aliases[conversationId]||conversationId;
      if(!id){s.paused=false;s.reason='';}
      for(const c of Object.values(s.conversations))if(!id||c.id===id){
        if(hasEdits(c)){c.editPause.resume=true;c.reason=EDIT_REASON;continue;}
        if(s.jobs.some(j=>j.conversationId===c.id&&['submitting','uncertain','error','held'].includes(j.status)))continue;
        if(c.question){
          if(!id&&s.jobs.some(j=>j.conversationId===c.id))continue;
          c.approvedTurn=c.question;delete c.question;
        }
        c.paused=false;c.reason='';c.nextCheckAt=0;
      }
    });
  }
  async function retry(id){
    const s=await store.getState(),j=find(s,id);
    if(!j||!['error','held'].includes(j.status))throw Error('Un envío incierto no se reintenta automáticamente. Comprueba el chat y retíralo.');
    if(hasEdits(s.conversations[j.conversationId]))throw Error('Termina la edición antes de reintentar.');
    await tidy({...j,status:'preparing'});
    return change(s=>{const x=find(s,id);if(!x||!['error','held'].includes(x.status))return;if(hasEdits(s.conversations[x.conversationId]))throw Error('Termina la edición antes de reintentar.');
      x.status='queued';x.reason='';x.attempt=null;
      const c=s.conversations[x.conversationId];c.paused=false;c.reason='';c.nextCheckAt=0;});
  }
  async function uploadResult(id,token,error=null){
    const s=await store.getState(),j=find(s,id);
    if(!j||j.status!=='preparing'||j.attempt?.token!==token)return;
    if(error){await fail(id,String(error));return;}
    return mutateAttempt(id,x=>{if(x.status==='preparing'&&x.attempt?.token===token)x.attempt.uploadInjected=true;});
  }
  function tabMatches(tab,c,job) {
    if((!Number.isInteger(tab?.id)&&!tab?.cqFrame)||!tab.url)return false;
    try {
      if(c.isNew)return tab.id===job?.sourceTabId&&new URL(tab.url).origin+new URL(tab.url).pathname===c.url;
      if(c.kind==='dot')return !tab.cqFrame&&targetFromURL(tab.url,c.id).id===c.id;
      return targetFromURL(tab.url).id===c.id;
    }catch{return false;}
  }
  async function liveDotDestination(tab,c){
    if(c.kind!=='dot')return true;
    if(!tabMatches(tab,c)||tab.discarded||tab.frozen||tab.status==='loading')return false;
    try{const live=await io.page(tab.id,{cmd:'inspect'});return !!live?.ready&&live.pathId===c.id;}
    catch{return false;}
  }
  async function ensureHelper(c,job){
    // Prefer an already loaded conversation; absent chats use a same-origin internal frame.
    // The extension never creates or navigates a browser tab.
    const tabs=(await io.listTabs()).filter(t=>tabMatches(t,c,job));
    tabs.sort((a,b)=>Number(b.id===job?.sourceTabId)-Number(a.id===job?.sourceTabId));
    let tab=tabs.find(t=>!t.discarded&&!t.frozen&&t.status!=='loading')||tabs[0];
    if(c.kind==='dot'){tab=null;for(const t of tabs){if(await liveDotDestination(t,c)){tab=t;break;}}}
    if((!tab||((tab.frozen||tab.discarded)&&(await store.getState()).settings.unattended))&&!c.isNew&&c.kind!=='dot'&&io.ensureBackground)
      tab=await io.ensureBackground(c,job)||tab;
    if(!tab){await note(c.id,c.kind==='dot'?'La cola del dot espera a que esté abierta la misma vista o el mismo hilo Replies. No se abrirá ni cambiará ninguna pestaña.':'Mantén abierta una página de ChatGPT para continuar. No se abrirán pestañas ni se cambiará tu conversación.');return null;}
    const h={tabId:tab.id,conversationId:c.id,jobId:null,url:c.url,owned:false,internal:!!tab.cqFrame};
    await change(s=>{s.helpers[c.id]=h;});
    return tab;
  }
  function sameConfiguration(j,snap,settings){
    if((settings.preserveModel||j.flow)&&j.model){
      for(const key of ['engine','effort'])if(j.model[key]&&j.model[key]!==snap.model?.[key])return false;
    }
    const labels=x=>(x||[]).map(o=>canonical(o.label)).sort();
    return JSON.stringify(labels(j.options))===JSON.stringify(labels(snap.options));
  }
  async function saveBackup(j,backup){
    return change(s=>{const x=find(s,j.id);if(!x?.attempt||x.status!=='preparing'||x.attempt.token!==j.attempt.token)return false;
      backup={text:backup.text,doc:backup.doc||null,selection:backup.selection||null};
      x.attempt.localBackup=backup;
      // Persist user drafts separately: clearing queue entries must never erase them.
      if(canonical(backup.text)||backup.doc)(s.draftBackups||={})[x.attempt.token]={account:x.account||s.conversations[x.conversationId]?.account,token:x.attempt.token,conversationId:x.conversationId,tabId:x.attempt.tabId,backup,createdAt:now()};
      return true;
    });
  }
  async function forgetBackup(j){
    await change(s=>{if(s.draftBackups)delete s.draftBackups[j.attempt.token];const x=find(s,j.id);if(x?.attempt)x.attempt.restored=true;});
  }
  async function guardVisibleEditors(j){
    if(!String(j.attempt?.tabId).startsWith('frame:'))return true;
    const tabs=(await io.listTabs()).filter(t=>!t.discarded&&!t.frozen&&tabMatches(t,{id:j.conversationId,isNew:false},j));
    for(const tab of tabs){
      const snap=await io.page(tab.id,{cmd:'inspect',conversationId:j.conversationId});
      if(!snap?.ready||snap.pathId!==j.conversationId)continue;
      if(snap.attachments?.count||snap.attachments?.unsupported){await note(j.conversationId,'Se conservan los adjuntos nativos del borrador visible. La cola espera sin tocarlos.');return false;}
      if(!(j.attempt.guardTabs||[]).includes(tab.id)){
        const started=await io.page(tab.id,{cmd:'guardStart',conversationId:j.conversationId,token:j.attempt.token,text:j.text});
        if(!started?.ok)return false;
        await mutateAttempt(j.id,x=>{(x.attempt.guardTabs||=[]).push(tab.id);});
        (j.attempt.guardTabs||=[]).push(tab.id);
      }
      const checked=await io.page(tab.id,{cmd:'guardCheck',conversationId:j.conversationId,token:j.attempt.token});
      if(!checked?.ok){await fail(j.id,checked?.reason||'El borrador visible cambió. El pendiente se conserva.');return false;}
    }
    return true;
  }
  async function sendInPlace(j,snap){
    if(!await guardVisibleEditors(j))return;
    const s=await store.getState();
    if(snap.attachments.count||snap.attachments.unsupported){await note(j.conversationId,'Tienes adjuntos en el borrador. Se conservan intactos; la cola espera.');return;}
    if(!sameConfiguration(j,snap,s.settings)){await note(j.conversationId,'El modelo o las herramientas han cambiado. No se modificarán tus controles automáticamente.');return;}
    await note(j.conversationId,'');
    const backup=await io.page(j.attempt.tabId,{cmd:'capture',conversationId:j.conversationId});
    if(s.settings.questions&&!j.attempt.steer&&j.attempt.beforeFinal!==(backup?.finalId||null))return;
    if(!backup?.ready||mismatch(s.conversations[j.conversationId],j,backup)||j.attempt.steer&&(!backup.canSteer||backup.text))return;
    const saved=await saveBackup(j,backup);if(!saved.result)return;
    const {result:permit}=await change(state=>{const x=find(state,j.id);if(!x||x.status!=='preparing'||x.attempt?.token!==j.attempt.token||state.paused||state.conversations[x.conversationId].paused||io.captureActive?.(x.conversationId))return null;const lane=state.conversations[x.conversationId];
       if(x.expiresAt<=now()||gate(x,lane,now()))return null;
       markSubmitting(state,j.id,now());return {until:cutoff(x,lane,now())};});
    if(!permit)return;
    try{
      if(!find(await store.getState(),j.id))return;
      const r=await io.page(j.attempt.tabId,{cmd:'localSend',expiresAt:permit.until,account:j.account,steer:j.attempt.steer===true,conversationId:j.conversationId,localId:s.conversations[j.conversationId]?.localId,token:j.attempt.token,text:j.text,doc:j.doc,
        expectText:backup.text,expectDoc:backup.doc,beforeUser:j.attempt.beforeUser,expectedFiles:[],model:(s.settings.preserveModel||j.flow)?j.model:null,options:j.options||[]});
      if(!r||typeof r.clicked!=='boolean')throw Error('El navegador no confirmó el resultado del envío.');
      if(r.restored)await forgetBackup(j);
      if(!r.clicked){await mutateAttempt(j.id,x=>{x.status=r.restored?'queued':'error';x.reason=r.reason||'';if(r.restored)x.attempt=null;else{x.reason=[r.reason,'Revisa el borrador conservado en Todas las colas.'].filter(Boolean).join(' ');}});}
      else if(!r.restored){await note(j.conversationId,'El mensaje se ha enviado; hay una copia del borrador para recuperar en Todas las colas.');}
    }catch(e){
      if(e.code==='PAGE_UNAVAILABLE'&&e.notStarted&&e.command==='localSend')throw e;
      await fail(j.id,'Envío incierto; no se repetirá automáticamente. El borrador queda guardado. '+e.message,true);}
  }
  async function steer(id,tabId){
    const s=await store.getState(),item=find(s,id),c=s.conversations[item?.conversationId];
    if(!item||gate(item,c,now())||item.expiresAt<=now()||!c||c.isNew||c.kind==='dot'||item.flow||item.link||item.files.length||item.run||item.recurrence||item.after||item.boundReply||item.notBefore>now()||c.waiting||io.captureActive?.(c.id))throw Error('Solo se puede redirigir una respuesta manual con el primer pendiente de texto libre.');
    if(running.has(c.id))throw Error('Se está comprobando la conversación. Vuelve a intentarlo.');
    running.add(c.id);
    try{
      const snap=await inspect(tabId,c);
      if(!snap.canSteer||snap.pathId!==c.id||!snap.lastUser?.id||snap.text||snap.blocked||snap.attachments.count||snap.attachments.unsupported||mismatch(c,item,snap)||!sameConfiguration(item,snap,s.settings)||c.guardContext&&item.anchor&&item.anchor!==snap.lastUser.id)throw Error('La redirección nativa no está disponible o el borrador no está vacío.');
      const {result:j}=await change(state=>{
        const x=find(state,id);if(!x||x.conversationId!==c.id||x.editRevision!==item.editRevision||x.text!==item.text||state.conversations[c.id].waiting||mismatch(state.conversations[c.id],x,snap))throw Error('Cambió el pendiente.');
        if(snap.account)x.account=snap.account;
        markPreparing(state,id,tabId,snap,now()).attempt.steer=true;
        state.helpers[c.id]={tabId,jobId:x.id,conversationId:c.id,url:c.url,owned:false};return x;
      });
      try{await sendInPlace(j,snap);}
      catch(e){const x=find(await store.getState(),id);if(x)await fail(id,e.message,x.status==='submitting');throw e;}
      finally{await mutateAttempt(id,x=>{if(x.status==='preparing'&&x.attempt.steer){x.status='queued';x.attempt=null;}});}
    }finally{running.delete(c.id);}
  }
  async function prep(job,snap){
    const j=await live(job.id,'preparing');if(!j)return;
    const a=j.attempt,s=await store.getState(),c=s.conversations[j.conversationId];
    if(snap.blocked==='Sin conexión'&&(a.stage||'model')==='model'&&!a.localBackup){
      if(now()-a.startedAt>30000)await mutateAttempt(j.id,x=>{if(x.status==='preparing'&&x.attempt.token===a.token)x.attempt.startedAt=now();});
      await note(c.id,snap.blocked);return;
    }
    if(now()-a.startedAt>s.settings.uploadMs+60000){await fail(j.id,'Tiempo de preparación agotado. El mensaje y sus archivos siguen guardados.');return;}
    if(!snap.ready)return;
    if(!await guardVisibleEditors(j))return;
    if((!c.isNew&&snap.pathId!==c.id)||(c.isNew&&(snap.pathId||(c.localId&&snap.localId!==c.localId)))){await fail(j.id,'La pestaña cambió de conversación. No se ha enviado nada.');return;}
    if((snap.lastUser?.id||null)!==a.beforeUser){await fail(j.id,'Ha aparecido otro mensaje durante la preparación. Revisa el chat antes de reintentar.');return;}
    if(s.settings.questions&&c.kind!=='dot'&&!a.steer&&a.beforeFinal!==(snap.finalId||null)){await fail(j.id,'Cambió la respuesta durante la preparación. Comprueba el chat.');return;}
    if(j.boundReply&&j.boundReply.final!==snap.finalId){await fail(j.id,'Cambió la respuesta enlazada. Comprueba el chat.');return;}
    const stage=a.stage||'model';
    if(stage==='model'){
      if(io.captureActive?.(c.id))return;
      if(!j.files.length){if(snap.idleStable&&!snap.blocked&&snap.state==='idle')await sendInPlace(j,snap);return;}
      if(!sameConfiguration(j,snap,s.settings)){await note(c.id,'El modelo o las herramientas han cambiado. Restaura la configuración del pendiente para continuar.');return;}
      if(snap.attachments.count||snap.attachments.unsupported){await note(c.id,'Se conservan los adjuntos de tu borrador. Envíalos o retíralos para continuar la cola.');return;}
      if(snap.blocked||!snap.idleStable||snap.state!=='idle')return;
      await note(c.id,'');
      if(io.captureActive?.(c.id))return;
      const result=await io.page(a.tabId,{cmd:'localBegin',account:j.account,conversationId:c.id,localId:c.localId,token:a.token,text:j.text,expectedFiles:j.files,beforeUser:a.beforeUser});
      if(!result?.ok)return;
      const saved=await saveBackup(j,result.backup);
      if(!saved.result){try{await io.page(a.tabId,{cmd:'localEnd',token:a.token,conversationId:c.id,expectedFiles:[]});}catch{}return;}
      if(!await live(j.id,'preparing')){await endGuards({...j,attempt:{...a,localBackup:result.backup}});return;}
      await mutateAttempt(j.id,x=>{x.attempt.stage='write';x.attempt.guardTabs||=[];});return;
    }
    if(!sameConfiguration(j,snap,s.settings)){await fail(j.id,'La configuración cambió durante la preparación. Se ha cancelado el envío.');return;}
    const lease=await io.page(a.tabId,{cmd:'localCheck',token:a.token,conversationId:c.id});
    if(!lease?.ok){await fail(j.id,lease?.reason||'La reserva del editor se perdió. No se ha enviado nada.');return;}
    if(snap.blocked){await fail(j.id,snap.blocked);return;}
    if(snap.state==='busy'){await fail(j.id,'ChatGPT volvió a trabajar durante la preparación. El mensaje permanece pendiente.');return;}
    if(stage==='write'){
      if(snap.attachments.count||snap.attachments.unsupported){await fail(j.id,'El cuadro contiene adjuntos que no pertenecen a este envío. No se han borrado.');return;}
      if(!await live(j.id,'preparing'))return;
      await io.page(a.tabId,{cmd:'write',account:j.account,conversationId:c.id,expectText:snap.text,snapshot:{text:j.text,doc:j.doc}});
      await mutateAttempt(j.id,x=>{x.attempt.stage=x.files.length?'upload':'ready';});return;
    }
    if(stage==='upload'){
      await mutateAttempt(j.id,x=>{x.attempt.stage='uploading';x.attempt.uploadStartedAt=now();});
      if(!await live(j.id,'preparing'))return;
      const r=await io.sendTab(a.tabId,{channel:'cq2',type:'UPLOAD',account:j.account,jobId:j.id,token:a.token,conversationId:c.id,files:j.files});
      if(!r?.ok)await fail(j.id,r?.error||'No se pudo preparar la subida de archivos.');return;
    }
    if(stage==='uploading'){
      if(!a.uploadInjected)return;
      const v=await io.page(a.tabId,{cmd:'verifyFiles',expectedFiles:j.files});
      if(v.loading){
        const cards=v.snapshot?.attachments?.items||[];
        const progress=j.files.map(f=>{
          const matched=cards.filter(card=>card.name===f.name);
          return matched.length===1?matched[0].percent??null:null;
        });
        if(JSON.stringify(a.progress)!==JSON.stringify(progress))await mutateAttempt(j.id,x=>{x.attempt.progress=progress;});
        return;
      }
      if(!v.match)return;
      await mutateAttempt(j.id,x=>{x.attempt.stage='ready';});return;
    }
    if(stage==='ready'){
      if(!snap.idleStable)return;
      if(canonical(snap.text)!==canonical(j.text)){await fail(j.id,'El texto de la pestaña cambió antes de enviar. No se ha enviado nada.');return;}
      const v=await io.page(a.tabId,{cmd:'verifyFiles',expectedFiles:j.files});
      if(v.loading)return;
      if(!v.match){await fail(j.id,'Los adjuntos no coinciden con el mensaje encolado. No se ha enviado nada.');return;}
      for(const id of a.guardTabs||[]){try{const g=await io.page(id,{cmd:'guardCheck',token:a.token,conversationId:c.id});if(!g?.ok)throw Error(g?.reason||'El borrador cambió de forma inesperada');}
        catch(e){await fail(j.id,'Protección de borrador: '+e.message);return;}}
      if(!await live(j.id,'preparing'))return;
      // Persist BEFORE the only potentially irreversible operation. A restart never repeats it.
      const {result:permit}=await change(state=>{const x=find(state,j.id);if(!x||x.status!=='preparing'||x.attempt?.token!==a.token||state.paused||state.conversations[x.conversationId].paused||io.captureActive?.(x.conversationId))return null;const lane=state.conversations[x.conversationId];
       if(x.expiresAt<=now()||gate(x,lane,now()))return null;
       markSubmitting(state,j.id,now());return {until:cutoff(x,lane,now())};});
      if(!permit)return;
      try{
        // Clearing the queue can cancel before dispatch, but cannot retract a click already dispatched.
        if(!find(await store.getState(),j.id))return;
        const r=await io.page(a.tabId,{cmd:'send',expiresAt:permit.until,account:j.account,conversationId:c.id,token:a.token,text:j.text,expectedFiles:j.files,beforeUser:a.beforeUser,model:(s.settings.preserveModel||j.flow)?j.model:null,options:j.options||[]});
        if(!r||typeof r.clicked!=='boolean')throw Error('El navegador no confirmó el resultado del clic.');
        if(!r.clicked)await mutateAttempt(j.id,x=>{if(x.status==='submitting'){x.status='preparing';x.attempt.stage='ready';delete x.attempt.clickedAt;}});
      }catch(e){await fail(j.id,'No se sabe si ChatGPT recibió el envío. No se reintentará solo. '+e.message,true);}
    }
  }
  async function note(cid,reason){
    const state=await store.getState();
    if(!state.conversations[cid]||state.conversations[cid].paused||state.conversations[cid].reason===reason)return;
    await change(s=>{const c=s.conversations[cid];if(!c||c.paused||c.reason===reason)return store.NO_CHANGE;c.reason=reason;});
  }
  async function lane(cid){
    let s=await store.getState(),c=s.conversations[cid];
    if(!c)return;
    let jobs=s.jobs.filter(j=>j.conversationId===cid),h=s.helpers[cid];
    let j=jobs.find(x=>x.id===h?.jobId)||jobs.find(x=>['preparing','submitting','uncertain'].includes(x.status));
    if(!j&&!c.waiting&&jobs[0]?.status==='queued'&&gate(jobs[0],c,now())){
      const f=jobs[0].flow;
      const missing=f?.network&&f.pending.find(n=>{
       const parent=x=>x?.flow?.id===f.id&&x.flow.step===n;
       return !s.jobs.some(parent)&&!Object.values(s.conversations).some(k=>parent(k.waiting));
      });
      await note(cid,missing?'Falta el nodo '+missing+'. Deshaz la retirada o cancela el flujo.':gate(jobs[0],c,now()));return;
    }
    if(!j&&!c.waiting&&jobs[0]?.expiresAt<=now()){
      await note(cid,'Mensaje caducado. Renueva el plazo o retíralo en Todas las colas.');return;
    }
    if(!j&&!c.waiting&&jobs[0]?.notBefore>now())return;
    if(io.captureActive?.(cid)&&!['submitting','uncertain'].includes(j?.status))return;
    let tab=null;
    // A cached frame must not win over a conversation the user has reopened.
    // Do this BEFORE awaiting its status: a broken/frozen frame cannot delay recovery.
    // Never migrate a preparation that already touched the old composer. A possible
    // click may be observed elsewhere, but its original attempt is kept for receipts.
    if(h && (h.internal || String(h.tabId).startsWith('frame:')) &&
       (!j || j.status!=='preparing' || ((j.attempt?.stage||'model')==='model'&&!j.attempt?.localBackup))){
      const candidates=(await io.listTabs()).filter(t=>tabMatches(t,c,j||jobs[0])&&!t.discarded&&!t.frozen&&t.status!=='loading');
      candidates.sort((a,b)=>Number(b.id===(j||jobs[0])?.sourceTabId)-Number(a.id===(j||jobs[0])?.sourceTabId));
      for(const candidate of candidates){
        let fresh;try{fresh=await inspect(candidate.id,c);}catch{continue;}
        if(!fresh.ready||fresh.pathId!==cid)continue;
        const previous=h;
        const observing=j&&['submitting','uncertain'].includes(j.status);
        await change(state=>{
          const x=j&&find(state,j.id);
          if(x?.status==='preparing'&&!x.attempt?.localBackup){x.status='queued';x.attempt=null;x.reason='';}
          state.helpers[cid]={tabId:candidate.id,conversationId:cid,jobId:observing?j.id:null,url:c.url,owned:false,internal:false};
          if(!state.conversations[cid].paused)state.conversations[cid].reason='';
        });
        idle.delete(previous.tabId);
        // Do not destroy a frame with a dispatched/uncertain send. Reconcile first.
        if(!observing)try{await io.releaseBackground?.(previous.tabId);}catch{}
        s=await store.getState();c=s.conversations[cid];h=s.helpers[cid];jobs=s.jobs.filter(x=>x.conversationId===cid);
        j=jobs.find(x=>x.id===h.jobId)||jobs.find(x=>['preparing','submitting','uncertain'].includes(x.status));
        tab=candidate;break;
      }
    }
    if(h){
      if(!tab)try{tab=await io.getTab(h.tabId);}catch{}
      if(s.settings.unattended&&(tab?.discarded||tab?.frozen)&&!j&&!c.isNew&&c.kind!=='dot'&&io.ensureBackground){
        const replacement=await io.ensureBackground(c,jobs[0]);
        if(replacement){
          tab=replacement;h={tabId:tab.id,conversationId:cid,internal:true,jobId:null,url:c.url,owned:false};
          await change(state=>{state.helpers[cid]=h;});
        }
      }
      // Dots reuse the URL across main/Replies. Revalidate the live scope before
      // keeping a cached helper; another already-open tab may own the right thread.
      if(tab&&!await liveDotDestination(tab,c))tab=null;
      if(tab&&!tabMatches(tab,c,j||jobs[0])&&!(c.isNew&&j&&['submitting','uncertain'].includes(j.status)&&tab.id===j.attempt?.tabId))tab=null;
      if(!tab){
        if(j?.status==='preparing'){
          if((j.attempt?.stage||'model')==='model'&&!j.attempt?.localBackup){
            // Nothing has touched the editor: move the job to an internal surface safely.
            await change(state=>{const x=find(state,j.id);if(x?.status==='preparing'){x.status='queued';x.attempt=null;x.reason='';}});j=null;
          }else{
            await fail(j.id,'El editor cambió durante una subida. El mensaje y el borrador se conservan para revisión.');
          }
        }
        // After a click, keep the original attempt and only reconcile a receipt elsewhere.
        // Never turn a navigation into a second send or silently discard its backup.
        await change(state=>{delete state.helpers[cid];});idle.delete(h.tabId);h=null;
        s=await store.getState();c=s.conversations[cid];jobs=s.jobs.filter(x=>x.conversationId===cid);
        j=jobs.find(x=>['preparing','submitting','uncertain'].includes(x.status));
        if(j?.status==='preparing')return;
      }
    }
    if(!tab&&j?.attempt?.tabId&&['submitting','uncertain'].includes(j.status)){
      // Preserve the dispatched attempt, but do not pin receipt recovery to its
      // old tab when that tab now shows another thread sharing the same URL.
      try{const candidate=await io.getTab(j.attempt.tabId);if((tabMatches(candidate,c,j)||c.isNew)&&await liveDotDestination(candidate,c)){tab=candidate;h={tabId:tab.id,conversationId:cid,jobId:j.id,owned:false};await change(s=>{s.helpers[cid]=h;});}}catch{}
    }
    // No work means no unnecessary ChatGPT tab. A waiting response is observed without Stop.
    if(!tab){
      const reconciling=!!j&&['submitting','uncertain'].includes(j.status);
      if(!reconciling&&c.waiting&&(s.paused||c.paused))return;
      if(!reconciling&&!c.waiting&&(s.paused||c.paused||!jobs.some(x=>x.status==='queued')))return;
      tab=await ensureHelper(c,reconciling?j:jobs[0]);
      s=await store.getState();h=s.helpers[cid];
      if(h&&reconciling){await change(state=>{if(state.helpers[cid])state.helpers[cid].jobId=j.id;});h.jobId=j.id;}
    }
    if(!tab||!h)return;
    if(tab.discarded||tab.frozen){await note(cid,'El navegador ha suspendido esta pestaña. Las demás colas continúan.');return;}
    if(tab.status==='loading')return;
    const snap=await inspect(tab.id,c);
    if(c.isNew&&c.localId&&!j?.attempt&&snap.localId!==c.localId){await note(cid,'Has cambiado de chat nuevo. La cola se conserva sin enviar a otra conversación.');return;}
    if(!snap.ready){
      await note(cid,tab.cqFrame&&tab.createdAt&&now()-tab.createdAt>45000
        ?'ChatGPT no ha expuesto un editor en la vista interna. Puede haber bloqueado la carga o requerir iniciar sesión. No se cambiará tu chat.'
        :'Esperando a que cargue el editor de esta conversación');
      return;
    }
    if(String(c.reason||'').startsWith('Esperando al navegador:'))await note(cid,'');
    // Even a completed load may have been navigated manually. Never send into another chat.
    if(!c.isNew&&snap.pathId!==cid){await note(cid,'Esta pestaña está en otra conversación. La cola continúa al volver.');return;}
    const identity=mismatch(c,j||c.waiting||jobs[0],snap);
    if(identity){
      if(j?.status==='preparing')await fail(j.id,identity);
      else await note(cid,identity);
      return;
    }
    if(j&&['submitting','uncertain'].includes(j.status)){
      const withFiles=await io.page(tab.id,{cmd:'inspect',conversationId:cid,expectedFiles:j.files,receiptAfter:j.attempt?.beforeUser??null});
      if(!withFiles||mismatch(c,j,withFiles)||typeof withFiles!=='object'||(!c.isNew&&withFiles.pathId!==cid))return;
      const confirmed=confirmedReceipt(j,withFiles);
      if(confirmed){
        const {result:sent}=await change(s=>{
          if(!find(s,j.id))return null;
          const removed=acknowledge(s,j.id,confirmed,{...withFiles,target:withFiles.pathId?targetFromURL(withFiles.route,withFiles.pathId):null},now());
          const helper=Object.values(s.helpers).find(x=>x.tabId===tab.id);if(helper)helper.jobId=null;return removed;
        });
        if(sent){
          await endGuards(sent);await deleteUnreferenced([sent]);
          const previous=sent.attempt?.tabId;
          if(previous!==tab.id&&String(previous).startsWith('frame:'))try{await io.releaseBackground?.(previous);}catch{}
        }
      }else if(j.status==='submitting'&&now()-j.attempt.clickedAt>s.settings.ackMs){await fail(j.id,ACK_TIMEOUT_REASON,true);}
      return;
    }
    if(j?.status==='preparing'){
      const reason=gate(j,c,now());
      if(reason){
        if(!j.attempt.localBackup&&(j.attempt.stage||'model')==='model'){
          await mutateAttempt(j.id,(x,state)=>{x.status='queued';x.attempt=null;if(state.helpers[cid])state.helpers[cid].jobId=null;});
          await note(cid,reason);return;
        }
        await fail(j.id,reason+' Revisa la preparación interrumpida.');return;
      }
      if(snap.quota){await note(cid,'Cuota agotada. En espera de disponibilidad.');return;}
      if(j.expiresAt<=now()){await fail(j.id,'El plazo venció durante la preparación. Renueva el plazo antes de enviar.');return;}
      if(s.paused||c.paused||io.captureActive?.(cid))return;
      await prep(j,snap);return;
    }
    if(c.waiting){
      const w=c.waiting;
      if(w.flow?.budget&&!s.paused&&!c.paused&&(snap.interrupted||snap.recovery)&&snap.lastUser?.id===w.receiptId&&!w.countedFailure){
        await change(state=>{
          const lane=state.conversations[cid],current=lane?.waiting;
          if(current?.receiptId!==w.receiptId||!current.flow?.budget||current.countedFailure)return;
          current.countedFailure=true;current.flow.budget.errors++;
          const reason=exhausted(current.flow,now());
          if(reason){lane.paused=true;lane.reason=reason;current.finished=true;}
        });return;
      }
      if(w.flow&&!s.paused&&!c.paused&&exhausted(w.flow,now())){
        await change(state=>{
          const lane=state.conversations[cid],current=lane?.waiting;
          if(current?.receiptId===w.receiptId&&exhausted(current.flow,now())){
           lane.paused=true;lane.reason=exhausted(current.flow,now());current.finished=snap.state==='idle';
          }
        });return;
      }
      if(snap.interrupted&&!snap.recovery){await note(cid,'Respuesta incompleta. Revisa el último turno antes de continuar.');return;}
      if((w.flow||w.recurrence)&&(s.paused||c.paused)){
        const finished=!!(snap.state==='idle'&&snap.idleStable&&!snap.blocked&&snap.finalId&&snap.finalId!==w.beforeFinal&&snap.lastUser?.id===w.receiptId);
        if(!!w.finished!==finished)await change(state=>{const current=state.conversations[cid]?.waiting;if(current?.receiptId===w.receiptId)current.finished=finished;});
        return;
      }
      if(snap.quota){await note(cid,'Cuota agotada. Esperando a que ChatGPT retire el aviso.');return;}
      if(snap.recovery&&snap.lastUser?.id===w.receiptId){
        if(gate(w,c,now())||!s.settings.recovery||s.paused||c.paused||w.recovered||snap.text||snap.attachments?.count||snap.attachments?.unsupported){
          await note(cid,'Respuesta interrumpida. Revisa el último turno de ChatGPT.');return;
        }
        const {result:permit}=await change(state=>{
          const lane=state.conversations[cid],current=lane?.waiting;
          if(state.paused||lane?.paused||!state.settings.recovery||current?.receiptId!==w.receiptId||current.recovered)return false;
          current.recovered=true;return true;
        });
        if(permit&&!io.captureActive?.(cid))await io.page(tab.id,{cmd:'recoverTurn',account:c.account,action:snap.recovery,beforeUser:w.receiptId,conversationId:cid});
        return;
      }
      if(snap.state==='busy'){if(!w.sawBusy)await change(s=>{if(s.conversations[cid]?.waiting)s.conversations[cid].waiting.sawBusy=true;});return;}
      if(snap.lastUser?.id&&snap.lastUser.id!==w.receiptId){
        if(w.flow||w.recurrence){
          await change(state=>{const lane=state.conversations[cid];if(lane?.waiting?.receiptId===w.receiptId){
            delete lane.waiting.flow;delete lane.waiting.recurrence;lane.paused=true;lane.reason='Secuencia cancelada al cambiar el turno del chat.';}});
          return;
        }
        // A manual native message must not deadlock an otherwise finished conversation.
        if(snap.state==='idle'&&snap.idleStable&&!snap.blocked&&snap.finalId){await change(s=>{if(s.conversations[cid])s.conversations[cid].waiting=null;});}
        else return;
      }else if(snap.state==='idle'&&snap.idleStable&&!snap.blocked&&(w.sawBusy||(snap.finalId&&snap.finalId!==w.beforeFinal))){
        const node=w.flow?.nodes[w.flow.step-1];
        const reply=(w.flow?.network||node&&(node.yes||node.no))&&w.flow.left>1?await io.page(tab.id,{cmd:'readReply',account:c.account,conversationId:cid,beforeUser:w.receiptId,finalId:snap.finalId}):null;
        if(reply){
          const latest=await io.page(tab.id,{cmd:'inspect',conversationId:cid});
          if(!latest?.ready||mismatch(c,w,latest)||latest.pathId!==cid||latest.state!=='idle'||latest.blocked||latest.finalId!==snap.finalId||latest.lastUser?.id!==w.receiptId)return;
        }
        const mark=reply?.text&&node?await flowMark(w.flow,reply.text):null;
        const {result:finished}=await change(state=>{
          const lane=state.conversations[cid],current=lane?.waiting;
          if(!current||current.receiptId!==w.receiptId)return false;
          if((current.flow||current.recurrence)&&(state.paused||lane.paused))return false;
          if(current.flow&&current.flow.id!==w.flow?.id)return false;
          if(mark&&current.flow&&state.settings.loopGuard){
            const recent=current.flow.recent||[];
            if(recent.includes(mark)&&current.flow.reviewed!==snap.finalId){
              current.flow.reviewed=snap.finalId;current.finished=true;
              lane.paused=true;lane.reason='Respuesta repetida en el mismo paso. Revisa antes de reanudar el flujo.';return false;
            }
            current.flow.recent=[mark,...recent].slice(0,24);
          }
          if(!reconcileWait(state,cid,snap,now()))return false;
          if(current.flow||current.recurrence){
            try{nextStep(state,current,snap,reply,now());}
            catch(err){if(current.flow?.budget&&!current.countedFailure){current.flow.budget.errors++;current.countedFailure=true;}
             lane.waiting=current;lane.paused=true;lane.reason=exhausted(current.flow,now())||err.message;lane.interrupted=true;return false;}
          }
          return true;
        });if(!finished)return;
      }else return;
    }
    s=await store.getState();c=s.conversations[cid];jobs=s.jobs.filter(x=>x.conversationId===cid);
    if(!jobs.length){
      if(snap.state==='idle'&&snap.idleStable){if(tab.cqFrame)await io.releaseBackground?.(tab.id);await change(s=>{if(s.helpers[cid]?.tabId===tab.id)delete s.helpers[cid];});idle.delete(tab.id);}return;
    }
    const candidate=jobs[0];
    if(maintenance||maintained.has(cid)||s.paused||c.paused||c.waiting||candidate.status!=='queued'||io.captureActive?.(cid)||io.canStart?.()===false)return;
    if(gate(candidate,c,now())){await note(cid,gate(candidate,c,now()));return;}
    if(candidate.expiresAt<=now()){await note(cid,'Mensaje caducado. Renueva el plazo o retíralo en Todas las colas.');return;}
    if(candidate.notBefore>now())return;
    if(snap.interrupted){await note(cid,'Respuesta incompleta. Revisa el último turno antes de continuar.');return;}
    if(c.guardContext&&candidate.anchor&&candidate.anchor!==snap.lastUser?.id){
      if(snap.lastUser?.id&&candidate.contextConflict!==snap.lastUser.id)await change(state=>{
       const item=find(state,candidate.id);if(item?.status==='queued')item.contextConflict=snap.lastUser.id;
      });
      await note(cid,'Ha cambiado el último mensaje. Comprueba el contexto desde Todas las colas.');return;
    }
    if(!readyAfter(s,candidate)){await note(cid,'Esperando a que termine la otra cola.');return;}
    if(!available(s,cid)){await note(cid,'Esperando un turno libre.');return;}
    if(snap.quota){await note(cid,'Cuota agotada. Esperando a que ChatGPT retire el aviso.');return;}
    if(snap.recovery){await note(cid,'Revisa el turno interrumpido en ChatGPT.');return;}
    if(snap.oldUserscript){await fail(candidate.id,'Desactiva el userscript anterior y recarga ChatGPT.');return;}
    // Fresh internal contexts do not necessarily inherit the saved reasoning effort
    // or tool choice. Synchronize only the internal composer, never the user's one.
    // Finish an owned configuration menu even though that menu resets idleStable.
    if(tab.cqFrame&&(h.configuring||!sameConfiguration(candidate,snap,s.settings))){
      if(snap.state!=='idle'||io.busyHint?.(cid))return;
      if(!snap.lastUser?.id||!snap.finalId){await note(cid,'Esperando a cargar el último turno terminado en la vista interna.');return;}
      if(snap.attachments.count||snap.attachments.unsupported){await note(cid,'El contexto interno contiene adjuntos o referencias inesperados. Se conserva la cola.');return;}
      if(snap.blocked&&!(h.configuring&&snap.blocked==='Hay un menú o diálogo abierto')){await note(cid,snap.blocked);return;}
      if(!h.configuring){
        await change(state=>{if(state.helpers[cid]?.tabId===tab.id)state.helpers[cid].configuring={since:now(),retryAt:0};});
        h=(await store.getState()).helpers[cid];
      }
      if(h.configuring.retryAt>now())return;
      if(now()-h.configuring.since>45000){
        await note(cid,'No se pudo reproducir el modelo o las herramientas en la vista interna. La cola se conserva; al volver al chat se usará su editor.');
        await change(state=>{const helper=state.helpers[cid];if(helper?.configuring){helper.configuring.since=now()+30000;helper.configuring.retryAt=now()+30000;}});
        return;
      }
      await note(cid,'Ajustando el modelo y las herramientas del contexto interno');
      if((s.settings.preserveModel||candidate.flow)&&candidate.model){
        const result=await io.page(tab.id,{cmd:'model',conversationId:cid,model:candidate.model});
        if(result?.error){await note(cid,result.error);return;}
        if(!result?.done)return;
      }
      const result=await io.page(tab.id,{cmd:'options',conversationId:cid,options:candidate.options||[]});
      if(result?.error){await note(cid,result.error);return;}
      if(!result?.done)return;
      const closed=await io.page(tab.id,{cmd:'closeConfiguration',conversationId:cid});
      if(!closed?.done)return;
      await change(state=>{if(state.helpers[cid]?.tabId===tab.id)delete state.helpers[cid].configuring;});
      idle.delete(tab.id);return;
    }
    if(snap.blocked){await note(cid,snap.blocked);return;}
    if(c.kind==='dot'&&snap.state==='unknown'){await note(cid,'Esperando un estado de actividad verificable del dot. La cola no interpreta un indicador apagado como fin de respuesta.');return;}
    if(snap.state==='unknown'){await note(cid,'No se reconoce el estado del editor. Abre Ajustes y herramientas y comprueba la compatibilidad.');return;}
    if(!snap.idleStable||snap.state!=='idle'||io.busyHint?.(cid))return;
    if(tab.cqFrame&&(!snap.lastUser?.id||!snap.finalId)){await note(cid,'Esperando a cargar el último turno terminado en la vista interna.');return;}
    if(snap.attachments.count||snap.attachments.unsupported){await note(cid,'Se conservan los adjuntos y el contexto de tu borrador. La cola espera a que los envíes o retires.');return;}
    if(!sameConfiguration(candidate,snap,s.settings)){await note(cid,'El modelo o las herramientas cambiaron desde que se encoló el mensaje. No se modificarán tus controles automáticamente.');return;}
    if(!await live(candidate.id,'queued'))return;
    const initialQuestions=s.settings.questions,turnKey=JSON.stringify([candidate.id,candidate.editRevision||0,snap.lastUser?.id,snap.finalId]);
    if(candidate.grace?.key===turnKey&&candidate.grace.seconds===s.settings.delay&&candidate.grace.until>now()){
      io.wakeAt?.(cid,candidate.grace.until);return;
    }
    if(s.settings.questions&&c.kind!=='dot'&&snap.lastUser?.id&&c.approvedTurn!==turnKey){
      const answer=snap.finalId&&await io.page(tab.id,{cmd:'readReply',account:candidate.account||c.account||snap.account,conversationId:cid,beforeUser:snap.lastUser.id,finalId:snap.finalId});
      if(!answer?.text||answer.id!==snap.finalId||asks(answer.text)&&(!s.settings.decisionsOnly||isDecision(answer.text))){
        await change(state=>{
          const lane=state.conversations[cid],first=state.jobs.find(x=>x.conversationId===cid);
          if(!lane||lane.paused||state.paused||!state.settings.questions||first?.id!==candidate.id||first.status!=='queued')return;
          lane.paused=true;lane.question=turnKey;lane.reviewAt=now();
          lane.reason=answer?.text?'ChatGPT parece pedir una aclaración. Revisa el chat y reanuda esta cola.':'No se pudo verificar la respuesta. Revisa el chat y reanuda esta cola.';
        });return;
      }
    }

    let resolved=candidate.text,issue='',stop='',digest;
    if(candidate.link){
      const reply=await io.page(tab.id,{cmd:'readReply',account:candidate.account||c.account||snap.account,conversationId:cid,beforeUser:snap.lastUser?.id,finalId:snap.finalId});
      try{
        resolved=resolveReply(candidate,c,snap,reply);
        if(candidate.run){
          digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(reply.text.trim().toLowerCase().replace(/\s+/g,' '))))).join('.');
          stop=stopReason(candidate.run,reply.text,c.previousDigest?.id===candidate.run.id&&c.previousDigest.value===digest,s.settings.questions&&s.settings.decisionsOnly&&!isDecision(reply.text)||c.approvedTurn===turnKey);
        }
      }catch(e){issue=e.message;}
    }
    if(candidate.boundReply&&(candidate.boundReply.user!==snap.lastUser?.id||candidate.boundReply.final!==snap.finalId))issue='La respuesta vinculada ha cambiado. Revisa el mensaje.';

    const transition=await change(s=>{
      const x=find(s,candidate.id);if(!x||x.status!=='queued'||s.paused||s.conversations[cid]?.paused||io.captureActive?.(cid))return;
      if(x.conversationId!==cid||s.jobs.find(k=>k.conversationId===cid)!==x||x.editRevision!==candidate.editRevision||x.notBefore>now())return;
      if(gate(x,s.conversations[cid],now())||!available(s,cid)||!readyAfter(s,x)||x.expiresAt<=now()||s.settings.questions!==initialQuestions)return;
      if(!stop&&!issue&&waitGrace(x,s.settings,turnKey,now())){
        s.conversations[cid].reason='Envío pendiente de confirmación automática.';return x.grace.until;
      }
      delete s.conversations[cid].approvedTurn;
      s.conversations[cid].reason='';
      if(stop){
        const removed=s.jobs.filter(k=>k.run?.id===x.run.id);
        if(removed.some(j=>j.status!=='queued'||j.files.length||j.conversationId!==cid)){
          s.conversations[cid].paused=true;s.conversations[cid].reason='Revisa la secuencia modificada.';return;
        }
        s.jobs=s.jobs.filter(k=>k.run?.id!==x.run.id);
        const lane=s.conversations[cid];lane.reason=stop;lane.completedAt=now();
        if(stop!=='Objetivo detectado'){lane.paused=true;lane.interrupted=true;}
        return;
      }
      if(digest)s.conversations[cid].previousDigest={id:x.run.id,value:digest};
      if(issue){x.planBlocked=true;x.status='error';x.reason=issue;s.conversations[cid].paused=true;s.conversations[cid].reason=issue;return;}
      if(x.link){
        x.boundReply={user:snap.lastUser.id,final:snap.finalId};x.text=resolved;x.doc=null;delete x.link;
      }
      if(mismatch(s.conversations[cid],x,snap))return;
      if(snap.account){s.conversations[cid].account??=snap.account;x.account??=snap.account;}
      markPreparing(s,x.id,tab.id,snap,now()).attempt.stage='model';if(s.helpers[cid])s.helpers[cid].jobId=x.id;
    });
    if(transition.result)io.wakeAt?.(cid,transition.result);
  }
  const retryDelay=new Map();
  async function tick(){
    if(maintenance)return;
    await retryFileCleanup();
    let s=await store.getState();
    if(s.undoChange?.expires<=now())await change(state=>{if(state.undoChange?.expires<=now())delete state.undoChange;});
    if(s.removals?.some(r=>r.expires<=now())){
      const {result:expired}=await change(state=>{
        const cutoff=now(),items=(state.removals||[]).filter(r=>r.expires<=cutoff);
        state.removals=(state.removals||[]).filter(r=>r.expires>cutoff);
        return items.map(r=>r.job);
      });
      await deleteUnreferenced(expired);s=await store.getState();
    }
    if(s.version!==4||s.helper||!s.helpers){await change(migrateState);s=await store.getState();}
    const ids=new Set([...s.jobs.map(j=>j.conversationId),...Object.keys(s.helpers),...Object.keys(s.conversations).filter(id=>s.conversations[id].waiting)]);
    const score=id=>s.conversations[id]?.rank??s.conversations[id]?.priority??0;
    const ordered=[...ids].sort((a,b)=>score(b)-score(a));
    for(const id of retryDelay.keys())if(!ids.has(id))retryDelay.delete(id);
    const work=[];
    for(const cid of ordered){
      if(running.has(cid)||maintained.has(cid))continue;
      const retry=retryDelay.get(cid);
      if(retry?.until>now()&&!s.jobs.some(j=>j.conversationId===cid&&j.attempt))continue;
      running.add(cid);
      work.push((async()=>{
        try{await lane(cid);retryDelay.delete(cid);}catch(e){
          const state=await store.getState(),j=state.jobs.find(x=>x.conversationId===cid&&['preparing','submitting'].includes(x.status));
          if(e?.code==='PAGE_UNAVAILABLE'){
            if(!j){const ms=Math.min(30000,(retry?.ms||500)*2);retryDelay.set(cid,{ms,until:now()+ms});}
            // Only an explicitly unexecuted SEND can be returned to the queue. An
            // expired INSPECT is never proof that an earlier click did not happen.
            if(j&&e.notStarted&&['send','localSend'].includes(e.command)&&j.status==='submitting'){
              await tidy({...j,status:'preparing'});
              await change(s=>{const x=find(s,j.id);if(x?.status==='submitting'){x.status='queued';x.attempt=null;x.reason='';}});
            }
            await note(cid,'Esperando al navegador: '+e.message);
          }
          else if(j)await fail(j.id,e.message,j.status==='submitting');
          else await note(cid,'Esperando al navegador: '+String(e.message).slice(0,250));
        }finally{running.delete(cid);}
      })());
      if(s.settings.parallel)await work.at(-1);
    }
    await Promise.all(work);
  }
  return {steer,cleanup:ids=>deleteUnreferenced([{files:ids.map(id=>({id}))}]),tick,clear,remove,plan,move,discard,undo,confirmDelivered,pause,resume,retry,uploadResult,change,emit,
    // Enqueue cleanup atomically, even when an EDIT_BEGIN has not committed yet.
    abandonTabEdits:tabId=>change(s=>abandonTabEdits(s,tabId)),
    reconcileUIEdits:async runtime=>{
      const owners=uiEditOwners(await store.getState());if(!owners.length||typeof runtime?.getContexts!=='function')return;
      let contexts;try{contexts=await runtime.getContexts({});}catch{return;}
      if(!Array.isArray(contexts))return;
      const missing=missingUIEditOwners(owners,contexts);if(missing.length)return change(s=>abandonOwnerEdits(s,missing));
    },
    ackEdit:async p=>(await change(s=>acknowledgeQueueEdit(s,p))).result,
    beginEdit:async p=>(await change(s=>beginQueueEdit(s,p))).result,
    endEdit:async p=>(await change(s=>endQueueEdit(s,p))).result};
}
