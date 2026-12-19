import {parseRows} from '../core/imports.mjs';
import {checkGraph,simulate} from '../core/flows.mjs';
const $=id=>document.getElementById(id),{rpc}=CQClient;
const el=(tag,text='')=>{const e=document.createElement(tag);e.textContent=text;return e;};
const say=(text,error=false)=>{$('status').textContent=text;$('status').dataset.error=String(error);};
const run=fn=>async()=>{try{await fn();}catch(e){say(e.message,true);}};
let dirty=false,lastPayload='',requestId;
function activity(){rpc('UI_ACTIVITY',{editing:dirty}).catch(()=>{});}
function markDirty(){dirty=true;activity();}
document.addEventListener('input',e=>{if(!e.target.closest('#health'))markDirty();});
window.addEventListener('pagehide',()=>{dirty=false;activity();});
setInterval(()=>{if(dirty)activity();},7000);
let mode='flow',saved=[],state,graph=[],previewTimer;
const blank=()=>({url:'',text:'',yes:0,no:0,match:'',operator:'contains',engine:'',effort:''});
function renderGraph(){
 $('nodes').replaceChildren();
 graph.forEach((n,i)=>{
  const card=el('article'),head=el('div'),remove=el('button','Quitar paso'),arrow=el('div');
  card.className='step';head.className='step-head';arrow.className='arrow';
  head.append(el('strong','Paso '+(i+1)),remove);card.append(head);
  remove.disabled=graph.length===1;
  remove.onclick=()=>{
   if(!confirm('¿Quitar este paso? Las rutas que lleguen a él terminarán.'))return;
   markDirty();graph.splice(i,1);
   for(const node of graph)for(const k of ['yes','no'])if(node[k]===i+1)node[k]=0;else if(node[k]>i+1)node[k]--;
   renderGraph();
  };
  const path=k=>n[k]?'Paso '+n[k]:'Fin';
  function draw(){
   arrow.textContent=n.match?'↳ Sí → '+path('yes')+'     ·     No → '+path('no'):'↓ '+path('yes');
   no.hidden=!n.match;
  }
  function field(parent,key,label,options){
   const wrapper=el('label',label),input=el(options?'select':key==='text'?'textarea':'input');
   if(options)for(const [v,t] of options)input.add(new Option(t,v));
   input.value=n[key];input.dataset.field=key;
   if(key==='url'){input.setAttribute('list','chats');input.placeholder='Enlace o conversación conocida';}
   if(key==='text'){input.rows=3;input.placeholder=i?'Revisa el resultado anterior · {{respuesta}}':'Escribe las instrucciones iniciales';}
   input.oninput=()=>{n[key]=['yes','no'].includes(key)?Number(input.value):input.value;draw();};
   wrapper.append(input);parent.append(wrapper);return wrapper;
  }
  field(card,'url','Conversación');field(card,'text','Mensaje');
  if(i){
   const b=el('button','Insertar respuesta anterior');
   b.onclick=()=>{const t=card.querySelector('textarea');t.setRangeText('{{respuesta}}',t.selectionStart,t.selectionEnd,'end');n.text=t.value;t.focus();};
   card.append(b);
  }
  const opts=el('details'),pair=el('div');pair.className='pair';
  opts.append(el('summary',n.engine||'Modelo y razonamiento'),pair,el('small','En chats visibles selecciona también el modelo en ChatGPT.'));
  field(pair,'engine','Nombre exacto del modelo');
  field(pair,'effort','Razonamiento',[['','Actual'],...['minimal','low','medium','high','xhigh','max'].map(x=>[x,x])]);
  card.append(opts);n.operator||='contains';
  field(card,'operator','Comparar la respuesta',[['contains','Contiene'],['absent','No contiene'],['starts','Empieza por'],['exact','Es igual a']]);
  field(card,'match','Texto de la condición (vacío usa la primera ruta)');
  const branches=el('div');branches.className='pair';card.append(branches);
  const routes=[[0,'Terminar'],...graph.map((_,k)=>[k+1,'Paso '+(k+1)])];
  field(branches,'yes','Continuar en',routes);
  const no=field(branches,'no','Si no coincide',routes);
  draw();$('nodes').append(card,arrow);
 });
 $('append').disabled=graph.length>=24;
}
$('append').onclick=()=>{
 if(!graph.at(-1).yes)graph.at(-1).yes=graph.length+1;
 markDirty();graph.push(blank());renderGraph();$('nodes').lastElementChild.previousElementSibling.scrollIntoView({block:'nearest'});
};
function library(){
 $('library').replaceChildren(new Option('Secuencias locales',''),...saved.map((s,i)=>new Option(s.name,i)));
}
$('save').onclick=run(async()=>{
 const name=prompt('Nombre de la secuencia')?.trim();if(!name)return;
 if(saved.some(s=>s.name===name)&&!confirm('¿Sustituir la secuencia guardada?'))return;
 const list=[...saved.filter(s=>s.name!==name),{name,nodes:structuredClone(graph),limit:$('limit').value,minutes:$('duration').value,failures:$('failures').value}];
 await chrome.storage.local.set({flowLibrary:list});saved=list;library();$('library').value=String(saved.length-1);say('Secuencia guardada en este navegador.');
});
$('library').onchange=()=>{
 const item=saved[$('library').value];
 if(item&&confirm('¿Cargar esta secuencia y sustituir el diseño actual?')){graph=structuredClone(item.nodes);$('limit').value=item.limit;$('duration').value=item.minutes||0;$('failures').value=item.failures||0;renderGraph();}
};
$('forget').onclick=run(async()=>{
 const id=$('library').value;if(!id||!confirm('¿Eliminar la secuencia guardada?'))return;
 saved.splice(Number(id),1);await chrome.storage.local.set({flowLibrary:saved});library();
});
const rows=()=>parseRows($('input').value,$('format').value,Number($('size').value));
function preview(){
 $('size-wrap').hidden=$('format').value!=='split';
 $('times-wrap').hidden=$('freq').value==='0';$('minutes-wrap').hidden=$('freq').value!=='-1';
 $('preview').replaceChildren();
 try{
  const list=rows();
  $('preview-label').textContent=list.length+' mensajes · Vista previa de los primeros 10';
  for(const text of list.slice(0,10)){const article=el('article');CQMarkdown(article,text.slice(0,2500));$('preview').append(article);}
 }catch(e){$('preview-label').textContent=e.message;}
}
$('imports').oninput=()=>{clearTimeout(previewTimer);previewTimer=setTimeout(preview,120);};
$('file').onchange=run(async()=>{
 const f=$('file').files[0];if(!f)return;
 if(f.size>8000000)throw Error('Archivo demasiado grande.');
 const ext=f.name.split('.').at(-1).toLowerCase();
 markDirty();$('input').value=await f.text();$('format').value=['json','csv'].includes(ext)?ext:ext==='txt'?'lines':'blocks';preview();
});
function parameters(nodes){
 const fields={};
 for(const n of nodes)for(const [,key] of n.text.matchAll(/\{\{(campo:[^{}]+)\}\}/g)){
  if(Object.hasOwn(fields,key))continue;
  const value=prompt(key.slice(6));if(!value?.trim())throw Error('Falta el valor de '+key.slice(6));fields[key]=value;
 }
 return {fields,minutes:Number($('duration').value),failures:Number($('failures').value)};
}
$('simulate').onclick=run(async()=>{
 const out=$('trace');out.replaceChildren();
 const nodes=checkGraph(graph),projects=Object.fromEntries(Object.values(state?.conversations||{}).map(c=>[c.id,c.project]));
 const trace=simulate({nodes,limit:Number($('limit').value),...parameters(nodes)},$('answers').value.split(/\r?\n---\r?\n/),projects);
 for(const [i,t] of trace.entries()){
  const card=el('section');card.className='step';card.append(el('strong','Turno '+(i+1)+' · Paso '+t.step),el('small',t.url),el('pre',t.text));
  if(t.missing)card.append(el('small','Añade una respuesta para continuar la simulación.'));
  out.append(card);
 }
 say('Simulación local · '+trace.length+' turnos · 0 envíos');
});
$('launch').onclick=run(async()=>{
 const at=$('at').value?new Date($('at').value).getTime():0;
 let request,summary;
 if(mode==='flow'){
  const nodes=checkGraph(graph),limit=Number($('limit').value);
  const targets=nodes.map((n,i)=>(i+1)+'. '+n.url+(n.text.includes('{{respuesta')?' · recibe el texto anterior':''));
  summary='¿Iniciar el flujo con un máximo de '+limit+' turnos?\n'+targets.join('\n');
  request={action:'flow',nodes,limit,at,...parameters(nodes)};
 }else{
  const list=rows(),interval=Number($('freq').value==='-1'?$('minutes').value:$('freq').value),times=Number($('times').value),url=$('target').value.trim();
  if(!list.length||!url)throw Error('Falta el destino o el contenido.');
  summary='¿Encolar '+list.length+' mensaje(s) en '+url+'?'+(interval?' Total de envíos · '+times:'');
  request={action:'import',rows:list,url,interval,times,at};
 }
 if(!confirm(summary))return;
 $('launch').disabled=true;
 const payload=JSON.stringify(request);
 if(lastPayload!==payload){lastPayload=payload;requestId=crypto.randomUUID();}
 try{await rpc('STUDIO',{...request,requestId});lastPayload='';dirty=false;activity();say('Guardado en la cola. Puedes revisarlo en Todas las colas.');}
 finally{$('launch').disabled=false;}
});
function elapsed(ms){return Math.floor(ms/60000)+' min '+Math.floor(ms/1000%60)+' s';}
async function health(){
 state=await rpc('GET_STATE');
 const stats=await rpc('STATS');
 const times=$('timing-list');
 times.replaceChildren(...stats.timings.map(t=>{
  const card=el('div');card.className='lane';
  card.append(el('strong',(state.conversations[t.cid]?.title||'Chat')+' · '+t.model),el('span',t.n+' mediciones · Mediana '+elapsed(t.median)+' · P90 '+elapsed(t.p90)));
  return card;
 }));
 if(!stats.timings.length)times.textContent='Todavía no hay respuestas medidas.';
 const a=stats.compat;
 $('monitor-summary').textContent=!state.settings.monitor?'Monitor automático desactivado.':a?'Última revisión '+new Date(a.at).toLocaleString()+' · '+a.checked+' chats · '+a.unknown+' sin identificar · '+a.unsupported+' con contenido no compatible · '+a.suspended+' suspendidos':'Pendiente de la primera revisión.';
 const lanes=$('lanes');lanes.replaceChildren();
 for(const c of Object.values(state.conversations)){
  const jobs=state.jobs.filter(j=>j.conversationId===c.id),w=c.waiting,j=jobs[0];
  if(!j&&!w&&!c.interrupted)continue;
  const item=el('div');item.className='lane';
  const status=state.paused||c.paused?'En pausa':state.stalled?.includes(c.id)?'Sin progreso':w?'Esperando respuesta':j?.notBefore>Date.now()?'Programada':j?.status==='queued'?'En espera':'En revisión o envío';
  item.append(el('strong',c.title+' · '+status),el('span',jobs.length+' pendientes · '+elapsed(Date.now()-Math.min(j?.createdAt||Date.now(),w?.since||Date.now()))+' en cola'+(w?' · '+elapsed(Date.now()-w.since)+' de respuesta':'')));
  if(c.reason)item.append(el('small',c.reason));
  const flow=w?.chain?.step?w.chain:j?.chain?.step?j.chain:null;
  if(flow){
   const b=flow.budget;
   if(flow.blocked&&flow.blocked!==c.reason)item.append(el('small',flow.blocked));
   item.append(el('small','Último paso confirmado · '+(flow.checkpoint||'ninguno')+' · '+flow.label+(b?' · '+b.errors+' fallos'+(b.deadline?' · Hasta '+new Date(b.deadline).toLocaleString():'') :'')));
   if(c.paused||flow.blocked){
    const button=el('button',flow.blocked?'Renovar límites y continuar':'Continuar desde el punto guardado');
    button.onclick=run(async()=>{
      if(flow.blocked&&!confirm('¿Renovar tiempo y fallos sin aumentar los turnos restantes?'))return;
      await rpc('CONTINUE_FLOW',{id:flow.id,cid:c.id,step:flow.step,renew:!!flow.blocked});await health();
    });item.append(button);
   }
  }
  if(!flow&&c.paused&&(w?.chain||j?.chain?.network)){
   const resume=el('button','Reanudar esta secuencia');
   resume.onclick=run(async()=>{await rpc('RESUME',{conversationId:c.id});await health();});item.append(resume);
  }
  if(j?.chain?.network)item.append(el('span',j.chain.label));
  if(w?.chain||j?.chain?.network){
   const chain=w?.chain||j.chain;
   const button=el('button','Cancelar siguientes pasos');
   button.onclick=run(async()=>{if(confirm('¿Cancelar los siguientes pasos sin detener la respuesta en curso?')){await rpc('STUDIO',{action:'stop',id:chain.id});await health();}});
   item.append(el('span',chain.label),button);
  }
  lanes.append(item);
 }
 if(!lanes.children.length)lanes.textContent='Sin actividad pendiente.';
 const m=state.metrics,bytes=await chrome.storage.local.getBytesInUse(null);
 const files=new Map(state.jobs.flatMap(j=>j.files.map(f=>[f.id,f.size])));
 $('cost').textContent=m.cycles+' ciclos · '+Math.round(m.ms/Math.max(1,m.cycles))+' ms por ciclo (incluye esperas) · '+CQClient.prettySize([...files.values()].reduce((a,b)=>a+b,0))+' en adjuntos pendientes · '+CQClient.prettySize(bytes)+' de almacenamiento local adicional.';
 $('snapshots').checked=!!state.settings.snapshots;
 const {recoveryStatus,recoveryIndex=[]}=await chrome.storage.local.get(['recoveryStatus','recoveryIndex']);
 const select=$('backup-version'),before=select.value;
 if(select.dataset.latest!==recoveryIndex[0]){
  select.replaceChildren(...recoveryIndex.map(x=>new Option(new Date(x).toLocaleString(),x)));
  if(recoveryIndex.includes(before))select.value=before;
  select.dataset.latest=recoveryIndex[0]||'';
 }
 $('saved').textContent=recoveryStatus||'Sin copia disponible.';
}
$('diagnose').onclick=run(async()=>{$('result').textContent=(await rpc('COMPATIBILITY')).join('\n')||'Abre una pestaña de ChatGPT.';});
$('snapshots').onchange=run(async()=>{
 if(!$('snapshots').checked&&!confirm('¿Desactivar las copias y borrar todas las copias guardadas?'))return health();
 await rpc('SNAPSHOTS',{enabled:$('snapshots').checked});await health();
});
$('backup-version').onchange=()=>$('recover-list').replaceChildren();
$('review-copy').onclick=run(async()=>{
 const {queueRecovery,queueEarlier=[]}=await chrome.storage.local.get(['queueRecovery','queueEarlier']);
 const at=$('backup-version').value||queueRecovery?.createdAt;
 const data=[queueRecovery,...queueEarlier].find(x=>x&&x.createdAt===at);
 if(!data)throw Error('Elige una copia disponible.');
 const list=$('recover-list');list.replaceChildren(el('h3',new Date(at).toLocaleString()));
 for(const j of data.state.jobs){
  const card=el('details'),b=el('button','Recuperar para revisar');
  card.className='lane';
  card.append(el('summary',data.state.conversations[j.conversationId].title+' · '+j.text.slice(0,70)),el('pre',j.text),el('small',j.files.map(f=>f.name).join(' · ')),b);
  b.onclick=run(async()=>{
   if(!confirm('¿Añadir solo este mensaje para revisión, sin enviarlo ni reanudar la cola?'))return;
   await rpc('RECOVER_ONE',{id:j.id,at});b.disabled=true;b.textContent='Recuperado';say('Revisa el mensaje en Todas las colas.');
  });list.append(card);
 }
});
$('audit').onclick=run(async()=>{
 const db=await import('../core/db.mjs'),s=await db.getState(),out=$('audit-result');
 out.textContent='Comprobando referencias…';
 const seen=new Set();
 for(const j of s.jobs){
  if(!s.conversations[j.conversationId]||seen.has(j.id))throw Error('Se encontró un pendiente duplicado o sin destino.');
  seen.add(j.id);
 }
 const files=new Map(s.jobs.flatMap(j=>j.files.map(f=>[f.id,f])));let n=0;
 for(const [id,item] of files){
  out.textContent='Verificando '+(++n)+' de '+files.size;
  const f=await db.getFile(id);
  if(!f?.ready||item.signature&&item.signature!==f.signature)throw Error('Revisa el archivo '+item.name);
  let bytes=0;
  for(let i=0;i<f.next;i++)bytes+=(await db.readPart(id,i)).byteLength;
  if(bytes!==item.size)throw Error('Faltan datos de '+item.name);
 }
 out.textContent=n+' adjuntos comprobados.';
});
$('prune').onclick=run(async()=>{
 if(!confirm('¿Eliminar los archivos sin referencias de más de siete días?'))return;
 const db=await import('../core/db.mjs');await db.cleanOrphans();say('Limpieza terminada.');
});
$('download').onclick=run(async()=>{
 const {queueRecovery,queueEarlier=[]}=await chrome.storage.local.get(['queueRecovery','queueEarlier']);
 const at=$('backup-version').value,data=at?[queueRecovery,...queueEarlier].find(x=>x?.createdAt===at):queueRecovery;
 if(!data)throw Error('Todavía no hay una copia estable.');
 const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));a.download='cola-'+data.createdAt.slice(0,10)+'.cqbackup';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
});
function show(value){
 mode=value;say('');
 for(const k of ['flow','import','health']){
  $('mode-'+k).setAttribute('aria-pressed',String(k===mode));$(k==='import'?'imports':k).hidden=k!==mode;
 }
 $('submit-area').hidden=mode==='health';$('launch').textContent=mode==='flow'?'Encolar flujo':'Encolar mensajes';
 if(mode==='health')run(health)();else if(mode==='import')preview();
}
for(const k of ['flow','import','health'])$('mode-'+k).onclick=()=>show(k);
setInterval(()=>{if(mode==='health'&&!document.hidden)run(health)();},3000);
graph=[blank()];renderGraph();
show(['import','health'].includes(location.hash.slice(1))?location.hash.slice(1):'flow');
run(async()=>{
 saved=(await chrome.storage.local.get('flowLibrary')).flowLibrary||[];library();
 state=await rpc('GET_STATE');
 for(const c of Object.values(state.conversations))if(!c.isNew&&c.kind!=='dot')$('chats').append(new Option(c.title,c.url));
})();
