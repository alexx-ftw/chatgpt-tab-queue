export function splitPrompt(text,size){
 if(!Number.isInteger(size)||size<100||size>2000000)throw Error('Elige entre 100 y 2 000 000 de caracteres.');
 const result=[];let current='',block='',fence='';
 const pack=value=>{
  if(value.length>size)throw Error('Hay una línea o bloque de código mayor que el límite. Aumenta el tamaño para conservarlo.');
  if(current.length+value.length>size){result.push(current);current='';}
  current+=value;
 };
 const flush=()=>{
  if(block.length<=size)pack(block);
  else for(const line of block.split(/(?<=\n)/))pack(line);
  block='';
 };
 for(const line of text.split(/(?<=\n)/)){
  const mark=line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
  if(fence){
   block+=line;
   if(mark?.[0]===fence[0]&&mark.length>=fence.length&&line.trim()===mark){pack(block);block='';fence='';}
  }else if(mark){flush();block=line;fence=mark;}
  else{block+=line;if(!line.trim())flush();}
 }
 if(fence)pack(block);else flush();
 if(current)result.push(current);
 return result.filter(t=>t.trim());
}
export function csv(text){
 const rows=[];let row=[],field='',quoted=false;
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quoted){
   if(c==='"'&&text[i+1]==='"'){field+='"';i++;}
   else if(c==='"')quoted=false;
   else field+=c;
  }else if(c==='"'&&!field)quoted=true;
  else if(c===','){row.push(field);field='';}
  else if(c==='\n'){row.push(field);rows.push(row);row=[];field='';}
  else field+=c;
 }
 if(quoted)throw Error('Falta cerrar una comilla en el CSV.');
 rows.push([...row,field]);
 let column=rows[0].findIndex(x=>/^(text|prompt|mensaje|texto)$/i.test(x.trim()));
 if(column>=0)rows.shift();else column=0;
 return rows.map(r=>r[column]||'');
}
export function parseRows(raw,mode,size){
 const text=raw.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
 let rows;
 if(mode==='json'){
  const data=JSON.parse(text);
  if(!Array.isArray(data))throw Error('El JSON debe ser una lista.');
  rows=data.map(x=>typeof x==='string'?x:x?.text??x?.prompt);
 }else if(mode==='csv')rows=csv(text);
 else if(mode==='lines')rows=text.split('\n');
 else if(mode==='split')rows=splitPrompt(text,size);
 else if(mode==='blocks')rows=text.split(/^---[ \t]*$/m);
 else rows=[text];
 if(rows.some(x=>typeof x!=='string'))throw Error('Cada entrada debe tener texto.');
 return rows.filter(x=>x.trim());
}
