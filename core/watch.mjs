import {blocked} from './network.mjs';
export function watchQueue(s,now,seen){
 const stalled=[];
 for(const c of Object.values(s.conversations)){
  const j=s.jobs.find(x=>x.conversationId===c.id);
  if(s.paused||c.paused||!j||blocked(j)||j.status!=='queued'||j.notBefore>now||j.expiresAt<=now||c.waiting||j.after||c.editPause||
     /horario local|límite de fallos|agotó el tiempo|cuota|turno libre|sin conexión|borrador|modelo|adjuntos/i.test(c.reason||'')){seen.delete(c.id);continue;}
  let entry=seen.get(c.id);
  if(!entry||entry.id!==j.id){entry={id:j.id,since:now};seen.set(c.id,entry);}
  if(now-entry.since>=180000)stalled.push({cid:c.id,entry});
 }
 for(const id of seen.keys())if(!s.conversations[id])seen.delete(id);
 return stalled;
}
export function active(s,now){
 return Object.values(s.conversations).some(c=>c.waiting&&!c.paused&&!s.paused)||
  s.jobs.some(j=>['preparing','submitting'].includes(j.status)||(!s.paused&&!s.conversations[j.conversationId]?.paused&&!blocked(j)&&j.status==='queued'&&!(j.notBefore>now)&&!(j.expiresAt<=now)))||
  s.removals?.some(r=>r.expires<=now+15000);
}
