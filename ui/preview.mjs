import {getState,readPart} from '../core/db.mjs';
const query=new URLSearchParams(location.search),out=document.getElementById('preview-text');
try{
 const s=await getState(),j=s.jobs.find(x=>x.id===query.get('job')),f=j?.files.find(x=>x.id===query.get('file'));
 if(!f)throw Error('El adjunto ya no está disponible.');
 document.title=document.getElementById('filename').textContent=f.name;
 const pdf=f.type==='application/pdf'||/\.pdf$/i.test(f.name);
 if(f.size>(pdf?32:2)*1024*1024)throw Error('El archivo supera el límite de vista previa.');
 const parts=[];let size=0;
 for(let i=0;size<f.size&&i<200;i++){
  const bytes=await readPart(f.id,i);if(!bytes?.byteLength)break;
  parts.push(bytes);size+=bytes.byteLength;
 }
 if(size!==f.size)throw Error('Archivo incompleto.');
 const blob=new Blob(parts,{type:pdf?'application/pdf':'text/plain'});
 if(pdf){
  if(await blob.slice(0,5).text()!=='%PDF-')throw Error('Cabecera PDF no válida.');
  const frame=document.createElement('iframe');frame.title=f.name;frame.width='100%';frame.height='850';
  const url=URL.createObjectURL(blob);frame.src=url;out.replaceWith(frame);
  addEventListener('pagehide',()=>URL.revokeObjectURL(url),{once:true});
 }else out.textContent=await blob.text();
}catch(e){out.textContent=e.message;}
