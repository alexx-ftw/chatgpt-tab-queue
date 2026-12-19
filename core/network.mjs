import {addJob,targetFromURL} from './model.mjs';

// Edges always point forward. Each waiting node lives in the same durable queue
// as its parents. Only a verified completion can remove a dependency.
export function compile(nodes,variables={}){
 if(!Array.isArray(nodes)||!nodes.length||nodes.length>24)throw Error('Elige entre 1 y 24 nodos.');
 let total=0;
 return nodes.map((n,i)=>{
  const t=targetFromURL(n.url),deps=n.deps;
  if(t.isNew||t.kind==='dot'||typeof n.text!=='string'||!n.text.trim()||n.text.length>100000||!Array.isArray(deps)||deps.some(d=>!Number.isInteger(d)||d<1||d>i)||new Set(deps).size!==deps.length)throw Error('Comprueba el nodo '+(i+1)+' y sus entradas.');
  if(typeof (n.when??'')!=='string'||n.when?.length>300||n.when&&!deps.length)throw Error('La condición requiere una entrada.');
  let size=n.text.length;
  const text=n.text.replace(/\{\{global:([^{}]+)\}\}/g,(_,name)=>{
   const v=Object.hasOwn(variables,name)&&variables[name];
   if(typeof v!=='string'||!v.trim()||v.includes('{{')||(size+=v.length)>200000)throw Error('Revisa la variable '+name);
   return v;
  });
  for(const [,d] of text.matchAll(/\{\{respuesta_([^{}]+)\}\}/g))if(!deps.some(k=>String(k)===d))throw Error('Conecta el nodo '+d+' al '+(i+1)+'.');
  if(text.includes('{{respuesta}}'))throw Error('Indica el número de la respuesta en el nodo '+(i+1)+'.');
  if((total+=size)>400000)throw Error('El flujo es demasiado grande.');
  return {target:t,deps:[...deps],text,when:n.when?.trim()||'',negative:!!n.negative};
 });
}
export function startNetwork(s,p,now){
 const nodes=compile(p.nodes,p.variables),id=crypto.randomUUID();
 const accounts=new Set(nodes.map(n=>s.conversations[n.target.id]?.account).filter(Boolean));
 if(accounts.size>1)throw Error('Todos los nodos deben pertenecer a la misma cuenta.');
 for(const [i,n] of nodes.entries()){
  const j=addJob(s,{target:{...n.target,title:s.conversations[n.target.id]?.title||'Chat · '+n.target.id.slice(-8)},files:[],text:n.text,account:[...accounts][0]},now);
  const outgoing=nodes.some(x=>x.deps.includes(i+1));
  j.flow={id,network:true,step:i+1,left:outgoing?2:1,nodes:[],pending:n.deps,when:n.when,negative:n.negative,answers:{}};
 }
 return id;
}
export function blocked(j){
 const f=j?.flow;
 if(!f?.network)return '';
 return f.stopped|| (f.pending.length?'Esperando nodos '+f.pending.join(', '):'');
}
export function completeNode(s,w,snap,reply){
 const f=w.flow;
 if(f.left===1)return;
 if(!w.receiptId||snap.lastUser?.id!==w.receiptId||!snap.finalId||snap.finalId===w.beforeFinal||reply?.id!==snap.finalId||typeof reply.text!=='string'||!reply.text.trim()||reply.text.length>100000)throw Error('No se pudo verificar la respuesta del nodo '+f.step+'.');
 const apply=[];
 for(const j of s.jobs){
  const next=j.flow;
  if(!next?.network||next.id!==f.id||!next.pending.includes(f.step)||next.stopped)continue;
  const stop=reason=>apply.push(()=>{next.stopped=reason;next.answers={};j.editRevision=(j.editRevision||0)+1;});
  if(j.status!=='queued'||j.attempt||s.conversations[j.conversationId].editPause||w.account&&j.account&&j.account!==w.account){
   stop('Destino en revisión. Cancela y vuelve a crear esta rama.');continue;
  }
  const pending=next.pending.filter(x=>x!==f.step),answers={...next.answers};
  const stopped=next.when&&reply.text.toLowerCase().includes(next.when.toLowerCase())===next.negative?'Condición no cumplida por el nodo '+f.step:'';
  if(j.text.includes('{{respuesta_'+f.step+'}}'))answers[f.step]=reply.text;
  let size=j.text.length;
  let text;
  try{text=pending.length||stopped?j.text:j.text.replace(/\{\{respuesta_(\d+)\}\}/g,(token,key)=>{
   const value=answers[key];
   if(!value||(size+=value.length-token.length)>2000000)throw Error('Revisa las variables del nodo '+next.step+'.');
   return value;
  });}catch(e){stop(e.message);continue;}
  apply.push(()=>{j.editRevision=(j.editRevision||0)+1;j.text=text;if(w.account)j.account=w.account;
   Object.assign(next,{pending,answers:pending.length&&!stopped?answers:{},stopped,checkpoint:{step:f.step,receiptId:w.receiptId,finalId:snap.finalId}});
  });
 }
 for(const commit of apply)commit();
}
