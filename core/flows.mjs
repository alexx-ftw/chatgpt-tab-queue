import {addJob,targetFromURL} from './model.mjs';

export function checkGraph(graph){
 if(!Array.isArray(graph)||!graph.length||graph.length>24)throw Error('Elige entre 1 y 24 pasos.');
 let total=0;
 const nodes=graph.map((n,i)=>{
  const t=targetFromURL(n.url);
  if(t.isNew||t.kind==='dot')throw Error('Usa enlaces de conversaciones estándar.');
  if(typeof n.text!=='string'||!n.text.trim()||(total+=n.text.length)>200000)throw Error('Revisa el texto de los pasos (máximo 200 000 caracteres en total).');
  if(!i&&n.text.includes('{{respuesta}}'))throw Error('El primer paso todavía no tiene respuesta anterior.');
  for(const key of ['yes','no'])if(!Number.isInteger(n[key])||n[key]<0||n[key]>graph.length)throw Error('El paso de destino no existe.');
  for(const [key,max] of [['match',500],['engine',150],['effort',40]])if(typeof n[key]!=='string'||n[key].length>max)throw Error('Revisa las opciones de cada paso.');
  return {url:t.url,text:n.text,yes:n.yes,no:n.no,match:n.match.trim(),engine:n.engine.trim(),effort:n.effort};
 });
 return nodes;
}
function enqueue(s,flow,now,answer=''){
 const n=flow.nodes[flow.step-1],target=targetFromURL(n.url),parts=n.text.split('{{respuesta}}');
 if(parts.length>1&&(!answer.trim()||answer.length>100000||n.text.length+answer.length*(parts.length-1)>2000000))throw Error('La respuesta no cabe en el siguiente paso.');
 const model=n.engine||n.effort?{engine:n.engine||null,effort:n.effort||null}:null;
 const j=addJob(s,{target:{...target,title:s.conversations[target.id]?.title||'Chat · '+target.id.slice(-8)},files:[],text:parts.join(answer),model},now);
 j.flow=flow;return j;
}
export function startFlow(s,p,now){
 if(!Number.isInteger(p.limit)||p.limit<1||p.limit>50)throw Error('El límite debe estar entre 1 y 50 turnos.');
 const nodes=checkGraph(p.nodes);
 const j=enqueue(s,{nodes,step:1,left:p.limit,id:crypto.randomUUID()},now);
 j.notBefore=validDate(p.at);
 return j.id;
}
function validDate(n=0){
 if(!Number.isSafeInteger(n)||n<0||n>8640000000000000)throw Error('Fecha inválida.');
 return n;
}
export function importRows(s,p,now){
 if(!Array.isArray(p.rows)||!p.rows.length||p.rows.length>200||p.rows.some(v=>typeof v!=='string'||!v.trim())||p.rows.join('').length>2000000)throw Error('Usa de 1 a 200 mensajes, hasta 2 millones de caracteres en total.');
 const t=targetFromURL(p.url);
 if(t.isNew||t.kind==='dot')throw Error('Selecciona un chat estándar.');
 const target={...t,title:s.conversations[t.id]?.title||'Chat · '+t.id.slice(-8)};
 if(p.interval&&(!Number.isInteger(p.interval)||p.interval<1||p.interval>525600||!Number.isInteger(p.times)||p.times<2||p.times>365||p.rows.length!==1))throw Error('La repetición requiere un solo mensaje y entre 2 y 365 envíos.');
 for(const text of p.rows){
  const job=addJob(s,{target,text,files:[]},now);
  job.notBefore=validDate(p.at);
  if(p.interval)job.recurrence={minutes:p.interval,left:p.times-1,base:Math.max(now,job.notBefore)};
 }
 return p.rows.length;
}
export function nextStep(s,w,snap,reply,now){
 const flow=w.flow;
 if(flow&&flow.left>1&&(flow.nodes[flow.step-1].yes||flow.nodes[flow.step-1].no)){
  const node=flow.nodes[flow.step-1];
  if(!snap.finalId||snap.finalId===w.beforeFinal||snap.lastUser?.id!==w.receiptId||reply?.id!==snap.finalId||!reply?.text?.trim()||reply.text.length>100000)throw Error('No se pudo verificar el último turno del flujo.');
  const step=!node.match||reply.text.toLowerCase().includes(node.match.toLowerCase())?node.yes:node.no;
  if(step)enqueue(s,{...flow,step,left:flow.left-1},now,reply.text);
 }
 if(w.recurrence){
  const r=w.recurrence,period=r.minutes*60000;
  const base=r.base+(Math.floor(Math.max(0,now-r.base)/period)+1)*period;
  const target=s.conversations[w.cid];
  const job=addJob(s,{target,text:r.text,files:[]},now);
  job.notBefore=base;
  if(r.left>1)job.recurrence={base,minutes:r.minutes,left:r.left-1};
 }
}
export function cancelChain(s,id){
 for(const c of Object.values(s.conversations)){
  const w=c.waiting;
  if(w?.flow?.id===id||w?.recurrence?.id===id){delete w.flow;delete w.recurrence;}
 }
}
export function chainInfo({flow,recurrence}){
 return flow?{id:flow.id,label:'Paso '+flow.step+' · '+flow.left+' turnos máx.'}:recurrence?{id:recurrence.id,label:'Repetir cada '+recurrence.minutes+' min · '+recurrence.left+' más'}:null;
}
