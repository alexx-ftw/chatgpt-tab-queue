(()=>{
 const $=id=>document.getElementById(id),{rpc}=CQClient,make=(tag,label)=>{const n=document.createElement(tag);n.textContent=label;return n;};
 let state,refresh,report,current,attention=0,last='',timer,generation=0;
 const attempt=fn=>async()=>{try{await fn();}catch(e){report(e);}};
 const send=async payload=>{await rpc('PROFILE',payload);await refresh();};
 function show(c){
  current=c.id;$('from-hour').value=c.hours?.from||'';$('to-hour').value=c.hours?.to||'';$('rank').value=String(c.rank??c.priority??0);
  $('profile-title').textContent=c.title||'Conversación';
  $('project').value=c.project||'';$('engine').value=c.defaults?.engine||'';$('effort').value=c.defaults?.effort||'';
  $('strict').checked=!!c.strictAccount;$('context').checked=!!c.guardContext;
  $('profile').showModal();
 }
 $('profile-close').onclick=()=>$('profile').close();
 $('profile-form').onsubmit=e=>{
  e.preventDefault();
  attempt(async()=>{
   await send({cid:current,action:'profile',from:$('from-hour').value,to:$('to-hour').value,rank:Number($('rank').value),project:$('project').value,engine:$('engine').value,effort:$('effort').value,strictAccount:$('strict').checked,guardContext:$('context').checked});
   $('profile').close();
  })();
 };
 function needs(c){
  return c.interrupted||c.reason&&c.reason!=='Pausa manual'||state.stalled?.includes(c.id)||state.jobs.some(j=>j.conversationId===c.id&&['held','error','uncertain'].includes(j.status));
 }
 $('attention').onclick=attempt(async()=>{
  const cs=Object.values(state.conversations).filter(needs);
  if(cs.length)await rpc('OPEN_CHAT',{conversationId:cs[attention++%cs.length].id});
 });
 function search(){
  const q=$('search').value.trim(),key=q+'|'+state.revision;if(last===key)return;last=key;
  const g=++generation;clearTimeout(timer);const out=$('other-hits');
  if(!q){out.replaceChildren();out.hidden=true;return;}
  timer=setTimeout(async()=>{
   try{
    const hits=await rpc('SEARCH',{query:q});if(g!==generation||!Array.isArray(hits))return;
    out.hidden=!hits.length;out.replaceChildren(...hits.map(h=>make('li',h.kind+' · '+h.text)));
   }catch{out.hidden=true;}
  },180);
 }
 const project=$('project-filter');
 project.onchange=()=>{last='';refresh();};
 function sync(){
  const projects=[...new Set(Object.values(state.conversations).map(c=>c.project).filter(Boolean))].sort();
  if(project.dataset.key!==JSON.stringify(projects)){
   const old=project.value;project.dataset.key=JSON.stringify(projects);
   project.replaceChildren(new Option('Todos los proyectos',''),...projects.map(p=>new Option(p,p)));project.value=projects.includes(old)?old:'';
  }
  project.hidden=!projects.length;
  $('attention').hidden=!Object.values(state.conversations).some(needs);
  for(const node of $('queues').querySelectorAll('[data-conversation-id]')){
   const cid=node.dataset.conversationId,c=state.conversations[cid];if(!c)continue;
   node.hidden=!!project.value&&c.project!==project.value&&!node.querySelector('[data-editing]');
   let block=node.querySelector('.more-controls');
   if(!block){
    block=make('div','');block.className='more-controls';
    const profile=make('button','Perfil'),pause=make('button','Pausar después del siguiente');
    profile.onclick=()=>show(state.conversations[cid]);
    pause.onclick=attempt(()=>send({cid,action:'pauseAfter',enabled:!state.conversations[cid].pauseAfter}));
    block.append(profile,pause);node.querySelector('.conversation-head').after(block);
   }
   const pause=block.lastElementChild;pause.setAttribute('aria-pressed',String(!!c.pauseAfter));
   CQView.text(pause,c.pauseAfter?'Cancelar pausa programada':'Pausar después del siguiente');
   for(const row of node.querySelectorAll('[data-job-id]')){
    const id=row.dataset.jobId,j=state.jobs.find(x=>x.id===id);
    let select=row.querySelector('.snooze');
    if(!select){
     select=make('select','');select.className='snooze';select.setAttribute('aria-label','Posponer');
     select.append(new Option('Posponer…',''),...[5,15,30,60].map(n=>new Option(n+' min',n)));
     select.onchange=attempt(async()=>{const minutes=Number(select.value);select.value='';if(minutes)await send({action:'snooze',minutes,cid,id});});
     row.querySelector('.cq-plan')?.after(select);
    }
    select.hidden=j?.status!=='queued';
    let approve=row.querySelector('.approve-context');
    if(approve&&approve.dataset.expected!==j?.contextConflict){approve.remove();approve=null;}
    if(j?.contextConflict&&!approve){
     approve=make('button','Aceptar nuevo contexto');approve.className='approve-context';approve.dataset.expected=j.contextConflict;
     approve.onclick=attempt(async()=>{if(confirm('¿Has revisado el nuevo turno y quieres continuar?'))await send({action:'accept',cid,id,expected:j.contextConflict});});
     select.after(approve);
    }else if(!j?.contextConflict)approve?.remove();
   }
  }
  search();
 }
 globalThis.CQMore=(s,reload,error)=>{state=s;refresh=reload;report=error;sync();};
})();
