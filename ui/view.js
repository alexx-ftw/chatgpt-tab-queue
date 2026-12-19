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
    send:'M3 9 17 3 11 17 9 11 3 9ZM9 11l8-8',
    up:'M5 11l5-5 5 5',down:'M5 8l5 5 5-5',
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
    label=globalThis.CQTranslate?.(label)||label;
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
    return {label:globalThis.CQTranslate?.(label)||label, symbol, attention:['held','uncertain','error'].includes(job?.status)};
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
      const match=!needle || normalize([c.title,c.project,j.text,...(j.files||[]).map(f=>f.name)].join('\n')).includes(needle);
      const filter=mode==='all' || (mode==='paused' && (state.paused||c.paused)) || (mode==='review' && (['held','error','uncertain'].includes(j.status)||j.expiresAt<=Date.now()||j.conflict||c.question));
      if ((match && filter) || keep.has(j.id)) g.jobs.push(j);
    }
    return [...map.values()].filter(g=>g.jobs.length);
  }
  const css = `
    @media(prefers-reduced-motion:no-preference){.cq-job{animation:cq-enter .16s ease-out}@keyframes cq-enter{from{opacity:0;transform:translateY(-3px)}to{opacity:1;transform:none}}}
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
    .cq-actions{flex-wrap:wrap;justify-content:flex-end;max-width:152px}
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
    .cq-meta{font-size:11px;line-height:1.55;color:var(--q-muted);margin-top:4px;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
    button.cq-number{border:0;cursor:grab;height:25px;min-width:22px;align-self:start;touch-action:manipulation}
    button.cq-number:disabled{cursor:default}
    button.cq-number:not(:disabled):hover,.cq-number[aria-expanded=true]{background:var(--q-hover);outline:1px solid var(--q-muted)}
    .cq-job[data-over=true]{box-shadow:inset 0 2px var(--q-fg)}
    .cq-actions [data-icon=send]{color:var(--q-fg);background:var(--q-soft)}
    .cq-moves{display:flex;gap:4px;align-items:center;margin-top:6px;flex-wrap:wrap}
    .cq-moves button{padding:4px 8px;min-height:28px;font-size:12px}
    .cq-preview{display:block;max-width:min(100%,240px);max-height:180px;border-radius:10px;margin-top:6px}
    button.cq-file{font-family:inherit;text-align:left;cursor:zoom-in}
    button.cq-file[aria-expanded=true]{cursor:zoom-out}
    .cq-job .cq-file-name{word-break:break-word}
    @media(prefers-reduced-motion:no-preference){
      .cq-job{animation:cq-arrive .16s ease-out}
      @keyframes cq-arrive{from{opacity:0;transform:translateY(4px)}}
    }
    @media(prefers-reduced-motion:reduce){.cq-icon-button,.cq-button{transition:none}}
  `;
  function style() { return el('style',css); }
  function undoNotice(result,rpc,notify){
    if(!result?.expires)return;
    const host=el('div'),root=host.attachShadow({mode:'open'});
    host.style.cssText='position:fixed;inset:auto 16px 22px auto;max-width:calc(100vw - 32px);z-index:2147483647';
    const box=el('div');box.setAttribute('role','status');
    box.style.cssText='display:flex;align-items:center;gap:16px;padding:12px 16px;border-radius:14px;background:#202524;color:#fff;box-shadow:0 6px 26px #0003;font:14px system-ui';
    const undo=button('Deshacer',async()=>{
      await rpc('UNDO_JOB',{id:result.id});host.remove();
    },null,error=>{host.remove();notify(error);});
    undo.style.cssText='font:600 14px system-ui;background:none;border:0;color:#83ebd1;cursor:pointer;padding:5px';
    box.append(el('span','Mensaje retirado'),undo);root.append(box);document.body.append(host);
    setTimeout(()=>host.remove(),Math.min(15000,Math.max(0,result.expires-Date.now())));
  }
  function guidance(job){
    if(job.status==='uncertain')return 'Comprueba el historial del chat. Si ves el mensaje completo y la respuesta terminó, pulsa «Ya está enviado».';
    if(job.status==='held')return 'Compara el texto con el borrador del chat antes de reintentar.';
    if(job.status!=='error')return '';
    const reason=job.reason||'';
    if(/modelo|esfuerzo|herramientas/i.test(reason))return 'Abre el chat y selecciona la configuración indicada en el pendiente.';
    if(/archivo|adjunto/i.test(reason))return 'Comprueba que los archivos estén disponibles y que haya terminado la carga.';
    if(/borrador|editor/i.test(reason))return 'Comprueba el historial y recupera el borrador desde Todas las colas si hace falta.';
    if(/conexión|network|offline/i.test(reason))return 'Recupera la conexión y comprueba el historial antes de reintentar.';
    return 'Comprueba si ya aparece en el historial del chat antes de reintentar.';
  }
  function age(createdAt){
    const minutes=Math.floor((Date.now()-createdAt)/60000);
    if(!Number.isFinite(minutes))return '';
    if(minutes<1)return 'Ahora';
    return minutes<60?minutes+' min':Math.floor(minutes/60)+' h '+minutes%60+' min';
  }
  function createJobList(container, options) {
    let dragId=null;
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
      const number=el('button','','number cq-number'),body=el('div',undefined,'cq-body'),read=el('div'),message=el('div','','text cq-text'),files=el('div',undefined,'files cq-files');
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
      number.type='button';number.title='Arrastra, pulsa o usa Alt + ↑ / ↓ para reordenar';
      if(options.plan){
        v.plan=act('Planificar',()=>options.plan(v.job));
        v.plan.classList.add('cq-plan');read.append(v.plan);
      }
      v.meta=el('div','','cq-meta');read.append(v.meta);
      const move=async(to,priority=false)=>{
        await rpc('MOVE_JOB',{id:v.job.id,to,priority});
        if(priority)notify('Primero en la cola. Se enviará cuando el chat esté libre.');
        await refresh();
      };
      v.send=act('Enviar ahora',()=>move(null,true),'send');
      const moves=el('div',undefined,'cq-moves');moves.hidden=true;v.moves=moves;
      v.up=act('Subir',()=>move(v.prev));v.down=act('Bajar',()=>move(v.next));
      const quickEdit=act('Editar texto',()=>v.edit.click());
      moves.append(v.up,v.down,quickEdit);read.append(moves);
      number.setAttribute('aria-expanded','false');
      number.onclick=()=>{moves.hidden=!moves.hidden;number.setAttribute('aria-expanded',String(!moves.hidden));};
      node.oncontextmenu=e=>{
        if(e.target.closest('input,textarea,button')||getSelection()?.toString()||v.edit.hidden)return;
        e.preventDefault();if(number.disabled)moves.hidden=!moves.hidden;else number.click();
      };
      number.onkeydown=e=>{
        if(!e.altKey||!['ArrowUp','ArrowDown'].includes(e.key))return;
        e.preventDefault();(e.key==='ArrowUp'?v.up:v.down).click();
      };
      number.ondragstart=e=>{
        if(!number.draggable){e.preventDefault();return;}
        dragId=v.job.id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('application/x-cq-job',dragId);
      };
      number.ondragend=()=>{dragId=null;for(const x of views.values())delete x.node.dataset.over;};
      node.ondragover=e=>{if(dragId&&dragId!==v.job.id&&number.draggable){e.preventDefault();node.dataset.over='true';}};
      node.ondragleave=e=>{if(!node.contains(e.relatedTarget))delete node.dataset.over;};
      node.ondrop=e=>{
        if(!dragId||!number.draggable)return;
        e.preventDefault();e.stopPropagation();delete node.dataset.over;
        const id=dragId;dragId=null;
        if(id!==v.job.id)rpc('MOVE_JOB',{id,to:v.job.id}).then(refresh).catch(e=>say(e.message,true));
      };
      v.remove=act('Retirar pendiente',async()=>{if(['submitting','uncertain'].includes(v.job.status)&&!confirm('Este mensaje puede haberse enviado ya. ¿Retirarlo solo de la cola, sin borrarlo de ChatGPT?'))return;if(v.job.status==='queued'){
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)
          node.animate?.([{opacity:1},{opacity:.4,transform:'translateX(6px)'}],{duration:140});
        const result=await rpc('DISCARD_JOB',{id:v.job.id});
        undoNotice(result,rpc,notify);
      }else await rpc('REMOVE',{id:v.job.id});
      await refresh();},'remove');
      v.delivered=act('Ya está enviado',async()=>{if(v.job.status!=='uncertain')return;if(confirm('Confirma solo si ves este mensaje completo (incluidas sus selecciones y archivos) en el chat y su respuesta ya ha terminado. Se retirará este pendiente sin volver a enviarlo. ¿Confirmar?')){await rpc('CONFIRM_DELIVERED',{id:v.job.id});await refresh();}},'check');
      actions.append(v.send,v.copy,v.edit,v.remove);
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
      const past=[],future=[];
      function back(from,to){
        if(!from.length||v.saving)return;
        to.push(input.value);d.value=input.value=from.pop();input.focus();onEditing(true);
      }
      const undo=button('Deshacer cambio',()=>back(past,future),null,say),redo=button('Rehacer cambio',()=>back(future,past),null,say);
      input.addEventListener('beforeinput',()=>{if(past.at(-1)!==input.value)past.push(input.value);if(past.length>25)past.shift();future.length=0;});
      footer.append(hint,undo,redo,copy,cancel,save);area.append(input,footer);v.body.append(area);v.form=area;v.save=save;v.input=input;v.hint=hint;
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
      const queued=job.status==='queued'&&!v.missing;
      v.prev=ctx.rows[index-1]?.status==='queued'?ctx.rows[index-1].id:null;
      v.next=ctx.rows[index+1]?.status==='queued'?ctx.rows[index+1].id:null;
      v.number.disabled=!queued||(!v.prev&&!v.next)||!!ctx.filtered;v.number.draggable=!v.number.disabled;
      v.number.setAttribute('aria-label',v.number.disabled?'Posición '+(index+1):'Reordenar mensaje '+(index+1));
      if(v.number.disabled){v.moves.hidden=true;v.number.setAttribute('aria-expanded','false');}
      v.up.disabled=!v.prev;v.down.disabled=!v.next;v.send.hidden=!queued;v.send.disabled=!!ctx.paused;
      v.send.title=ctx.paused?'Reanuda la cola para enviar':'Enviar ahora o al terminar la respuesta actual';
      const m=job.model||{},model=m.engine||m.effortLabel||'',effort=m.effort||'';
      if(v.plan)v.plan.hidden=!!job.chain||!!job.run||!queued&&!job.planBlocked;
      const date=job.notBefore>Date.now()?new Date(job.notBefore).toLocaleString('es-ES',{dateStyle:'short',timeStyle:'short'}):'';
      const waiting=ctx.waitReason&&index===0?ctx.waitReason:index>0&&queued?'Detrás de '+index:'';
      const detail=[waiting,job.chain?.label,job.run&&('Turno '+job.run.index+'/'+job.run.count),job.after&&'Espera otra cola',date&&'Desde '+date,job.link?'Vinculado':'',model,effort&&!model.toLowerCase().includes(effort.toLowerCase())?effort:'',age(job.createdAt)].filter(Boolean).join(' · ');
      text(v.meta,detail);v.meta.hidden=!detail;
      if(job.createdAt)v.meta.title=new Date(job.createdAt).toLocaleString('es-ES');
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
      const reason=[job.reason,guidance(job)].filter(Boolean).join('\n');
      text(v.reason,reason);v.reason.hidden=!reason;
      const fileSig=JSON.stringify(job.files||[]);
      if(fileSig!==v.fileSig){v.fileSig=fileSig;v.files.replaceChildren();for(const f of job.files||[]){const image=/^image\/(png|jpeg|gif|webp|avif)$/i.test(f.type)&&f.size<=12*1024*1024;
        const doc=options.plan&&(/\.(?:pdf|txt|md|[cm]?js|tsx?|jsx|py|rs|go|java|cpp|h|css|html|json|yaml|yml|xml|sh|log|csv|sql)$/i.test(f.name)||f.type==='application/pdf');
        const chip=el(image||doc?'button':'span',undefined,'file cq-file');
        if(doc){
          chip.type='button';chip.setAttribute('aria-label','Abrir vista previa de '+f.name);
          chip.onclick=()=>window.open('preview.html?'+new URLSearchParams({job:job.id,file:f.id}),'_blank','noopener');
        }
        if(image){
          chip.type='button';chip.setAttribute('aria-label','Vista previa de '+f.name);chip.setAttribute('aria-expanded','false');
          let preview;
          chip.onclick=async()=>{
            if(preview){preview.remove();preview=null;chip.setAttribute('aria-expanded','false');return;}
            chip.disabled=true;
            try{
              const url=await rpc('IMAGE_PREVIEW',{id:job.id,fileId:f.id});
              if(!chip.isConnected||!url?.startsWith('data:image/png;base64,'))return;
              preview=el('img',undefined,'cq-preview');preview.alt=f.name;preview.src=url;chip.after(preview);
              chip.setAttribute('aria-expanded','true');
            }catch(e){notify(e.message);}finally{chip.disabled=false;}
          };
        }
        chip.title=f.name;chip.append(icon(String(f.type).startsWith('image/')?'image':'file'),el('span',f.name,'cq-file-name'),el('span',globalThis.CQClient.prettySize(f.size),'cq-file-size'));v.files.append(chip);}}
      Array.from(v.files.querySelectorAll('.cq-file-size')).forEach((el,i)=>{
        const percent=job.attempt?.stage==='uploading'?job.attempt.progress?.[i]:null;
        text(el,Number.isFinite(percent)?percent+' %':globalThis.CQClient.prettySize(job.files[i].size));
      });
      v.files.hidden=!job.files?.length;v.edit.hidden=!['queued','held','error'].includes(job.status);v.retry.hidden=!['held','error'].includes(job.status);v.delivered.hidden=job.status!=='uncertain'||v.missing||String(job.conversationId||'').startsWith('draft:');
      v.review.hidden=v.retry.hidden&&v.delivered.hidden;
      if(drafts.has(job.id)){beginEdit(v,false);if(v.save){v.save.disabled=v.saving||v.missing||!['queued','held','error'].includes(job.status);if(v.missing)text(v.hint,'Ya no está en cola. Tu edición se conserva para copiarla.');}}
    }
    return {
      update(jobs,ctx={}) {
        if(!alive())return;const shown=[...jobs],present=new Set(jobs.map(j=>j.id));
        for(const [id,d] of drafts)if(!present.has(id))shown.splice(Math.min(views.get(id)?.position??shown.length,shown.length),0,d.job);
        ctx={...ctx,rows:ctx.all||jobs};
        const before=new Map([...views.values()].map(v=>[v.node,v.position]));
        const nodes=[];
        for(const [index,j] of shown.entries()) {let v=views.get(j.id);if(!v){v=make(j);views.set(j.id,v);}v.missing=!present.has(j.id);updateView(v,j,ctx.positions?.get(j.id)??index,ctx);nodes.push(v.node);}
        const liveNodes=new Set(nodes);for(const [id,v] of views)if(!liveNodes.has(v.node)){resize.unobserve(v.message);v.node.remove();views.delete(id);}
        sync(container,nodes);
        if(!matchMedia('(prefers-reduced-motion: reduce)').matches)for(const v of views.values()){
          const old=before.get(v.node);
          if(old!==undefined&&old!==v.position)v.node.animate?.([{transform:'translateY('+(old<v.position?-8:8)+'px)'},{transform:'none'}],{duration:160,easing:'ease-out'});
        }
      },
      get editing(){return drafts.size>0;},get editingIds(){return new Set(drafts.keys());},
      discardEdits(){for(const v of views.values()){const d=drafts.get(v.job.id);if(d?.editToken)editLeases.delete(d.editToken);drafts.delete(v.job.id);v.form?.remove();v.form=null;delete v.node.dataset.editing;v.read.hidden=false;v.actions.hidden=false;}onEditing(false);},
      dispose(){live=false;resize.disconnect();views.clear();}
    };
  }
  globalThis.CQView = {el,text,icon,setIcon,button,sync,phase,queueStatus,pauseAction,reviewBlocksResume,groups,css,style,createJobList};
})();
