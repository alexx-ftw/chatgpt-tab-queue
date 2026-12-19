export function asks(text){
 const tail=String(text).replace(/```[\s\S]*?```/g,'').replace(/^\s*>.*$/gm,'').trim().slice(-800);
 return /[?？][\s*_)"»]*$/.test(tail)||/(?:^|[.!]\s+|\n)(?:necesito (?:que (?:me )?(?:confirmes|indiques|digas)|tu confirmación)|confirma (?:si|qué)|elige (?:una|entre)|please (?:choose|confirm|specify)|i need your (?:input|confirmation))\b/i.test(tail);
}
export function conflicts(jobs){
 const seen=new Map(),ids=new Set();
 for(const j of jobs){
  const m=/^(no |don't |do not )?(borra|elimina|publica|envía|instala|cambia|edita|delete|send|publish|install|change|edit)\s+(.+)$/i.exec(j.text.trim().toLowerCase().replace(/^no (borres|elimines|publiques|envíes|instales|cambies|edites) /,(_,v)=>'no '+({borres:'borra',elimines:'elimina',publiques:'publica',envíes:'envía',instales:'instala',cambies:'cambia',edites:'edita'}[v])+' ').replace(/[.!]+$/,'').replace(/\s+/g,' '));
  if(!m)continue;
  const k=m[2]+' '+m[3],prev=seen.get(k);
  if(prev&&prev.negative!==!!m[1]){ids.add(prev.id);ids.add(j.id);}
  seen.set(k,{id:j.id,negative:!!m[1]});
 }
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
 ids.map(id=>[id,s.conversations[id]?.lastDelivery?.jobId,s.conversations[id]?.waiting?.receiptId]),
 s.jobs.filter(j=>ids.includes(j.conversationId)).map(j=>[j.id,j.conversationId,j.status,j.editRevision,j.anchor,j.notBefore,j.expiresAt,j.files.map(f=>f.id)])
]);
export function reversible(s,ids,label,fn,now){
 const lanes=[...new Set(ids)],before=s.jobs.filter(j=>lanes.includes(j.conversationId));
 const eligible=before.length&&before.every(j=>j.status==='queued'&&!j.attempt)&&JSON.stringify(before).length<=3000000;
 const jobs=eligible?structuredClone(before):null;
 const result=fn();
 delete s.undoChange;
 if(jobs)s.undoChange={token:crypto.randomUUID(),label,lanes,jobs,expires:now+(label==='Retirada'?15000:60000),after:fingerprint(s,lanes)};
 return result;
}
export function validUndo(s,now){
 const u=s.undoChange;
 return u&&u.expires>now&&u.lanes.every(id=>s.conversations[id]&&!s.conversations[id].editPause)&&u.after===fingerprint(s,u.lanes);
}
export function restoreChange(s,token,now){
 const u=s.undoChange;
 if(!validUndo(s,now)||u.token!==token)throw Error('La cola ha cambiado o el plazo ha terminado.');
 const ids=new Set(u.jobs.map(j=>j.id));
 if(s.jobs.some(j=>!u.lanes.includes(j.conversationId)&&ids.has(j.id)))throw Error('El destino ha cambiado.');
 if(u.label==='Retirada'&&u.jobs.some(j=>!s.jobs.some(x=>x.id===j.id)&&!s.removals?.some(r=>r.job.id===j.id&&r.expires>now)))throw Error('Ya no están disponibles los archivos.');
 const restored=u.jobs.map(j=>({...j,editRevision:(j.editRevision||0)+2}));
 s.jobs=s.jobs.filter(j=>!u.lanes.includes(j.conversationId)).concat(restored);
 s.removals=(s.removals||[]).filter(r=>!ids.has(r.job.id));
 for(const id of u.lanes){
  const c=s.conversations[id];c.paused=true;c.reason='Cambio deshecho. Revisa antes de reanudar.';
 }
 delete s.undoChange;
}
