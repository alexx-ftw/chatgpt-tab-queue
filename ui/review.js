(()=>{
 const tr=t=>globalThis.CQTranslate?.(t)||t;
 const $=id=>document.getElementById(id),{rpc}=CQClient;
 const make=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 let state,refresh,report,key='',recording=false;
 const run=fn=>async()=>{try{await fn();}catch(e){report(e);}};
 const update=async p=>{await rpc('REVIEW',p);await refresh();};
 $('board-toggle').onclick=()=>{
  $('board').hidden=!$('board').hidden;
  $('board-toggle').setAttribute('aria-expanded',String(!$('board').hidden));board();
 };
 function board(){
  const target=$('board');if(target.hidden){target.replaceChildren();key='';return;}
  const columns=[[],[],[],[]];
  for(const c of Object.values(state.conversations)){
   const jobs=state.jobs.filter(j=>j.conversationId===c.id);
   if(!jobs.length&&!c.waiting&&!c.completedAt)continue;
   const active=c.waiting||jobs.some(j=>['preparing','submitting'].includes(j.status));
   const blocked=c.question||jobs.some(j=>j.conflict||['held','error','uncertain'].includes(j.status)||j.expiresAt<=Date.now())||
    (jobs.length||active)&&(state.paused||c.paused||c.reason&&!active);
   columns[blocked?2:active?1:jobs.length?0:3].push([c.id,c.title||'Chat · '+c.id.slice(-6),jobs.length,c.reason||'']);
  }
  const next=JSON.stringify(columns);if(key===next)return;key=next;
  target.replaceChildren(...columns.map((rows,i)=>{
   const col=make('div','');col.append(make('strong',tr(['Pendientes','En curso','Revisar','Completadas'][i])+' · '+rows.length));
   for(const [id,title,n,reason] of rows){
    const b=make('button',title+(n?' · '+n:''));b.title=reason||title;
    if(i===3&&state.conversations[id].kind!=='dot'&&!state.conversations[id].isNew){
     const reuse=make('button',tr('Usar respuesta en otro chat'));reuse.onclick=run(()=>useReply(id));col.append(b,reuse);
    }else col.append(b);
    b.onclick=run(()=>rpc('OPEN_CHAT',{conversationId:id}));
   }
   return col;
  }));
 }
 for(const [id,setting] of [['record-key','shortcut'],['record-command','palette']]){
 const record=$(id);
 record.onclick=()=>{recording=true;record.textContent='Pulsa el atajo · Esc';};
 record.onblur=()=>{recording=false;record.textContent='Personalizar';};
 record.onkeydown=e=>{
  if(!recording)return;
  e.stopPropagation();e.preventDefault();
  if(e.key==='Escape'){record.blur();return;}
  if(e.metaKey||e.isComposing||e.getModifierState('AltGraph')||!(e.altKey||e.ctrlKey)||!/^([a-z0-9]|Enter)$/i.test(e.key))return;
  const shortcut=[e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.key.length===1?e.key.toUpperCase():e.key].filter(Boolean).join('+');
  record.blur();rpc('SETTINGS',{[setting]:shortcut}).then(refresh).catch(report);
 };
 }
 $('versions').onclose=()=>$('versions-list').replaceChildren();
 const undo=$('undo-change');
 function controls(node,j){
  let group=node.querySelector('.review-row');
  if(!group){
   group=make('div','');group.className='review-row';
   const expiry=make('select','');expiry.setAttribute('aria-label','Caducidad');
   expiry.append(new Option('Caducidad…',''),...[['15 min',15],['1 h',60],['4 h',240],['24 h',1440],['Sin plazo',0]].map(([t,n])=>new Option(t,n)));
   group.append(expiry,make('button','Versiones'),make('small',''),make('button','Ver envío'));node.querySelector('.cq-body').append(group);
  }
  const [expiry,versions,hint,preview]=group.children;
  preview.onclick=run(async()=>{
   const p=await rpc('PREVIEW',{id:j.id,cid:j.conversationId}),d=$('outgoing');
   d.querySelector('p').textContent=[p.reason,p.model?.engine,p.model?.effort,...p.files.map(f=>f.name+' ('+f.size+' B)')].filter(Boolean).join(' · ');
   d.querySelector('pre').textContent=p.text;d.showModal();
  });
  group.hidden=j.status!=='queued'||node.hasAttribute('data-editing');
  const base={id:j.id,revision:j.editRevision||0};
  expiry.onchange=run(async()=>{if(!expiry.value)return;const minutes=Number(expiry.value);expiry.value='';await update({...base,action:'expire',minutes});});
  versions.hidden=!j.versionCount;
  versions.onclick=run(async()=>{
   const entries=await rpc('VERSIONS',{id:j.id});
   $('versions-list').replaceChildren(...entries.map((item,index)=>{
    const card=make('section',''),b=make('button','Restaurar para revisar');
    card.append(make('small',new Date(item.at).toLocaleString()),make('pre',item.text),b);
    b.onclick=run(async()=>{await update({...base,action:'restore',index,at:item.at});$('versions').close();});return card;
   }));$('versions').showModal();
  });
  const expired=j.expiresAt<=Date.now();
  CQView.text(hint,[j.conflict?'Posible contradicción':'',expired?'Caducado':j.expiresAt?'Caduca '+new Date(j.expiresAt).toLocaleString():''].filter(Boolean).join(' · '));
 }
 async function useReply(cid){
  const reply=await rpc('SOURCE_REPLY',{cid});
  if($('planner').open)return;
  await CQPlanner.open(state);
  $('plan-text').value=reply;$('plan-text').dispatchEvent(new Event('input',{bubbles:true}));
 }
 globalThis.CQReview=(s,load,error)=>{
  state=s;refresh=load;report=error;board();
  undo.hidden=!s.undo;
  if(s.undo){CQView.text(undo,'Deshacer · '+s.undo.label);undo.onclick=run(()=>update({action:'undo',token:s.undo.token}));}
  const jobs=new Map(s.jobs.map(j=>[j.id,j]));
  for(const node of $('queues').querySelectorAll('[data-job-id]')){
   const j=jobs.get(node.dataset.jobId);if(j)controls(node,j);
  }
  for(const node of $('queues').querySelectorAll('[data-conversation-id]')){
   const cid=node.dataset.conversationId,c=s.conversations[cid],bar=node.querySelector('.more-controls');
   if(!bar||!c||c.kind==='dot'||c.isNew||bar.querySelector('.use-reply'))continue;
   const b=make('button','Usar respuesta en otro chat');b.className='use-reply';
   b.onclick=run(()=>useReply(cid));bar.append(b);
  }
 };
})();
