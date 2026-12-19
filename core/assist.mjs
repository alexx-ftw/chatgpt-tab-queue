export function isDecision(text){
 const clean=text.replace(/^\s*>.*$/gm,'').trim().toLowerCase();
 const tail=clean.slice(-600);
 if(/(?:borr|elimin|publica|envía|envi[ae]r|comprar|delete|remove|publish|send|purchase|necesito (?:que|tu)|elige (?:una|entre)|please (?:confirm|choose)|i need (?:your|you)|cuál (?:de|prefieres)|qué opción|which (?:one|option)|me confirmas|can you confirm)/i.test(tail))return true;
 return !/(?:¿(?:quieres que (?:también|además)|te gustaría que|te interesa|alguna otra)|would you (?:also )?like me to|si quieres,? (?:puedo|también)|¿(?:verdad|no|cierto)|, right)\b[^?]*\?[\s*_]*$/i.test(tail);
}
export function matches(node,answer){
 const text=answer.toLowerCase().trim(),needle=node.match.toLowerCase().trim();
 if(!needle)return true;
 switch(node.operator){
  case 'exact':return text===needle;
  case 'starts':return text.startsWith(needle);
  case 'absent':return !text.includes(needle);
  default:return text.includes(needle);
 }
}
export async function flowMark(flow,answer){
 const normal=answer.trim().toLowerCase().replace(/\s+/g,' ');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(normal));
 return flow.step+'-'+Array.from(new Uint8Array(digest)).join('.');
}
export function waitGrace(j,settings,key,now){
 const seconds=settings.delay;
 if(![5,10,30].includes(seconds)){delete j.grace;return false;}
 if(!j.grace||j.grace.key!==key||j.grace.seconds!==seconds||now>j.grace.until+5000)
  j.grace={key,seconds,until:now+seconds*1000};
 if(j.grace.until>now)return true;
 delete j.grace;return false;
}
export function timedStats(history){
 const groups=new Map();
 for(const h of history){
  if(!(h.duration>0&&h.duration<86400000))continue;
  const key=JSON.stringify([h.conversationId,h.engine,h.effort]);
  if(!groups.has(key))groups.set(key,{cid:h.conversationId,model:[h.engine,h.effort].filter(Boolean).join(' · ')||'Sin identificar',samples:[]});
  groups.get(key).samples.push(h.duration);
 }
 return [...groups.values()].map(({cid,model,samples})=>{
  samples.sort((a,b)=>a-b);
  const mid=Math.floor(samples.length/2);
  return {cid,model,n:samples.length,median:(samples[mid]+samples[Math.floor((samples.length-1)/2)])/2,p90:samples[Math.ceil(samples.length*.9)-1]};
 });
}
export function draftList(items,now,entry){
 const live=(items||[]).filter(x=>x.at>now-86400000&&x.key!==entry?.key);
 if(entry?.text.trim())live.unshift(entry);
 return live.slice(0,20);
}
export function newer(remote,local){
 const a=remote.split('.'),b=local.split('.');
 for(let i=0;i<4;i++){const diff=Number(a[i]||0)-Number(b[i]||0);if(diff)return diff>0;}
 return false;
}
export function published(xml,id){
 if(typeof xml!=='string'||xml.length>16000||!xml.includes('appid="'+id+'"'))throw Error('Canal desconocido');
 const v=xml.match(/<updatecheck\b[^>]*\bversion="([0-9]+(?:\.[0-9]+){1,3})"/)?.[1];
 if(!v||!xml.includes('codebase="https://github.com/alexx-ftw/chatgpt-tab-queue/releases/download/v'+v+'/chatgpt-queue.crx"'))throw Error('Versión no verificada');
 return v;
}
