function plain(node){
 return ['doc','paragraph','text','hardBreak','hard_break'].includes(node?.type)&&!node.marks?.length&&
  (!node.content||Array.isArray(node.content)&&node.content.every(plain));
}
import {hours} from './run.mjs';
export function mergePlan(s,ids,hybrid){
 if(!Array.isArray(ids)||ids.length<2||new Set(ids).size!==ids.length)throw Error('Selecciona al menos dos mensajes diferentes.');
 const wanted=new Set(ids),rows=s.jobs.filter(j=>wanted.has(j.id));
 if(rows.length!==ids.length||new Set(rows.map(j=>j.conversationId)).size!==1)throw Error('Selecciona pendientes del mismo chat.');
 const cid=rows[0].conversationId,c=s.conversations[cid];
 if(c.editPause||rows.some(j=>j.status!=='queued'||j.attempt))throw Error('El estado cambió. Vuelve a seleccionar los mensajes.');
 const blocks=[],lane=s.jobs.filter(j=>j.conversationId===cid);
 const key=j=>JSON.stringify([j.model,j.options,j.anchor,j.account,j.notBefore||0]);
 for(const j of rows){
  const barrier=j.expiresAt||j.contextConflict||(j.doc&&!plain(j.doc))||j.flow||j.chainId||j.recurrence||j.run||j.link||j.after||j.boundReply||j.files.length||j.notBefore>Date.now()||
   s.jobs.some(x=>x.link?.previous===j.id)||/^(contin[uú]a|go|después|cuando termines|si |luego|a partir de|usando (?:el |la )?resultado|then |if |continue\b)/i.test(j.text.trim())||/\{\{respuesta\}\}|respuesta anterior|previous (reply|response)/i.test(j.text);
  const last=blocks.at(-1),prev=last?.rows.at(-1);
  if(!barrier&&prev&&!last.barrier&&key(j)===key(prev)&&lane.indexOf(prev)+1===lane.indexOf(j))last.rows.push(j);
  else blocks.push({barrier,rows:[j]});
 }
 if(!hybrid&&blocks.length!==1)throw Error('Hay pasos dependientes, archivos o configuraciones diferentes. Usa Híbrido o revisa la selección.');
 if(blocks.length===rows.length)throw Error('No hay mensajes consecutivos compatibles.');
 return blocks.map(b=>{
  const text=b.rows.length===1?b.rows[0].text:b.rows.map((j,i)=>(i+1)+'. '+j.text).join('\n\n');
  if(text.length>2000000)throw Error('El texto fusionado es demasiado grande.');
  return {ids:b.rows.map(j=>j.id),text};
 });
}
export function applyMerge(s,p){
 const plan=mergePlan(s,p.ids,p.hybrid);
 if(JSON.stringify(plan)!==JSON.stringify(p.preview))throw Error('Los mensajes cambiaron. Revisa de nuevo la vista previa.');
 for(const group of plan){
  if(group.ids.length===1)continue;
  const [id,...rest]=group.ids,j=s.jobs.find(x=>x.id===id);
  j.text=group.text;j.doc=null;j.editRevision=(j.editRevision||0)+1;
  s.jobs=s.jobs.filter(x=>!rest.includes(x.id));
 }
 return plan.length;
}
export function profile(s,p){
 const c=s.conversations[p.cid];
 if(!c)throw Error('Conversación desconocida.');
 if(p.action==='pauseAfter'){c.pauseAfter=!!p.enabled;return;}
 if(p.action==='snooze'){
  const j=s.jobs.find(j=>j.id===p.id&&j.conversationId===c.id);
  if(!j||j.status!=='queued'||c.editPause||![5,15,30,60].includes(p.minutes))throw Error('El pendiente ya no está disponible.');
  j.notBefore=Math.max(j.notBefore||0,Date.now()+p.minutes*60000);j.editRevision=(j.editRevision||0)+1;return;
 }
 if(p.action==='accept'){
  const j=s.jobs.find(j=>j.id===p.id&&j.conversationId===c.id&&j.status==='queued');
  if(!j||!j.contextConflict||j.contextConflict!==p.expected)throw Error('El turno cambió.');
  j.anchor=j.contextConflict;delete j.contextConflict;c.reason='';return;
 }
 if(p.action!=='profile')throw Error('Acción desconocida.');
 if(p.from!==undefined)c.hours=hours(p.from,p.to);
 c.project=String(p.project||'').trim().slice(0,100);
 c.defaults={engine:String(p.engine||'').trim().slice(0,150),effort:String(p.effort||'').trim().slice(0,40)};
 if([-1,0,1,2].includes(p.rank)){c.rank=p.rank;c.priority=Number(p.rank>0);}
 c.guardContext=!!p.guardContext;c.strictAccount=!!p.strictAccount;
}
export function logChanges(s,prior,now){
 const events=[];
 for(const j of s.jobs){
  const before=prior.get(j.id);
  if(before!==j.status)events.push({at:now,cid:j.conversationId,id:j.id,event:j.status});
  prior.delete(j.id);
 }
 for(const [id] of prior){
  const h=s.history.find(x=>x.id===id);events.push({at:now,cid:h?.conversationId,id,event:h?'sent':'removed'});
 }
 if(events.length)s.events=[...events,...(s.events||[])].slice(0,250);
}
export function mismatch(c,j,snap){
 const account=j?.account||c.account;
 if(c.account&&c.account!==snap.account||account&&account!==snap.account||c.strictAccount&&!snap.account||snap.accountConflict)return 'Cuenta sin verificar o diferente. Vuelve a la cuenta original para continuar.';
 return '';
}
