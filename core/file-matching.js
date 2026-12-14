(()=>{
'use strict';
/** Match captured File objects to native composer cards; ambiguous references are never discarded. */
function selectCapturedFiles(attachments,captured){
 const annotationCards=(attachments.items||[]).filter(card=>card.kind==='annotation'),notes=attachments.annotationEntries;
 if(attachments.annotationError||(!annotationCards.length&&Array.isArray(notes)&&notes.length)||(annotationCards.length&&(annotationCards.length!==1||!Array.isArray(notes)||!notes.length||notes.length!==annotationCards[0].annotationCount||notes.some(n=>typeof n?.text!=='string'||!n.text.trim()||(n.comment!==null&&(typeof n.comment!=='string'||!n.comment.trim()))))))throw Error(attachments.annotationError||'No se puede verificar el contenido completo de las anotaciones nativas. El borrador sigue intacto.');
 if(attachments.selectionError)throw Error(attachments.selectionError);
 if(attachments.unsupported)throw Error('Este adjunto o referencia nativa todavía no se puede conservar con seguridad en la cola. El borrador sigue intacto y puedes enviarlo normalmente con Enter.');
 if(!attachments.count)return [];
 const rest=[...captured],selected=[];
 const allCards=attachments.items||[];
 const cards=allCards.filter(card=>card.kind!=='selection'&&card.kind!=='annotation');
 if(allCards.some(card=>card.kind==='selection'&&(typeof card.text!=='string'||!card.text.trim())))throw Error('No se puede leer el texto de la selección. El borrador se conserva.');
 if(allCards.length!==attachments.count)throw Error('No se reconocen todos los adjuntos. El borrador se conserva; vuelve a adjuntar esos archivos con el adjuntador normal de ChatGPT.');
 for(const card of cards){
   const matches=rest.filter(f=>card.name ? card.name===f.name :
     (' '+String(card.label||'').replace(/\s+/g,' ')+' ').includes(' '+f.name.replace(/\s+/g,' ')+' '));
   // Prefer the longest full name when one filename is a suffix of another.
   if(matches.length>1){const best=Math.max(...matches.map(f=>f.name.length));for(let i=matches.length-1;i>=0;i--)if(matches[i].name.length<best)matches.splice(i,1);}
   if(matches.length===1){selected.push(matches[0]);rest.splice(rest.indexOf(matches[0]),1);continue;}
   if(matches.length>1)throw Error('Hay varios archivos con el mismo nombre. El borrador se conserva para no confundir sus contenidos.');
   if(card.image){
     const remainingCards=cards.slice(selected.length).filter(x=>x.image);
     const images=rest.filter(f=>f.type.startsWith('image/'));
     if(images.length===remainingCards.length){selected.push(images[0]);rest.splice(rest.indexOf(images[0]),1);continue;}
   }
   throw Error('No puedo identificar el archivo original de cada adjunto. Vuelve a adjuntarlos con el botón normal de ChatGPT; el borrador no se ha tocado.');
 }
 return selected;
}

globalThis.CQSelectCapturedFiles=selectCapturedFiles;
})();
