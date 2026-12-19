import {compile} from '../core/network.mjs';
const $=id=>document.getElementById(id),el=(tag,text)=>{const e=document.createElement(tag);e.textContent=text;return e;};
const blank=()=>({deps:[],text:'',url:'',when:'',negative:false});
let nodes=[blank(),blank(),{...blank(),deps:[1,2],text:'Compara ambas respuestas.\n\n{{respuesta_1}}\n\n{{respuesta_2}}'}],selected=0;
let saved=[],originalVars='',titles=new Map(),requestId=crypto.randomUUID(),dirty=false;
function status(text,error=false){$('status').textContent=text;$('status').dataset.error=String(error);}
const run=fn=>async()=>{try{await fn();}catch(e){status(e.message,true);}};
function change(){dirty=true;requestId=crypto.randomUUID();status('');}
function lines(){
 const svg=document.querySelector('svg'),origin=$('canvas').getBoundingClientRect();svg.replaceChildren();
 for(const [i,n] of nodes.entries())for(const k of n.deps){
  const a=$('n'+k).getBoundingClientRect(),b=$('n'+(i+1)).getBoundingClientRect();
  const x=a.right-origin.left,y=a.top+a.height/2-origin.top,u=b.left-origin.left,v=b.top+b.height/2-origin.top;
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d','M'+x+' '+y+' C'+(x+32)+' '+y+' '+(u-32)+' '+v+' '+u+' '+v+' m-7 -4 l7 4 -7 4');svg.append(path);
 }
}
function draw(){
 const target=$('columns'),levels=[];target.replaceChildren();
 nodes.forEach((n,i)=>{
  const level=n.deps.length?1+Math.max(...n.deps.map(d=>levels[d-1])):0;levels.push(level);
  if(!target.children[level])target.append(el('div',''));
  const b=el('button','');b.id='n'+(i+1);b.setAttribute('aria-pressed',String(i===selected));
  b.append(el('strong','Nodo '+(i+1)),el('span',n.text.trim()||'Escribe una tarea'),el('small',titles.get(n.url)||n.url.slice(-14)||'Sin destino'));
  b.onclick=()=>{selected=i;render();$('n'+(i+1)).focus();};target.children[level].append(b);
 });
 lines();
}
function render(){
 const n=nodes[selected];$('title').textContent='Nodo '+(selected+1);
 for(const key of ['url','text','when'])$(key).value=n[key];
 $('rule').value=n.negative?'no':'yes';
 $('when').disabled=$('rule').disabled=!n.deps.length;
 $('deps').replaceChildren();$('tokens').replaceChildren();
 if(!selected)$('deps').textContent='Inicio independiente';
 for(let i=1;i<=selected;i++){
  const label=el('label','Nodo '+i),box=el('input','');box.type='checkbox';box.checked=n.deps.includes(i);
  box.onchange=()=>{n.deps=box.checked?[...n.deps,i]:n.deps.filter(x=>x!==i);if(!n.deps.length)n.when='';change();render();};
  label.prepend(box);$('deps').append(label);
  if(box.checked){
   const b=el('button','＋ Respuesta '+i);
   b.onclick=()=>{const t=$('text');t.setRangeText('{{respuesta_'+i+'}}',t.selectionStart,t.selectionEnd,'end');n.text=t.value;change();draw();t.focus();};$('tokens').append(b);
  }
 }
 $('append').disabled=nodes.length>=24;$('remove').disabled=nodes.length===1;
 draw();
}
for(const key of ['url','text','when','rule'])$(key).oninput=()=>{const n=nodes[selected];if(key==='rule')n.negative=$('rule').value==='no';else n[key]=$(key).value;change();draw();};
$('append').onclick=()=>{nodes.push(blank());selected=nodes.length-1;change();render();$('n'+nodes.length).scrollIntoView({block:'nearest'});};
$('remove').onclick=()=>{if(!confirm('¿Quitar el último nodo?'))return;nodes.pop();selected=Math.min(selected,nodes.length-1);change();render();};
function variables(){
 const result=Object.create(null);
 for(const row of $('variables').value.split('\n').filter(x=>x.trim())){
  const i=row.indexOf('='),name=row.slice(0,i).trim();
  if(i<1||!/^[\p{L}\d_-]{1,60}$/u.test(name)||!row.slice(i+1).trim()||Object.hasOwn(result,name))throw Error('Revisa los nombres y valores de las variables.');
  result[name]=row.slice(i+1);
 }
 return result;
}
$('variables').oninput=change;
async function write(key,before,value){
 await navigator.locks.request('cq-network-settings',async()=>{
  const existing=(await chrome.storage.local.get(key))[key]??(key==='networks'?[]:'');
  if(JSON.stringify(existing)!==JSON.stringify(before))throw Error('Hay cambios en otra ventana. Conserva tu texto y recarga antes de guardar.');
  await chrome.storage.local.set({[key]:value});
 });
}
$('persist').onclick=run(async()=>{variables();const value=$('variables').value;await write('networkVars',originalVars,value);originalVars=value;status('Variables guardadas.');});
function library(){$('library').replaceChildren(new Option('Abrir diseño…',''),...saved.map((s,i)=>new Option(s.name,String(i))));}
$('save').onclick=run(async()=>{
 const name=prompt('Nombre del diseño')?.trim();if(!name)return;
 if(saved.some(x=>x.name===name)&&!confirm('¿Sustituir el diseño?'))return;
 const next=[{name,nodes:structuredClone(nodes)},...saved.filter(x=>x.name!==name)];
 await write('networks',saved,next);saved=next;library();$('library').value='0';dirty=false;status('Diseño guardado.');
});
$('library').onchange=()=>{const s=saved[$('library').value];if(!s||dirty&&!confirm('¿Descartar cambios y cargar este diseño?'))return;nodes=structuredClone(s.nodes);selected=0;change();dirty=false;render();};
$('forget').onclick=run(async()=>{const s=saved[$('library').value];if(!s||!confirm('¿Eliminar '+s.name+'?'))return;const next=saved.filter(x=>x!==s);await write('networks',saved,next);saved=next;library();});
$('launch').onclick=run(async()=>{
 const vars=variables(),plan=compile(nodes,vars);
 if($('launch').dataset.sent===requestId){
  if(!confirm('Este diseño ya se encoló. ¿Crear otra ejecución?'))return;
  change();
 }
 if(!confirm('¿Encolar estos mensajes? Las respuestas indicadas se compartirán entre los destinos.\n\n'+plan.map((p,i)=>(i+1)+' · '+p.target.url+'\n'+p.text.slice(0,180)).join('\n\n')))return;
 $('launch').disabled=true;
 try{
  const submitted=requestId;
  await CQClient.rpc('STUDIO',{action:'network',nodes,variables:vars,requestId:submitted});
  $('launch').dataset.sent=submitted;
  status('Flujo en cola. Abre Supervisión para seguirlo.');
 }finally{$('launch').disabled=false;}
});
new ResizeObserver(lines).observe($('canvas'));
render();
run(async()=>{
 const data=await chrome.storage.local.get(['networkVars','networks']);saved=data.networks||[];library();originalVars=data.networkVars||'';if(!dirty)$('variables').value=originalVars;
 const s=await CQClient.rpc('GET_STATE');
 for(const c of Object.values(s.conversations))if(!c.isNew&&c.kind!=='dot'){titles.set(c.url,c.title);$('chats').append(new Option(c.title,c.url));}
 draw();
})();
