globalThis.CQMarkdown=(root,text)=>{
 root.replaceChildren();
 let pre=null;
 for(const line of text.slice(0,50000).split('\n').slice(0,800)){
  if(/^\s*(`{3,}|~{3,})/.test(line)){
   if(pre)pre=null;else{pre=document.createElement('pre');root.append(pre);}
   continue;
  }
  if(pre){pre.append(line+'\n');continue;}
  const heading=line.match(/^(#{1,4}) /);
  const el=document.createElement(heading?'h'+(heading[1].length+1):/^> /.test(line)?'blockquote':'div');
  for(const piece of line.replace(/^#{1,4} |^> /,'').replace(/^[-*] /,'• ').split(/(\*\*[^*]+\*\*|`[^`]+`)/)){
   if(piece.startsWith('**')&&piece.endsWith('**')||piece.startsWith('`')&&piece.endsWith('`')){
    const code=piece.startsWith('`'),tag=document.createElement(code?'code':'strong');
    tag.textContent=piece.slice(code?1:2,code?-1:-2);el.append(tag);
   }else el.append(piece);
  }
  if(!line)el.append(document.createElement('br'));root.append(el);
 }
};
