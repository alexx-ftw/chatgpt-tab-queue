export function asks(text){
 const tail=String(text).replace(/```[\s\S]*?```/g,'').replace(/^\s*>.*$/gm,'').trim().slice(-800);
 return /[?？][\s*_)"»]*$/.test(tail)||/(?:^|[.!]\s+|\n)(?:necesito (?:que (?:me )?(?:confirmes|indiques|digas)|tu confirmación)|confirma (?:si|qué)|elige (?:una|entre)|please (?:choose|confirm|specify)|i need your (?:input|confirmation))\b/i.test(tail);
}
export function conflicts(jobs){
 const seen=new Map(),ids=new Set();
 for(const j of jobs){
  const m=/^(no |don't |do not )?(borra|elimina|publica|envía|instala|cambia|edita|delete|send|publish|install|change|edit)\s+(.+)$/i.exec(j.text.trim().toLowerCase().replace(/^no (borres|elimines|publiques|envíes|instales|cambies|edites) /,(_,v)=>'no '+({borres:'borra',elimines:'elimina',publiques:'publica',envíes:'envía',instales:'instala',cambies:'cambia',edites:'edita'}[v])+' ').replace(/[.!]+$/,'').replace(/\s+/g,' '));
  if(!m)continue;
  const k=m[2]+' '+m[3];
  if(!seen.has(k))seen.set(k,[[],[]]);
  seen.get(k)[Number(!!m[1])].push(j.id);
 }
 for(const [yes,no] of seen.values())if(yes.length&&no.length)for(const id of [...yes,...no])ids.add(id);
 return ids;
}
export function version(j){
 if(j.text.length>100000)return;
 j.versions=[{text:j.text,at:Date.now()},...(j.versions||[])].slice(0,5);
}
export function reviewAction(s,p,now){
 const j=s.jobs.find(x=>x.id===p.id),c=s.conversations[j?.conversationId];
 if(!j||!c||c.editPause||j.attempt||j.status!=='queued'||(j.editRevision||0)!==p.revision)throw Error('El pendiente cambió. Vuelve a abrirlo.');
 if(p.action==='expire'){
  if(![0,15,60,240,1440].includes(p.minutes))throw Error('Plazo no válido.');
  if(p.minutes)j.expiresAt=now+p.minutes*60000;else delete j.expiresAt;
 }else if(p.action==='restore'){
  const prior=j.versions?.[p.index];if(!prior||prior.at!==p.at)throw Error('Versión no disponible.');
  version(j);j.text=prior.text;j.doc=null;c.paused=true;c.reason='Versión restaurada. Comprueba el mensaje antes de continuar.';
 }else throw Error('Acción no disponible.');
 j.editRevision=p.revision+1;
}
const fingerprint=(s,ids)=>JSON.stringify([
 ids.map(id=>[id,s.conversations[id]?.lastDelivery?.jobId,s.conversations[id]?.waiting?.receiptId,s.conversations[id]?.interrupted]),
 s.jobs.filter(j=>ids.includes(j.conversationId)).map(({grace,...j})=>j)
]);
export function reversible(s,ids,label,fn,now){
 const lanes=[...new Set(ids)],before=s.jobs.filter(j=>lanes.includes(j.conversationId));
 const eligible=before.length&&before.every(j=>['queued','held'].includes(j.status)&&!j.attempt)&&JSON.stringify(before).length<=3000000;
 const jobs=eligible?structuredClone(before):null;
 const order=s.jobs.map(j=>j.id);
 const flags=lanes.map(id=>s.conversations[id]?.interrupted);
 const result=fn();
 delete s.undoChange;
 if(jobs)s.undoChange={token:crypto.randomUUID(),label,lanes,jobs,order,flags,expires:now+(label==='Retirada'?15000:60000),after:fingerprint(s,lanes)};
 return result;
}
export function validUndo(s,now){
 const u=s.undoChange;
 return u&&u.order&&u.flags&&u.expires>now&&u.lanes.every(id=>s.conversations[id]&&!s.conversations[id].editPause)&&u.after===fingerprint(s,u.lanes);
}
export function restoreChange(s,token,now){
 const u=s.undoChange;
 if(!validUndo(s,now)||u.token!==token)throw Error('La cola ha cambiado o el plazo ha terminado.');
 const ids=new Set(u.jobs.map(j=>j.id));
 if(s.jobs.some(j=>!u.lanes.includes(j.conversationId)&&ids.has(j.id)))throw Error('El destino ha cambiado.');
 if(u.label==='Retirada'&&u.jobs.some(j=>!s.jobs.some(x=>x.id===j.id)&&!s.removals?.some(r=>r.job.id===j.id&&r.expires>now)))throw Error('Ya no están disponibles los archivos.');
 const current=new Map(s.jobs.map(j=>[j.id,j]));
 const original=new Map(u.jobs.map(j=>[j.id,j]));
 const others=s.jobs.filter(j=>!u.lanes.includes(j.conversationId));
 // Preserve the live order of other chats. Restore affected rows at their original boundaries.
 const result=[];let n=0;
 for(const id of u.order){
  const job=original.get(id);if(job)delete job.grace;
  if(job)result.push(job.status==='held'?current.get(id):{...job,editRevision:(job.editRevision||0)+2});
  else if(current.has(id)&&n<others.length)result.push(others[n++]);
 }
 s.jobs=result.concat(others.slice(n));
 s.removals=(s.removals||[]).filter(r=>!ids.has(r.job.id));
 for(const id of u.lanes){
  const c=s.conversations[id];c.interrupted=u.flags[u.lanes.indexOf(id)];c.paused=true;c.reason='Cambio deshecho. Revisa antes de reanudar.';
 }
 delete s.undoChange;
}
