// Run from the repository root with Playwright and its Chromium build.
const {chromium}=await import(process.env.CQ_PLAYWRIGHT||'playwright');
import assert from 'node:assert/strict';
const path=process.cwd();
const context=await chromium.launchPersistentContext('',{headless:true,executablePath:process.env.CQ_CHROMIUM||chromium.executablePath(),args:['--disable-extensions-except='+path,'--load-extension='+path,'--disable-background-networking']});
try {
 await context.route(/^https?:/,r=>r.abort());
 const worker=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:8000});
 const page=await context.newPage();page.setDefaultTimeout(5000);
 page.on('pageerror',e=>console.log(e.message));
 await page.goto(new URL('/ui/manager.html',worker.url()).href);
 await page.evaluate(async()=>{
  const db=await import('/core/db.mjs'),{addJob}=await import('/core/model.mjs');
  const canvas=document.createElement('canvas');canvas.width=20;canvas.height=10;
  const file=await CQClient.storeFile(new File([await new Promise(r=>canvas.toBlob(r))],'preview.png',{type:'image/png'}));
  await db.changeState(s=>{
   s.paused=true;const id='11111111-1111-4111-8111-111111111111';
   for(const text of ['First','Second'])addJob(s,{target:{id,url:'https://chatgpt.com/c/'+id},text,files:text==='First'?[file]:[],sourceTabId:4});
  });
 });
 await page.reload();
 const first=page.locator('.cq-job').filter({hasText:'First'});
 await first.locator('.cq-file').click();
 await page.waitForFunction(()=>document.querySelector('.cq-preview')?.naturalWidth>0,null,{timeout:4000});
 await first.locator('.cq-number').click();await first.getByText('Bajar').click();
 await page.waitForFunction(()=>document.querySelector('.cq-text')?.textContent==='Second');
 await first.getByRole('button',{name:'Retirar pendiente'}).click();
 await page.getByText('Deshacer',{exact:true}).click();
 await first.locator('.cq-file').click();
 await page.waitForFunction(()=>document.querySelector('.cq-preview')?.naturalWidth>0);
 assert.equal(await page.locator('.cq-job').count(),2);
 assert.equal(await page.evaluate(async()=>(await CQClient.rpc('GET_STATE')).paused),true);
 console.log('PASS real extension: IndexedDB, preview, move, remove, undo with file, paused');
}finally{await context.close()}
