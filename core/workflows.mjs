import {version} from './review.mjs';
import {planJob} from './plans.mjs';
import {addJob} from './model.mjs';

export function schedulePlan(s,p,files,now){
 const existing=p.requestId&&s.jobs.find(j=>j.requestId===p.requestId);
 if(existing)return {id:existing.id,removed:[]};
 const count=p.count??1;
 if(p.id&&s.jobs.some(j=>j.id===p.id&&(j.flow||j.recurrence)))throw Error('Retira la secuencia antes de cambiar el destino.');
 if(p.id&&s.jobs.find(j=>j.id===p.id)?.run)throw Error('Retira la repetición o edita el texto desde la lista.');
 if(!Number.isInteger(count)||count<1||count>10)throw Error('Elige entre 1 y 10 turnos.');
 if(p.text.includes('{{contador}}')){
  s.templateCounter=(s.templateCounter||0)+1;p={...p,text:p.text.replaceAll('{{contador}}',String(s.templateCounter))};
 }
 const result=planJob(s,p,files,now),first=s.jobs.find(j=>j.id===result.id);
 if(p.mode==='update'&&s.jobs.some(j=>j.link?.previous===first.id&&j.conversationId!==first.conversationId))throw Error('Retira primero los mensajes vinculados.');
 if(p.after){
  const other=s.conversations[p.after];
  if(!other||p.after===first.conversationId||!s.jobs.some(j=>j.conversationId===p.after)&&!other.waiting)
   throw Error('Selecciona otra cola activa.');
  first.after=p.after;
 }else delete first.after;
 if(count>1){
  if(p.mode!=='create'||s.conversations[first.conversationId].kind==='dot')throw Error('Crea la secuencia en un chat estándar.');
  if(typeof p.stop!=='string'||p.stop.length>200)throw Error('Revisa el texto de parada.');
  let prev=first;
  for(let i=2;i<=count;i++){
   const j=addJob(s,{target:s.conversations[first.conversationId],text:'Continúa',files:[],model:first.model},now);
   j.run={id:first.id,index:i,count,stop:p.stop.trim()};
   j.link={previous:prev.id,condition:'',negative:false};prev=j;
  }
 }
 checkCycles(s);
 return result;
}
function checkCycles(s){
 const edges=new Map(),seen=new Set(),path=new Set();
 for(const j of s.jobs)if(j.after){
  if(!edges.has(j.conversationId))edges.set(j.conversationId,[]);
  edges.get(j.conversationId).push(j.after);
 }
 function visit(id){
  if(path.has(id))throw Error('Dos colas quedarían esperando una a la otra.');
  if(seen.has(id))return;
  path.add(id);for(const n of edges.get(id)||[])visit(n);
  path.delete(id);seen.add(id);
 }
 for(const id of edges.keys())visit(id);
}
export function readyAfter(s,j){
 if(!j.after)return true;
 const c=s.conversations[j.after];
 return !!c&&!c.waiting&&!c.paused&&!s.jobs.some(x=>x.conversationId===j.after)&&
  !!c.completedJob&&c.completedJob===c.lastDelivery?.jobId&&!c.interrupted;
}
export function available(s,id){
 const limit=s.settings.parallel;
 if(!limit)return true;
 const active=new Set(Object.values(s.conversations).filter(c=>c.waiting&&!c.waiting.finished).map(c=>c.id));
 for(const j of s.jobs)if(['preparing','submitting','uncertain'].includes(j.status))active.add(j.conversationId);
 return active.has(id)||active.size<limit;
}
export function stopReason(run,text,prior,ignoreQuestion=false){
 const clean=text.trim().toLowerCase().replace(/\s+/g,' ');
 if(run.stop&&clean.includes(run.stop.toLowerCase().replace(/\s+/g,' ')))return 'Objetivo detectado';
 if(!ignoreQuestion&&(clean.endsWith('?')||clean.includes('¿')||/necesito (?:tu|que)|requiere (?:tu |una )?(?:confirmación|intervención)|please (?:confirm|provide)|i need (?:your|you to)|\bconfirmas\b/.test(clean)))return 'Posible solicitud de intervención';
 if(prior)return 'Respuesta repetida';
 return '';
}
export function batch(s,p,now){
 if(p.requestId&&s.batchIds?.includes(p.requestId))return;
 const ids=new Set(p.ids),jobs=s.jobs.filter(j=>ids.has(j.id));
 if(!jobs.length||jobs.length!==ids.size||jobs.some(j=>j.status!=='queued'||j.attempt||s.conversations[j.conversationId].editPause))throw Error('La selección cambió. Vuelve a revisarla.');
 const c=s.conversations[p.destination];
 if(['move','copy'].includes(p.action)&&(!c||c.isNew||c.kind==='dot'||c.editPause))throw Error('Elige un chat estándar disponible.');
 for(const j of jobs){
  if(p.action==='remove'){
   (s.removals??=[]).push({job:j,index:s.jobs.indexOf(j),expires:now+(s.settings.archive?86400000:15000)});
   s.jobs.splice(s.jobs.indexOf(j),1);s.conversations[j.conversationId].interrupted=true;
  }else if(p.action==='prefix'){
   if(!p.prefix?.trim()||j.text.length+p.prefix.length>2000000)throw Error('Revisa el prefijo.');
   version(j);j.text=p.prefix+j.text;j.doc=null;j.editRevision=(j.editRevision||0)+1;
  }else if(['move','copy'].includes(p.action)){
   if(j.flow||j.recurrence||j.link||j.run||j.boundReply||j.after||s.jobs.some(x=>x.link?.previous===j.id))throw Error('Revisa primero los enlaces de la secuencia.');
   const copy=addJob(s,{target:c,text:j.text,files:j.files,model:j.model,options:j.options},now);
   if(j.account&&c.account&&c.account!==j.account)throw Error('El destino pertenece a otra cuenta.');
   if(j.account)copy.account=j.account;
   if(j.expiresAt)copy.expiresAt=j.expiresAt;
   copy.doc=j.doc||null;
   if(p.action==='move'&&j.versions)copy.versions=j.versions;
   copy.notBefore=j.notBefore||0;
   if(p.action==='move'){s.conversations[j.conversationId].interrupted=true;s.jobs.splice(s.jobs.indexOf(j),1);}
  }else throw Error('Acción desconocida.');
 }
 if(p.requestId)s.batchIds=[p.requestId,...(s.batchIds||[])].slice(0,200);
 checkCycles(s);
}
