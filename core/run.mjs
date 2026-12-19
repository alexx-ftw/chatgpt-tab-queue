import {blocked} from './network.mjs';
export function budget(p,now){
 const minutes=p.minutes??0,failures=p.failures??0;
 if(!Number.isInteger(minutes)||minutes<0||minutes>10080||!Number.isInteger(failures)||failures<0||failures>50)throw Error('Revisa los límites de minutos y fallos.');
 const start=Math.max(now,p.at||0);
 return {minutes,failures,errors:0,deadline:minutes?start+minutes*60000:0};
}
export function exhausted(flow,now){
 const b=flow?.budget;
 if(b?.deadline&&now>=b.deadline)return 'Se agotó el tiempo del flujo.';
 if(b?.failures&&b.errors>=b.failures)return 'Se alcanzó el límite de fallos del flujo.';
 return '';
}
export function hours(from,to){
 if(!from&&!to)return null;
 if(![from,to].every(v=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v))||from===to)throw Error('Indica dos horas distintas o deja ambos campos vacíos.');
 return {from,to};
}
export function outside(c,now){
 const h=c?.hours;if(!h)return false;
 const d=new Date(now),key=[d.getHours(),d.getMinutes()].map(n=>String(n).padStart(2,'0')).join(':');
 return h.from<h.to?key<h.from||key>=h.to:key<h.from&&key>=h.to;
}
export function gate(j,c,now){
 return blocked(j)||exhausted(j?.flow,now)||(outside(c,now)?'Fuera del horario local · '+c.hours.from+' – '+c.hours.to:'');
}
export function cutoff(j,c,now){
 let end=Math.min(j.expiresAt||Infinity,j.flow?.budget?.deadline||Infinity);
 if(c.hours){
  const d=new Date(now),[h,m]=c.hours.to.split(':').map(Number);
  d.setHours(h,m,0,0);if(+d<=now)d.setDate(d.getDate()+1);
  end=Math.min(end,+d);
 }
 return Number.isFinite(end)?end:undefined;
}
export function renderStep(flow,answer,project,now){
 const n=flow.nodes[flow.step-1];
 let length=n.text.length;
 return n.text.replace(/\{\{(respuesta(?:_\d+)?|fecha|hora|proyecto|campo:[^{}]+)\}\}/g,(token,key)=>{
  const d=new Date(now);
  const value=key==='respuesta'?answer:key==='fecha'?d.toLocaleDateString('es-ES'):key==='hora'?d.toLocaleTimeString('es-ES'):key==='proyecto'?project:key.startsWith('campo:')?flow.fields?.[key]:flow.answers?.[key.slice(10)];
  if(typeof value!=='string'||!value.trim())throw Error('No hay valor para '+token+' en el paso '+flow.step+'.');
  if(value.length>100000||(length+=value.length-token.length)>2000000)throw Error('La respuesta no cabe en el siguiente paso.');
  return value;
 });
}
export function fieldsFor(nodes,fields={}){
 const result={};let length=0;
 for(const node of nodes)for(const [,key] of node.text.matchAll(/\{\{(campo:[^{}]+)\}\}/g)){
  if(Object.hasOwn(result,key))continue;
  const v=fields[key];
  if(typeof v!=='string'||!v.trim()||(length+=v.length)>100000)throw Error('Completa el campo '+key.slice(6)+'.');
  result[key]=v;
 }
 return result;
}
export function advance(flow,step,reply,receiptId){
 const answers={...flow.answers};
 if(flow.nodes.some(n=>n.text.includes('{{respuesta_'+flow.step+'}}')))answers[flow.step]=reply.text;
 if(Object.values(answers).reduce((n,t)=>n+t.length,0)>1000000)throw Error('Demasiado texto guardado entre pasos.');
 return {...flow,answers,step,left:flow.left-1,checkpoint:{step:flow.step,receiptId,finalId:reply.id}};
}
export function resumeFlow(s,id,now){
 const jobs=s.jobs.filter(j=>j.flow?.id===id),waiting=Object.values(s.conversations).filter(c=>c.waiting?.flow?.id===id);
 if(!id||jobs.length+waiting.length!==1)throw Error('El punto de control cambió.');
 const j=jobs[0],c=waiting[0]||s.conversations[j.conversationId],flow=j?.flow||c.waiting.flow;
 if(s.paused||c.editPause||c.question||j&&(j.status!=='queued'||j.attempt)||!j&&!c.waiting.receiptId)throw Error('Revisa el estado del chat antes de continuar.');
 if(exhausted(flow,now))flow.budget=budget(flow.budget,now);
 c.paused=false;c.reason='';c.nextCheckAt=0;
}
