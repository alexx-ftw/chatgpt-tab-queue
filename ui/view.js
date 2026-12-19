/* Shared presentation only. No sending, routing, storage migration or remote code. */
(() => {
  'use strict';
  // Keep edit leases across an extension reinjection, but cancel them when the
  // document actually closes. SPA switches retain drafts and their reservations.
  const previousEdits=globalThis.__CQEditLifecycle,editLeases=previousEdits?.leases||new Map();
  if(previousEdits)window.removeEventListener('pagehide',previousEdits.hide);
  const hide=event=>{if(!event.isTrusted||event.persisted)return;for(const close of editLeases.values())close().catch(()=>{});};
  window.addEventListener('pagehide',hide);globalThis.__CQEditLifecycle={leases:editLeases,hide};
  const el = (tag, value, cls) => { const n = document.createElement(tag); if (value !== undefined) n.textContent = value; if (cls) n.className = cls; return n; };
  const text = (node, value) => { value = String(value ?? ''); if (node.textContent !== value) node.textContent = value; };
  const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const icons = {
    pause:'M7 4v12M13 4v12',play:'m7 4 9 6-9 6z',trash:'M3 5h14M8 5V3h4v2M5 5l1 12h8l1-12M8 8v6M12 8v6',
    open:'M4 4h5M4 4v12h12v-5M11 3h6v6M17 3l-8 8',remove:'m5 5 10 10M5 15 15 5',edit:'m4 13 9-9 3 3-9 9-4 1z',
    retry:'M16 6a7 7 0 1 0 1 6M16 2v5h-5',copy:'M7 7h10v10H7zM4 13H3V3h10v1',clock:'M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6v4l3 2',
    warning:'M10 3 18 17H2zM10 8v4M10 14v.1',check:'m4 10 4 4 8-8',file:'M4 2h8l4 4v12H4zM12 2v5h4M7 11h6M7 14h4',
    image:'M3 3h14v14H3zM3 14l5-5 4 4 2-2 3 3M13 6h.01',search:'M8.5 3a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4',
    settings:'M3 5h14M3 15h14M7 3v4M13 13v4M3 10h14M12 8v4',queue:'M7 5h10M7 10h10M7 15h10M3 5h.01M3 10h.01M3 15h.01'
  };
  function icon(name) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    for (const [k,v] of Object.entries({viewBox:'0 0 20 20',width:'16',height:'16',fill:'none',stroke:'currentColor','stroke-width':'1.5','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'})) svg.setAttribute(k,v);
    const p = document.createElementNS(svg.namespaceURI,'path'); p.setAttribute('d',icons[name] || icons.file); svg.append(p); return svg;
  }
  function setIcon(button, name) { if (button.dataset.icon === name) return; button.dataset.icon = name; button.replaceChildren(icon(name)); }
  function button(label, fn, name, notify = () => {}) {
    const b = el('button', name ? undefined : label, name ? 'cq-icon-button' : 'cq-button'); b.type = 'button'; b.title = label; b.setAttribute('aria-label',label);
    if (name) setIcon(b,name);
    b.addEventListener('click', async () => { if (b.dataset.pending === 'true') return; b.dataset.pending = 'true'; b.setAttribute('aria-busy','true'); try { await fn(); } catch (e) { notify(e.message); } finally { b.dataset.pending = 'false'; b.removeAttribute('aria-busy'); } });
    return b;
  }
  function sync(parent, nodes) {
    const wanted = new Set(nodes);
    for (const node of [...parent.children]) if (!wanted.has(node)) node.remove();
    let cursor = parent.firstElementChild;
    for (const node of nodes) {
      if (node === cursor) { cursor = cursor.nextElementSibling; continue; }
      if (node.isConnected && parent.isConnected && parent.moveBefore) parent.moveBefore(node,cursor);
      else parent.insertBefore(node,cursor);
    }
  }
  function phase(job, paused = false) {
    const known = {held:['Revisar borrador','warning'],preparing:['Preparando','clock'],submitting:['Confirmando envío','clock'],uncertain:['Envío incierto','warning'],error:['Requiere revisión','warning']};
    const [label, symbol] = known[job?.status] || (paused ? ['En pausa','pause'] : ['Pendiente','clock']);
    return {label, symbol, attention:['held','uncertain','error'].includes(job?.status)};
  }
  function queueStatus(c, jobs, {paused=false,busy=false} = {}) {
    if(c?.editing)return paused?'Editando · En pausa global':'Editando';
    if (jobs.some(j => ['error','held','uncertain'].includes(j.status))) return 'Requiere revisión';
    if (jobs.some(j => j.status === 'submitting')) return 'Confirmando envío';
    if (jobs.some(j => j.status === 'preparing')) return 'Preparando';
    if (paused) return 'En pausa';
    if (c?.paused) return 'En pausa';
    if (c?.waiting || busy) return 'Esperando respuesta';
    if (String(c?.reason || '').startsWith('Esperando al navegador:')) return 'Reconectando…';
    if (c?.reason) return 'Esperando';
    return 'Pendiente';
  }
  function reviewBlocksResume(c,jobs){
    return !!c?.paused&&!c.editing&&jobs.some(j=>phase(j).attention);
  }
  function pauseAction(c,globalPaused=false,allowGlobal=false){
    if(c?.editing){
      const resume=c.editResume===false;
      return {type:resume?'RESUME':'PAUSE',global:false,label:resume?'Reanudar al terminar la edición':'Mantener en pausa después de editar',icon:resume?'play':'pause'};
    }
    if(globalPaused&&allowGlobal)return {type:'RESUME',global:true,label:'Reanudar todas las colas',icon:'play'};
    return {type:c?.paused?'RESUME':'PAUSE',global:false,label:c?.paused?'Reanudar esta cola':'Pausar esta cola',icon:c?.paused?'play':'pause'};
  }
  function groups(state, query='', mode='all', keep=new Set()) {
    const needle=normalize(query.trim()), map=new Map();
    for (const j of state.jobs || []) {
      const c=state.conversations[j.conversationId] || {id:j.conversationId,title:'Conversación'};
      if (!map.has(c.id)) map.set(c.id,{conversation:c,all:[],jobs:[]});
      const g=map.get(c.id);g.all.push(j);
      const match=!needle || normalize([c.title,j.text,...(j.files||[]).map(f=>f.name)].join('\n')).includes(needle);
      const filter=mode==='all' || (mode==='paused' && (state.paused||c.paused)) || (mode==='review' && ['held','error','uncertain'].includes(j.status));
      if ((match && filter) || keep.has(j.id)) g.jobs.push(j);
    }
    return [...map.values()].filter(g=>g.jobs.length);
  }
  const css = `
    .cq-job{display:grid;grid-template-columns:18px minmax(0,1fr) auto;gap:9px;padding:14px 0;border-top:1px solid var(--q-line);color:var(--q-fg);position:relative;min-width:0}
    .cq-number{color:var(--q-muted);font:12px/1.6 var(--q-font,system-ui);font-variant-numeric:tabular-nums;padding-top:2px;text-align:center}
    .cq-body{min-width:0}.cq-text{white-space:pre-wrap;overflow-wrap:anywhere;font-size:14px;line-height:1.6;margin:0}.cq-actions{display:flex;align-items:flex-start;gap:1px;align-self:start}
    .cq-icon-button,.cq-button{font:13px/1.35 var(--q-font,system-ui);display:inline-flex;align-items:center;justify-content:center;gap:6px;color:inherit;background:transparent;border:0;border-radius:9px;cursor:pointer;flex-shrink:0;transition:background .12s ease,opacity .12s ease}
    .cq-icon-button{width:30px;height:30px;padding:6px;color:var(--q-muted)}.cq-icon-button svg{flex-shrink:0}.cq-button{min-height:32px;padding:6px 11px;background:var(--q-soft)}
    .cq-icon-button:hover,.cq-button:hover{color:var(--q-fg);background:var(--q-hover)}.cq-icon-button:focus-visible,.cq-button:focus-visible,.cq-editor:focus-visible{outline:2px solid var(--q-focus,var(--q-fg));outline-offset:2px}
    .cq-icon-button:disabled,.cq-button:disabled{opacity:.4;cursor:default}.cq-icon-button[aria-busy=true],.cq-button[aria-busy=true]{opacity:.55;cursor:progress}
    .cq-phase{font-size:11px;line-height:1.5;color:var(--q-muted);display:flex;align-items:center;gap:5px;margin:6px 0 0}.cq-phase svg{width:13px;height:13px}.cq-phase[data-attention=true]{color:var(--q-warning)}
    .cq-files{display:flex;gap:5px;flex-wrap:wrap;margin-top:7px}.cq-file{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;border:1px solid var(--q-line);border-radius:8px;padding:4px 7px;font-size:11px;line-height:1.4;color:var(--q-muted)}
    .cq-file svg{width:14px;height:14px;flex-shrink:0}.cq-file-name{overflow-wrap:anywhere;min-width:0}.cq-file-size{white-space:nowrap;flex-shrink:0;font-size:10px}
    .cq-reason,.cq-feedback{font-size:12px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:7px;color:var(--q-muted)}.cq-feedback[data-error=true]{color:var(--q-warning)}
    .cq-edit-area{grid-column:2/-1;min-width:0}.cq-editor{display:block;width:100%;min-height:96px;max-height:45vh;resize:vertical;font:14px/1.6 var(--q-font,system-ui);background:var(--q-bg);border:1px solid var(--q-line);border-radius:12px;color:var(--q-fg);padding:10px 12px;box-sizing:border-box}
    .cq-edit-footer{display:flex;align-items:center;gap:7px;margin-top:8px;flex-wrap:wrap}.cq-edit-hint{font-size:11px;line-height:1.4;color:var(--q-muted);flex:1;min-width:130px}.cq-save{color:var(--q-bg);background:var(--q-fg)}.cq-save:hover{color:var(--q-bg);background:var(--q-fg);opacity:.86}
    .cq-job[hidden],.cq-job [hidden]{display:none!important}.cq-job[data-editing]{background:transparent}
    .cq-number{display:grid;place-items:center;background:var(--q-soft);color:var(--q-fg);border-radius:7px;min-width:21px;height:21px;padding:0;font-size:11px;font-weight:600}
    .cq-job{grid-template-columns:22px minmax(0,1fr) auto;gap:10px}
    .cq-actions{flex-wrap:wrap;justify-content:flex-end;max-width:128px}
    .cq-phase{font-size:12px;width:fit-content}.cq-phase>span:first-child{display:flex}
    .cq-job[data-attention=true] .cq-number,.cq-job[data-attention=true] .cq-reason{color:var(--q-warning);background:color-mix(in srgb,var(--q-warning) 10%,transparent)}
    .cq-reason{padding:7px 10px;border-radius:8px}
    .cq-review{margin-top:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    .cq-review button{color:var(--q-fg);background:var(--q-soft);border:1px solid var(--q-line);font-weight:550}
    .cq-review svg{flex-shrink:0}.cq-review button:hover{border-color:var(--q-muted)}
    .cq-text[data-folded=true]{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
    .cq-expand{padding:3px 0;background:none;color:var(--q-muted);font-size:12px;min-height:26px;text-decoration:underline;text-underline-offset:3px}
    .cq-expand:hover{background:none;color:var(--q-fg)}
    .cq-actions button[data-icon=remove]:hover{color:var(--q-danger,#d75a56)}
    .cq-file{background:var(--q-soft);border-radius:9px}
    @container (max-width:440px){.cq-job{grid-template-columns:21px minmax(0,1fr);gap:4px 8px}.cq-actions{grid-column:2;justify-self:end}}
    @media(hover:none),(pointer:coarse){.cq-icon-button{width:36px;height:36px}.cq-actions{opacity:1}}
    @media(max-width:440px){.cq-job{grid-template-columns:21px minmax(0,1fr);gap:6px 8px}.cq-actions{grid-column:2;justify-self:end;opacity:1!important}.cq-edit-area{grid-column:2}.cq-file{font-size:11px}.cq-text{font-size:13px}.cq-icon-button{width:34px;height:34px}}
    @media(prefers-reduced-motion:reduce){.cq-icon-button,.cq-button{transition:none}}
  `;
  function style() { return el('style',css); }
  function createJobList(container, options) {
    const {rpc,notify=()=>{},refresh=async()=>{},onEditing=()=>{},compact=false,isAlive=()=>true}=options;
    const drafts=options.drafts || new Map(), views=new Map();let live=true;
    const alive=()=>live&&isAlive();
    const fullJob=id=>rpc('GET_JOB',{id});
    function measure(message){
      if(!alive()||!message.clientWidth||message.dataset.folded!=='true')return;
      message.nextElementSibling.hidden=message.scrollHeight<=message.clientHeight+1;
    }
    const resize=new ResizeObserver(entries=>{for(const entry of entries)measure(entry.target);});
    function make(job) {
      const node=el('article',undefined,'job cq-job');node.dataset.jobId=job.id;
      const number=el('span','','number cq-number'),body=el('div',undefined,'cq-body'),read=el('div'),message=el('div','','text cq-text'),files=el('div',undefined,'files cq-files');
      const phaseNode=el('div',undefined,'cq-phase'),phaseIcon=el('span'),phaseLabel=el('span'),reason=el('div','','cq-reason'),feedback=el('div','','cq-feedback');feedback.setAttribute('role','status');feedback.hidden=true;
      phaseNode.append(phaseIcon,phaseLabel);read.append(message,files,phaseNode,reason);body.append(read,feedback);
      const actions=el('div',undefined,'actions cq-actions');node.append(number,body,actions);
      const v={node,job,number,body,read,message,files,phaseNode,phaseLabel,phaseIcon,reason,feedback,actions,form:null,missing:false,busy:false,fileSig:null,phaseIconName:null};
      const say=(value,error=false)=>{text(feedback,value);feedback.hidden=!value;feedback.dataset.error=String(error);};
      const act=(label,fn,name)=>button(label,fn,name,error=>say(error,true));
      v.copy=act('Copiar texto',async()=>{const full=await fullJob(v.job.id);await navigator.clipboard.writeText(full.text);say('Texto copiado.');},'copy');
      v.edit=act('Editar pendiente',async()=>{
        if(drafts.has(v.job.id)||v.busy)return;v.busy=true;
        const token=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
        let retained=false;
        editLeases.set(token,()=>rpc('EDIT_END',{id:v.job.id,token,save:false}));
        try {
          const reservation=await rpc('EDIT_BEGIN',{id:v.job.id,token}),full=reservation.job;
          if(!alive()||!node.isConnected)return;
          if(!['queued','error','held'].includes(full.status))throw Error('El mensaje ya se está enviando; no se ha modificado.');
          drafts.set(v.job.id,{value:full.text,base:full.text,editToken:token,job:{...v.job,text:full.text}});retained=true;
          beginEdit(v);onEditing(true);await refresh();
        } finally {
          v.busy=false;
          if(!retained){editLeases.delete(token);await rpc('EDIT_END',{id:v.job.id,token,save:false}).then(()=>rpc('EDIT_ACK',{id:v.job.id,token})).catch(e=>notify(e.message));}
        }
      },'edit');
      v.retry=act('Reintentar pendiente',async()=>{if(confirm('Comprueba que no se haya enviado y revisa el borrador antes de reactivar este pendiente. ¿Continuar?')){await rpc('RETRY',{id:v.job.id});await refresh();}},'retry');
      v.remove=act('Retirar pendiente',async()=>{if(['submitting','uncertain'].includes(v.job.status)&&!confirm('Este mensaje puede haberse enviado ya. ¿Retirarlo solo de la cola, sin borrarlo de ChatGPT?'))return;await rpc('REMOVE',{id:v.job.id});await refresh();},'remove');
      v.delivered=act('Ya está enviado',async()=>{if(v.job.status!=='uncertain')return;if(confirm('Confirma solo si ves este mensaje completo (incluidas sus selecciones y archivos) en el chat y su respuesta ya ha terminado. Se retirará este pendiente sin volver a enviarlo. ¿Confirmar?')){await rpc('CONFIRM_DELIVERED',{id:v.job.id});await refresh();}},'check');
      actions.append(v.copy,v.edit,v.remove);
      const review=el('div',undefined,'cq-review');
      for(const [control,label] of [[v.retry,'Reintentar'],[v.delivered,'Ya está enviado']]){
        control.className='cq-button';control.append(el('span',label));review.append(control);
      }
      read.append(review);v.review=review;
      v.expand=act('Ver más',async()=>{
        if(v.job.truncated&&!v.expanded){
          const full=await fullJob(v.job.id);
          if(!alive()||!v.job.truncated||!full.text.startsWith(v.job.text))return;
          text(message,full.text);
        }
        v.expanded=!v.expanded;fold(v);
      });
      v.expand.classList.add('cq-expand');message.after(v.expand);resize.observe(message);
      return v;
    }
    function endEdit(v,d) {
      if(d?.editToken){editLeases.delete(d.editToken);rpc('EDIT_ACK',{id:v.job.id,token:d.editToken}).catch(()=>{});}
      if(drafts.get(v.job.id)===d)drafts.delete(v.job.id);v.form?.remove();v.form=null;delete v.node.dataset.editing;v.read.hidden=false;v.actions.hidden=false;
      if(alive()){onEditing(drafts.size>0);v.edit.focus({preventScroll:true});refresh();}
    }
    function beginEdit(v, focus=true) {
      const d=drafts.get(v.job.id);if(!d||v.form)return;
      if(d.editToken)editLeases.set(d.editToken,()=>rpc('EDIT_END',{id:v.job.id,token:d.editToken,save:false}));
      v.node.dataset.editing='true';v.read.hidden=true;v.actions.hidden=true;
      const area=el('div',undefined,'cq-edit-area'),input=el('textarea',undefined,'cq-editor');input.value=d.value;input.setAttribute('aria-label','Editar mensaje pendiente');
      const footer=el('div',undefined,'cq-edit-footer'),hint=el('span','La cola espera mientras editas. Ctrl+Enter guarda · Esc cancela','cq-edit-hint');
      const say=e=>{text(v.feedback,e);v.feedback.hidden=false;v.feedback.dataset.error='true';};
      const save=button('Guardar',async()=>{
        if(v.missing||v.saving||!alive())return;v.saving=true;v.cancel.disabled=true;save.disabled=true;input.readOnly=true;
        try {
          // New edits validate revision and completion proof atomically in the
          // worker. A lost Save reply must not be rejected by a stale local base.
          if(!d.editToken){const fresh=await fullJob(v.job.id);if(fresh.text!==d.base)throw Error('El pendiente cambió en otra vista. Copia tu edición antes de cancelar y volver a abrirlo.');}
          // Old in-memory drafts predate edit ownership. Keep their manual pause;
          // never guess whether it was created by editing or by the user.
          const result=d.editToken?await rpc('EDIT_END',{id:v.job.id,token:d.editToken,save:true,base:d.base,text:input.value}):await rpc('EDIT',{id:v.job.id,text:input.value});
          endEdit(v,d);
          if(alive())notify(result?.editing?'Guardado. Queda otra edición abierta.':!d.editToken||result?.paused?'Guardado. Se mantiene la pausa de la cola.':'Guardado. La cola continúa automáticamente.');
        } finally {v.saving=false;v.cancel.disabled=false;input.readOnly=false;save.disabled=v.missing||!['queued','held','error'].includes(v.job.status);}
      },null,say);save.classList.add('cq-save');save.disabled=v.missing;
      const cancel=button('Cancelar',async()=>{
        if(v.saving||!alive())return;v.saving=true;cancel.disabled=true;save.disabled=true;input.readOnly=true;
        try {if(d.editToken)await rpc('EDIT_END',{id:v.job.id,token:d.editToken,save:false});endEdit(v,d);}
        finally {v.saving=false;cancel.disabled=false;input.readOnly=false;save.disabled=v.missing||!['queued','held','error'].includes(v.job.status);}
      },null,say);v.cancel=cancel;
      const copy=button('Copiar edición',async()=>{await navigator.clipboard.writeText(input.value);notify('Edición copiada.');},null,say);
      footer.append(hint,copy,cancel,save);area.append(input,footer);v.body.append(area);v.form=area;v.save=save;v.input=input;v.hint=hint;
      input.addEventListener('input',()=>{d.value=input.value;onEditing(true);});
      input.addEventListener('keydown',e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel.click();}else if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();e.stopPropagation();if(!save.disabled)save.click();}});
      if(focus)input.focus({preventScroll:true});
    }
    function fold(v){
      const label=v.expanded?'Ver menos':'Ver más';
      v.message.dataset.folded=String(!v.expanded);
      if(!v.expanded)requestAnimationFrame(()=>measure(v.message));
      text(v.expand,label);v.expand.title=label;v.expand.setAttribute('aria-label',label);
      v.expand.setAttribute('aria-expanded',String(!!v.expanded));
    }
    function updateView(v,job,index,ctx) {
      v.job=job;if(!v.missing)v.position=index;text(v.number,v.missing?'·':String(index+1));v.node.setAttribute('aria-label',v.missing?'Edición conservada':'Mensaje '+(index+1));
      const p=phase(job,ctx.paused);v.node.dataset.attention=String(p.attention);
      if(v.phaseIconName!==p.symbol){v.phaseIcon.replaceChildren(icon(p.symbol));v.phaseIconName=p.symbol;}
      text(v.phaseLabel,p.label);v.phaseNode.dataset.attention=String(p.attention);
      v.phaseNode.hidden=compact&&job.status==='queued';
      const value=job.text||'(Solo adjuntos)';
      if(v.preview!==value||v.truncated!==job.truncated){
        v.preview=value;v.truncated=job.truncated;v.expanded=false;text(v.message,value);
        v.expand.hidden=true;
        fold(v);
      }
      const reason=job.reason||(job.status==='uncertain'?'Comprueba el historial antes de confirmar el envío.':p.attention?'Revisa el borrador y comprueba si el mensaje ya se envió antes de reintentar.':'');
      text(v.reason,reason);v.reason.hidden=!reason;
      const fileSig=JSON.stringify(job.files||[]);
      if(fileSig!==v.fileSig){v.fileSig=fileSig;v.files.replaceChildren();for(const f of job.files||[]){const chip=el('span',undefined,'file cq-file');chip.title=f.name;chip.append(icon(String(f.type).startsWith('image/')?'image':'file'),el('span',f.name,'cq-file-name'),el('span',globalThis.CQClient.prettySize(f.size),'cq-file-size'));v.files.append(chip);}}
      v.files.hidden=!job.files?.length;v.edit.hidden=!['queued','held','error'].includes(job.status);v.retry.hidden=!['held','error'].includes(job.status);v.delivered.hidden=job.status!=='uncertain'||v.missing||String(job.conversationId||'').startsWith('draft:');
      v.review.hidden=v.retry.hidden&&v.delivered.hidden;
      if(drafts.has(job.id)){beginEdit(v,false);if(v.save){v.save.disabled=v.saving||v.missing||!['queued','held','error'].includes(job.status);if(v.missing)text(v.hint,'Ya no está en cola. Tu edición se conserva para copiarla.');}}
    }
    return {
      update(jobs,ctx={}) {
        if(!alive())return;const shown=[...jobs],present=new Set(jobs.map(j=>j.id));
        for(const [id,d] of drafts)if(!present.has(id))shown.splice(Math.min(views.get(id)?.position??shown.length,shown.length),0,d.job);
        const nodes=[];
        for(const [index,j] of shown.entries()) {let v=views.get(j.id);if(!v){v=make(j);views.set(j.id,v);}v.missing=!present.has(j.id);updateView(v,j,ctx.positions?.get(j.id)??index,ctx);nodes.push(v.node);}
        for(const [id,v] of views)if(!nodes.includes(v.node)){resize.unobserve(v.message);v.node.remove();views.delete(id);}
        sync(container,nodes);
      },
      get editing(){return drafts.size>0;},get editingIds(){return new Set(drafts.keys());},
      discardEdits(){for(const v of views.values()){const d=drafts.get(v.job.id);if(d?.editToken)editLeases.delete(d.editToken);drafts.delete(v.job.id);v.form?.remove();v.form=null;delete v.node.dataset.editing;v.read.hidden=false;v.actions.hidden=false;}onEditing(false);},
      dispose(){live=false;resize.disconnect();views.clear();}
    };
  }
  globalThis.CQView = {el,text,icon,setIcon,button,sync,phase,queueStatus,pauseAction,reviewBlocksResume,groups,css,style,createJobList};
})();
