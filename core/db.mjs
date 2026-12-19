import {newState} from './model.mjs';
const DB_NAME='eros-chatgpt-queue-2';
let opening;
export async function checksum(bytes){
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export function consolidate(s){
 const cache=new Map(),dropped=[];
 for(const j of s.jobs){
  const used=new Set(j.files.map(f=>f.id));
  for(const f of j.files){
   if(!f.signature)continue;
   const key=JSON.stringify([f.name,f.type,f.size,f.signature]);
   const id=cache.get(key);
   if(!id)cache.set(key,f.id);
   else if(j.status==='queued'&&!used.has(id)&&!s.conversations[j.conversationId]?.editPause){
    dropped.push(f.id);f.id=id;used.add(id);
   }
  }
 }
 return [...new Set(dropped)];
}
export function openDB(){
  if(!opening)opening=new Promise((resolve,reject)=>{
    const r=indexedDB.open(DB_NAME,1);
    r.onupgradeneeded=()=>{
      r.result.createObjectStore('meta');
      r.result.createObjectStore('files',{keyPath:'id'});
      const parts=r.result.createObjectStore('parts',{keyPath:['fileId','index']});parts.createIndex('fileId','fileId');
    };
    r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();opening=null;};resolve(r.result);};
    r.onerror=()=>{opening=null;reject(r.error);};
    r.onblocked=()=>reject(Error('El almacén local está bloqueado por otra versión.'));
  });
  return opening;
}
function request(r){return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
function done(tx){return new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error||Error('Operación cancelada'));tx.onerror=()=>reject(tx.error);});}
async function read(store,key){const db=await openDB();return request(db.transaction(store).objectStore(store).get(key));}
async function put(store,value,key){const db=await openDB(),tx=db.transaction(store,'readwrite'),end=done(tx);tx.objectStore(store).put(value,key);await end;return value;}
export const getState=async()=>await read('meta','state')||newState();
let serial=Promise.resolve();
/** Never await browser/DOM operations inside this callback. */
export function inspectState(fn){
  const task=serial.then(async()=>fn(await getState()));
  serial=task.catch(()=>{});return task;
}
export const NO_CHANGE=Symbol('unchanged');
export function changeState(fn,attachments){
  const task=serial.then(async()=>{const s=await getState();const result=fn(s);if(result===NO_CHANGE)return {state:s,result:null};if(result?.then)throw Error('La transición de estado debe ser síncrona.');s.revision++;
    if(attachments){
      const db=await openDB(),tx=db.transaction(['meta','files','parts'],'readwrite'),end=done(tx);
      try{
        const live=await request(tx.objectStore('meta').get('state'));
        if((live?.revision??0)!==s.revision-1)throw Error('La cola cambió antes de recuperar el mensaje. Actualiza la vista.');
        for(const f of attachments.files)tx.objectStore('files').add(f);
        for(const p of attachments.parts)tx.objectStore('parts').add(p);
        tx.objectStore('meta').put(s,'state');await end;
      }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
    }else await put('meta',s,'state');
    return {state:s,result};});
  serial=task.catch(()=>{});return task;
}
export async function beginFile(meta,owner){
  if(!meta||typeof meta.name!=='string'||!meta.name||meta.name.length>1000||!Number.isSafeInteger(meta.size)||meta.size<0||meta.size>512*1024*1024)throw Error('Archivo inválido o mayor de 512 MiB.');
  const f={id:crypto.randomUUID(),name:meta.name,type:String(meta.type||''),size:meta.size,lastModified:Number(meta.lastModified)||0,owner,createdAt:Date.now(),bytes:0,next:0,ready:false};
  await put('files',f);return f;
}
export const getFile=id=>read('files',id);
export async function writePart(id,index,base64,owner){
  if(typeof base64!=='string'||base64.length>360000)throw Error('Bloque de archivo demasiado grande.');
  let raw;try{raw=atob(base64);}catch{throw Error('Bloque de archivo inválido.');}
  const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)).buffer;
  const digest=await checksum(bytes);
  const db=await openDB(),tx=db.transaction(['files','parts'],'readwrite'),end=done(tx);
  try{
    const store=tx.objectStore('files'),f=await request(store.get(id));
    if(!f||f.owner!==owner||f.ready||index!==f.next||f.bytes+bytes.byteLength>f.size)throw Error('Bloques de archivo fuera de orden o sin autorización.');
    (f.hashes??=[]).push(digest);
    tx.objectStore('parts').put({fileId:id,index,bytes});f.next++;f.bytes+=bytes.byteLength;store.put(f);await end;
  }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
}
export async function finishFile(id,owner){
  const meta=await getFile(id);
  const signature=await checksum(new TextEncoder().encode((meta?.hashes||[]).join('')));
  const db=await openDB(),tx=db.transaction('files','readwrite'),end=done(tx);
  try{const store=tx.objectStore('files'),f=await request(store.get(id));
    if(!f||f.owner!==owner||f.bytes!==f.size)throw Error('No se ha guardado el archivo completo.');
    if(meta.next!==f.next)throw Error('El archivo cambió.');
    f.signature=signature;f.ready=true;store.put(f);await end;return f;
  }catch(e){try{tx.abort();}catch{}await end.catch(()=>{});throw e;}
}
export async function readPart(id,index){
 const [file,part]=await Promise.all([getFile(id),read('parts',[id,index])]);
 if(file?.signature&&index<file.next&&(!part||await checksum(part.bytes)!==file.hashes?.[index]))throw Error('Archivo dañado. Vuelve a adjuntarlo.');
 return part?.bytes;
}
export async function deleteFile(id){
  const db=await openDB(),tx=db.transaction(['files','parts'],'readwrite'),end=done(tx);
  tx.objectStore('files').delete(id);
  const r=tx.objectStore('parts').index('fileId').openKeyCursor(IDBKeyRange.only(id));
  r.onsuccess=()=>{const c=r.result;if(c){tx.objectStore('parts').delete(c.primaryKey);c.continue();}};
  await end;
}
export async function cleanOrphans(){
  const s=await getState(),referenced=new Set([...s.jobs,...(s.removals||[]).map(r=>r.job)].flatMap(j=>j.files.map(f=>f.id)));
  const db=await openDB(),files=await request(db.transaction('files').objectStore('files').getAll());
  for(const f of files)if(!referenced.has(f.id)&&f.createdAt<Date.now()-7*86400000)await deleteFile(f.id);
}
