import {startNetwork,completeNode,blocked} from './network.mjs';
import {advance,budget,fieldsFor,renderStep,exhausted} from './run.mjs';
import {matches} from './assist.mjs';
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
  if(n.operator&&!['contains','exact','starts','absent'].includes(n.operator))throw Error('Condición desconocida.');
  return {operator:n.operator||'contains',url:t.url,text:n.text,yes:n.yes,no:n.no,match:n.match.trim(),engine:n.engine.trim(),effort:n.effort};
 });
 return nodes;
}
function enqueue(s,flow,now,answer=''){
 const n=flow.nodes[flow.step-1],target=targetFromURL(n.url);
 const text=renderStep(flow,answer,s.conversations[target.id]?.project,now);
 const model=n.engine||n.effort?{engine:n.engine||null,effort:n.effort||null}:null;
 const j=addJob(s,{target:{...target,title:s.conversations[target.id]?.title||'Chat · '+target.id.slice(-8)},files:[],text,model},now);
 j.flow=flow;return j;
}
export function startFlow(s,p,now){
 if(!Number.isInteger(p.limit)||p.limit<1||p.limit>50)throw Error('El límite debe estar entre 1 y 50 turnos.');
 const nodes=checkGraph(p.nodes);
 const j=enqueue(s,{nodes,step:1,left:p.limit,id:crypto.randomUUID(),budget:budget(p,now),fields:fieldsFor(nodes,p.fields)},now);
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
 if(flow?.network)return completeNode(s,w,snap,reply);
 if(flow&&flow.left>1&&(flow.nodes[flow.step-1].yes||flow.nodes[flow.step-1].no)){
  const node=flow.nodes[flow.step-1];
  if(!snap.finalId||snap.finalId===w.beforeFinal||snap.lastUser?.id!==w.receiptId||reply?.id!==snap.finalId||!reply?.text?.trim()||reply.text.length>100000)throw Error('No se pudo verificar el último turno del flujo.');
  const step=matches(node,reply.text)?node.yes:node.no;
  if(step){
   const job=enqueue(s,advance(flow,step,reply,w.receiptId),now,reply.text);
   if(w.account)job.account=w.account;
  }
 }
 if(w.recurrence){
  const r=w.recurrence,period=r.minutes*60000;
  const base=r.base+(Math.floor(Math.max(0,now-r.base)/period)+1)*period;
  const target=s.conversations[w.cid];
  const job=addJob(s,{target,text:r.text,files:[]},now);
  job.chainId=r.id;job.notBefore=base;
  if(r.left>1)job.recurrence={id:r.id,base,minutes:r.minutes,left:r.left-1};
 }
}
export function cancelChain(s,id){
 if(!id||typeof id!=='string')throw Error('Identificador de secuencia inválido.');
 for(const j of [...s.jobs]){
  if(j.flow?.id!==id&&j.chainId!==id)continue;
  if(j.status==='queued'&&!j.attempt&&!j.files.length&&!s.conversations[j.conversationId]?.editPause){
   s.jobs.splice(s.jobs.indexOf(j),1);
  }else{
   if(blocked(j)&&j.status==='queued'){j.status='held';j.reason='Flujo cancelado. Revisa las variables pendientes.';}
   delete j.flow;delete j.recurrence;delete j.chainId;
   if(['preparing','queued'].includes(j.status)){
    const c=s.conversations[j.conversationId];c.paused=true;c.reason='Secuencia cancelada. Revisa el pendiente antes de continuar.';
    if(c.editPause)c.editPause.resume=false;
   }
  }
 }
 for(const c of Object.values(s.conversations)){
  const w=c.waiting;
  if(w?.flow?.id===id||w?.recurrence?.id===id){delete w.flow;delete w.recurrence;}
 }
}
export function studioRequest(s,p,now){
 if(p.action==='stop'){cancelChain(s,p.id);return true;}
 if(!p.requestId||typeof p.requestId!=='string'||p.requestId.length>80)throw Error('Vuelve a abrir el gestor.');
 const prior=s.requests?.find(r=>r.id===p.requestId);
 if(prior)return prior.result;
 if(!['network','flow','import'].includes(p.action))throw Error('Acción no reconocida.');
 const result=p.action==='network'?startNetwork(s,p,now):p.action==='flow'?startFlow(s,p,now):importRows(s,p,now);
 s.requests=[{id:p.requestId,result},...(s.requests||[])].slice(0,200);
 return result;
}
export function chainInfo({flow,recurrence}){
 if(flow?.network)return {id:flow.id,network:true,label:'Nodo '+flow.step+(blocked({flow})?' · '+blocked({flow}):'')};
 return flow?{id:flow.id,checkpoint:flow.checkpoint?.step||0,step:flow.step,budget:flow.budget,blocked:exhausted(flow,Date.now()),label:'Paso '+flow.step+' · '+flow.left+' turnos máx.'}:recurrence?{id:recurrence.id,label:'Repetir cada '+recurrence.minutes+' min · '+recurrence.left+' más'}:null;
}
export function simulate(p,replies,projects={},now=Date.now()){
 const s={jobs:[],aliases:{},conversations:{}},trace=[];
 for(const n of p.nodes){
  const t=targetFromURL(n.url);s.conversations[t.id]={...t,project:projects[t.id]||''};
 }
 startFlow(s,p,now);let bytes=0;
 while(s.jobs.length){
  const j=s.jobs.shift(),f=j.flow,n=f.nodes[f.step-1],index=trace.length;
  if((bytes+=j.text.length)>3000000)throw Error('La simulación supera el tamaño de vista previa.');
  const row={step:f.step,url:n.url,text:j.text};trace.push(row);
  if(f.left<=1||!n.yes&&!n.no)break;
  const text=replies[index];
  if(!text?.trim()){row.missing=true;break;}
  const receiptId='test-'+index,finalId='result-'+index;
  nextStep(s,{flow:f,receiptId},{lastUser:{id:receiptId},finalId},{id:finalId,text},now);
 }
 return trace;
}
