import {interruptQueueEdits} from './editing.mjs';
import {openDB,getState,checksum} from './db.mjs';
import {hours} from './run.mjs';
import {blocked} from './network.mjs';
import {targetFromURL,migrateState,addJob} from './model.mjs';
const LIMIT=256*1024*1024;
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const done=tx=>new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Importación cancelada'));tx.onerror=()=>reject(tx.error);});
const encoded=bytes=>{const a=new Uint8Array(bytes);let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return btoa(s);};
function safeKeys(value){
 if(!value||typeof value!=='object')return;
 for(const [k,v] of Object.entries(value)){if(['__proto__','prototype','constructor'].includes(k))throw Error('La copia contiene claves no admitidas.');safeKeys(v);}
}
/** Validate completely before opening any write transaction. Never auto-resume imported jobs. */
export function validateBackup(data){
 safeKeys(data);
 if(data?.format!=='chatgpt-queue-backup'||data.version!==1||!Array.isArray(data.state?.jobs)||!Array.isArray(data.files)||!Array.isArray(data.parts))throw Error('Copia de cola no válida.');
 const s=structuredClone(data.state);delete s.removals;delete s.failures;delete s.requests;delete s.batchIds;delete s.events;delete s.undoChange;for(const j of s.jobs)delete j.versions;
 if(!s.conversations||typeof s.conversations!=='object'||!s.aliases||typeof s.aliases!=='object'||!Array.isArray(s.history)||!s.settings||data.files.length>10000||s.jobs.length>10000)throw Error('Estructura de copia no válida.');
 const ids=new Set(),needed=new Set();
 for(const [id,c] of Object.entries(s.conversations)){
  const target=targetFromURL(c.url,c.id);
  if(c.id!==id||target.id!==id)throw Error('La copia contiene un destino de conversación inválido.');
  // Routing metadata is derived from the validated destination, never trusted
  // from a backup. In particular, dots cannot gain hidden-frame transport.
  if(c.waiting){delete c.waiting.flow;delete c.waiting.recurrence;}
  if(c.hours)c.hours=hours(c.hours.from,c.hours.to);
  c.isNew=target.isNew;
  if(target.kind)c.kind=target.kind;else delete c.kind;
 }
 s.settings.localDrafts=false;s.settings.channel=false;s.settings.snapshots=false;s.settings.recovery=false;s.settings.archive=false;s.settings.monitor=false;
 s.settings.parallel=0;s.settings.notifications=false;s.settings.unattended=false;
 for(const j of s.jobs){
  if(blocked(j)){j.status='held';j.reason='Dependencias pendientes. Revisa el texto recuperado.';}
  delete j.grace;delete j.flow;delete j.recurrence;
  if(j.after&&(!s.conversations[j.after]||typeof j.after!=='string'||j.after===j.conversationId))throw Error('Dependencia de chat no válida.');
  if(j.run&&(!Number.isInteger(j.run.index)||!Number.isInteger(j.run.count)||j.run.index<2||j.run.index>j.run.count||j.run.count>10||typeof j.run.id!=='string'||typeof j.run.stop!=='string'||j.run.stop.length>200||(!j.link&&!j.boundReply)))throw Error('Secuencia no válida.');
  if(j.expiresAt!==undefined&&(!Number.isSafeInteger(j.expiresAt)||j.expiresAt<1||j.expiresAt>8640000000000000))throw Error('Caducidad no válida.');
  if(j.notBefore!==undefined&&(!Number.isSafeInteger(j.notBefore)||j.notBefore<0||j.notBefore>8640000000000000))throw Error('Fecha de envío no válida.');
  if(j.link!=null&&(typeof j.link.previous!=='string'||!j.link.previous||typeof j.link.condition!=='string'||j.link.condition.length>500||typeof j.link.negative!=='boolean'))throw Error('Condición de envío no válida.');
  if(typeof j.id!=='string'||ids.has(j.id)||!s.conversations[j.conversationId]||typeof j.text!=='string'||j.text.length>2000000||!Array.isArray(j.files)||j.files.length>80||!['queued','held','preparing','submitting','uncertain','error'].includes(j.status))throw Error('Mensaje no válido en la copia.');
  ids.add(j.id);for(const f of j.files)needed.add(f.id);
 }
 const files=new Map(),parts=[],sums=new Map(),next=new Map();let total=0;
 for(const f of data.files){
  if(typeof f.id!=='string'||files.has(f.id)||!needed.has(f.id)||!Number.isSafeInteger(f.size)||f.size<0||!f.ready||typeof f.name!=='string')throw Error('Archivo no válido en la copia.');
  total+=f.size;if(total>LIMIT)throw Error('La copia supera los 256 MiB de transferencia.');files.set(f.id,structuredClone(f));sums.set(f.id,0);next.set(f.id,0);
 }
 for(const p of data.parts){
  if(!files.has(p.fileId)||p.index!==next.get(p.fileId)||typeof p.data!=='string'||p.data.length>360000)throw Error('Bloques de archivo incompletos o fuera de orden.');
  const bytes=Uint8Array.from(atob(p.data),c=>c.charCodeAt(0)).buffer;parts.push({fileId:p.fileId,index:p.index,bytes});sums.set(p.fileId,sums.get(p.fileId)+bytes.byteLength);next.set(p.fileId,p.index+1);
 }
 for(const j of s.jobs)for(const f of j.files){if(!files.has(f.id)||files.get(f.id).size!==f.size||sums.get(f.id)!==f.size||files.get(f.id).name!==f.name)throw Error('Falta un archivo completo de la cola.');}
 migrateState(s);interruptQueueEdits(s);for(const j of s.jobs){if(j.status==='submitting'){j.status='uncertain';j.reason='Posible envío anterior a la transferencia. Comprueba el historial.';}else if(j.status==='preparing'){j.status='error';j.reason='Preparación interrumpida. El borrador se conserva.';}}s.helpers={};s.helper=null;s.revision=(Number(s.revision)||0)+1;
  for(const j of s.jobs)if(j.status==='queued'){
   j.status='held';j.reason='Mensaje importado. Comprueba el historial antes de enviarlo.';
  }
 for(const j of s.jobs)if(s.conversations[j.conversationId].isNew){j.status='held';j.reason='Este chat nuevo no tenía URL. Recupera el mensaje desde la vista de cola.';j.sourceTabId=null;}
 return {state:s,files:[...files.values()],parts};
}
export async function exportBackup(automatic=false){
 const initial=await getState();
 if(initial.jobs.some(j=>['preparing','submitting'].includes(j.status)))throw Error('Espera a que termine el envío en curso antes de exportar.');
 const ids=new Set(initial.jobs.flatMap(j=>j.files.map(f=>f.id)));
 const total=[...new Map(initial.jobs.flatMap(j=>j.files.map(f=>[f.id,f.size]))).values()].reduce((n,size)=>n+size,0);if(total>LIMIT)throw Error('La transferencia admite hasta 256 MiB. No se ha modificado la cola.');
 if(automatic&&total>16*1024*1024)throw Error('Copia automática limitada a 16 MiB de archivos.');
 const db=await openDB(),tx=db.transaction(['meta','files','parts'],'readonly');
 const [state,allFiles,allParts]=await Promise.all([request(tx.objectStore('meta').get('state')),request(tx.objectStore('files').getAll()),Promise.all([...ids].map(id=>request(tx.objectStore('parts').index('fileId').getAll(id)))).then(a=>a.flat())]);
 const out={format:'chatgpt-queue-backup',version:1,createdAt:new Date().toISOString(),state:state||initial,files:allFiles.filter(f=>ids.has(f.id)),parts:allParts.filter(p=>ids.has(p.fileId)).sort((a,b)=>a.fileId.localeCompare(b.fileId)||a.index-b.index).map(p=>({fileId:p.fileId,index:p.index,data:encoded(p.bytes)}))};
 if(automatic){
  out.state.draftBackups={};out.state.history=[];out.state.helpers={};
  for(const c of Object.values(out.state.conversations)){c.waiting=null;delete c.previousDigest;}
  for(const j of out.state.jobs){if(blocked(j)){j.status='held';j.reason='Dependencias pendientes. Revisa el texto recuperado.';}delete j.flow;delete j.recurrence;if(j.run||j.link||j.boundReply||j.after){j.status='held';j.reason='Revisa el enlace o la condición de la copia antes de reintentar.';}delete j.run;delete j.link;delete j.boundReply;delete j.after;}
 }
 delete out.state.batchIds;delete out.state.undoChange;for(const j of out.state.jobs)delete j.versions;delete out.state.removals;delete out.state.failures;
 validateBackup(out);
 if((await getState()).revision!==out.state.revision)throw Error('La cola cambió durante la exportación. Repite la operación.');
 return out;
}
async function verified(data){
 const incoming=validateBackup(data);
 for(const f of incoming.files){
  const chunks=incoming.parts.filter(p=>p.fileId===f.id);
  const hashes=[];
  for(const part of chunks)hashes.push(await checksum(part.bytes));
  if(f.hashes&&JSON.stringify(f.hashes)!==JSON.stringify(hashes))throw Error('La copia contiene un adjunto dañado.');
  const signature=await checksum(new TextEncoder().encode(hashes.join('')));
  if(f.signature&&signature!==f.signature||incoming.state.jobs.some(j=>j.files.some(x=>x.id===f.id&&x.signature&&x.signature!==signature)))throw Error('La copia contiene un adjunto dañado.');
  f.next=chunks.length;f.hashes=hashes;f.signature=signature;
  for(const j of incoming.state.jobs)for(const item of j.files)if(item.id===f.id)item.signature=f.signature;
 }
 return incoming;
}
export async function importBackup(data){
 if(globalThis.navigator?.locks)return navigator.locks.request('cq-import-or-recover',()=>installBackup(data));
 return installBackup(data);
}
async function installBackup(data){
 const incoming=await verified(data);
 const db=await openDB(),tx=db.transaction(['meta','files','parts'],'readwrite'),end=done(tx);
 try{
  const meta=tx.objectStore('meta'),current=await request(meta.get('state'));
  if(current?.removals?.length||current?.jobs?.length||Object.keys(current?.draftBackups||{}).length||Object.values(current?.conversations||{}).some(c=>c.waiting))throw Error('Importa en una instalación sin cola ni borradores guardados. No se sobrescribirá nada.');
  for(const f of incoming.files)tx.objectStore('files').put(f);
  for(const p of incoming.parts)tx.objectStore('parts').put(p);
  incoming.state.paused=!!current?.paused;
  incoming.state.reason=current?.reason||'';
  for(const c of Object.values(incoming.state.conversations)){
   c.paused=!!current?.conversations?.[c.id]?.paused;
   c.reason=c.paused?'Pausa manual':'';
  }
  meta.put(incoming.state,'state');await end;return incoming.state.jobs.length;
 }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
}

// Stage fresh attachment IDs, then publish only one held job through the
// coordinator. A failed restore cannot overwrite a live attachment.
export async function recoverOne(data,id,change){
 return navigator.locks.request('cq-import-or-recover',()=>restoreHeld(data,id,change));
}
async function restoreHeld(data,id,change){
 const job=data.state.jobs.find(j=>j.id===id);
 if(!job)throw Error('Esta copia ha cambiado.');
 const ids=new Set(job.files.map(f=>f.id));
 const {state,files,parts}=await verified({...data,state:{...data.state,jobs:[job]},files:data.files.filter(f=>ids.has(f.id)),parts:data.parts.filter(p=>ids.has(p.fileId))});
 const c=state.conversations[job.conversationId],target=targetFromURL(c.url,c.id);
 if(target.isNew)throw Error('Este mensaje aún no tenía destino. Copia el texto desde la vista previa.');
 const mapping=new Map(files.map(f=>[f.id,crypto.randomUUID()]));
 const attachments={
  files:files.map(f=>({...f,id:mapping.get(f.id),owner:'recovered',createdAt:Date.now()})),
  parts:parts.map(p=>({...p,fileId:mapping.get(p.fileId)}))
 };
 const {result}=await change(s=>{
  if(!s.settings.snapshots)throw Error('Las copias están desactivadas.');
  if(s.jobs.some(j=>j.id===id||j.recoveredFrom===id))throw Error('Este mensaje sigue en la cola.');
  const current=s.conversations[c.id];
  if(s.aliases[c.id]&&s.aliases[c.id]!==c.id||current?.account&&job.account&&current.account!==job.account)throw Error('El destino ha cambiado.');
  const j=addJob(s,{target:{...target,title:c.title},text:job.text,doc:job.doc,model:job.model,options:job.options,account:job.account||c.account,hold:true,files:job.files.map(f=>({...f,id:mapping.get(f.id)}))});
  j.recoveredFrom=id;j.reason='Recuperado para revisión. Comprueba el historial antes de reactivar.';
  return j.id;
 },attachments);
 return result;
}
