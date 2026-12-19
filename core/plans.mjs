import {addJob,targetFromURL} from './model.mjs';
import {endQueueEdit} from './editing.mjs';

export const marker='{{respuesta}}';
const field=(v,max)=>{
 if(typeof v!=='string'||v.length>max)throw Error('Campo no válido o demasiado largo.');
 return v.trim();
};
export function planJob(s,p,uploaded,now=Date.now()){
 const old=p.id?s.jobs.find(j=>j.id===p.id):null;
 if(p.id&&(!old||old.status!=='queued'&&!(old.status==='error'&&old.planBlocked)))throw Error('El mensaje ya no está disponible para planificar.');
 if(!['create','update','copy'].includes(p.mode)||!!old===(p.mode==='create'))throw Error('Operación no válida.');
 const source=old&&s.conversations[old.conversationId];
 if(old){
  const lease=source.editPause?.sessions.find(x=>x.token===p.token&&x.owner===p.owner&&x.id===p.id);
  if(!lease||lease.revision!==(old.editRevision||0)||source.editPause.sessions.length!==1)throw Error('El mensaje está en otra edición. Vuelve a abrirlo.');
 }
 const target=targetFromURL(p.url,p.destination);
 if(target.isNew||target.kind==='dot'&&!s.conversations[target.id])throw Error('Selecciona una conversación existente.');
 const text=field(p.text,2000000),files=old?old.files.filter(f=>p.keep.includes(f.id)):[];
 files.push(...uploaded);
 if((!text&&!files.length)||files.length>80||new Set(files.map(f=>f.id)).size!==files.length)throw Error('Revisa el texto y los adjuntos.');
 const engine=field(p.engine,150),effort=field(p.effort,40);
 if(effort&&!/^[a-z0-9_-]+$/i.test(effort))throw Error('Esfuerzo no válido.');
 const model=engine||effort?{engine:engine||null,effort:effort||null,effortLabel:effort||null}:null;
 const at=p.at??0;
 if(!Number.isSafeInteger(at)||at<0||at>8640000000000000)throw Error('Fecha no válida.');
 const condition=field(p.condition,500);
 const linked=!!condition||text.includes(marker);
 if(linked&&old&&old.conversationId!==target.id)throw Error('Configura el enlace en el chat de destino después de mover el mensaje.');
 const creating=!old||p.mode==='copy',moving=old&&old.conversationId!==target.id;
 const lane=s.jobs.filter(j=>j.conversationId===target.id);
 const position=creating||moving?lane.length:lane.indexOf(old);
 const previous=lane[position-1]?.id||s.conversations[target.id]?.lastDelivery?.jobId;
 if(linked&&(!previous||target.kind==='dot'))throw Error('Necesitas un mensaje anterior de esta cola en el mismo chat estándar.');
 const originalFiles=old?.files||[];
 if(old){
  if(old.planBlocked&&!creating){old.status='queued';old.reason='';delete old.planBlocked;}
  if(!creating)old.files=files;
  endQueueEdit(s,{id:p.id,token:p.token,owner:p.owner,save:!creating,text:p.text});
 }
 const title=s.conversations[target.id]?.title||'Chat · '+target.id.slice(0,8);
 let job=old;
 if(creating){
  job=addJob(s,{target:{...target,title},text:p.text,files,model,sourceTabId:null,requestId:p.requestId},now);
 }else if(moving){
  if(!s.conversations[target.id])s.conversations[target.id]={...target,title,paused:false,reason:'',waiting:null,nextCheckAt:0};
  job.conversationId=target.id;job.sourceTabId=null;job.options=[];
  s.jobs.splice(s.jobs.indexOf(job),1);s.jobs.push(job);
 }
 if(model||!creating)job.model=model;
 job.notBefore=at;job.link=linked?{previous,condition,negative:!!p.negative}:null;
 delete job.boundReply;
 if(linked||moving)job.doc=null;
 delete s.conversations[target.id].completedAt;
 s.conversations[target.id].nextCheckAt=0;
 return {id:job.id,removed:creating?[]:originalFiles.filter(f=>!files.some(k=>k.id===f.id))};
}
export function resolveReply(j,c,snap,reply){
 if(!j.link)return j.text;
 if(!c.lastDelivery||c.lastDelivery.jobId!==j.link.previous||c.lastDelivery.receiptId!==snap.lastUser?.id||
    !snap.finalId||reply?.id!==snap.finalId||!reply.text?.trim()||reply.text.length>100000)
  throw Error('No se pudo verificar la respuesta anterior en este chat. Revisa el enlace en Planificar.');
 const {condition,negative}=j.link;
 if(condition&&reply.text.toLocaleLowerCase().includes(condition.toLocaleLowerCase())===negative)
  throw Error('La respuesta no cumple la condición. Modifícala o quita el enlace en Planificar.');
 const parts=j.text.split(marker);
 if(j.text.length+(parts.length-1)*(reply.text.length-marker.length)>2000000)throw Error('El mensaje encadenado supera el límite de texto.');
 const result=parts.join(reply.text);
 if(result.length>2000000)throw Error('El mensaje encadenado supera el límite de texto.');
 return result;
}
