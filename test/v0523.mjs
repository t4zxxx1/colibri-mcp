import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-523-'));
const hits=new Map();
const server=createServer((req,res)=>{
  hits.set(req.url,(hits.get(req.url)||0)+1);
  res.setHeader('Cache-Control','no-store');
  if (req.url==='/photo.png') {res.writeHead(200,{'Content-Type':'image/png'});return res.end('');}
  if (req.url==='/code.js') {res.writeHead(200,{'Content-Type':'application/javascript'});return res.end('document.querySelector("h1").textContent="Script ran"');}
  res.setHeader('Content-Type','text/html;charset=utf-8');
  const pages={
    '/work':'<section><p role=status>Running</p><p><span>Alpha</span><progress max=8 value=4></progress></p>'+
      '<p><span>Beta</span><progress max=8 value=4></progress></p><progress hidden></progress></section>'+
      '<script>setTimeout(()=>document.querySelectorAll("progress").forEach(e=>e.value=8),1400);'+
      'setTimeout(()=>document.querySelector("[role=status]").innerText="Finished",2100)</script>',
    '/unknown':'<progress></progress><div role=progressbar aria-label="Upload" aria-valuemin="10" aria-valuemax="30" aria-valuenow="20" style="height:5px"></div>',
    '/wait':'<div>Components</div><input value=HiddenAction type=button disabled><button disabled id=go>Next</button>'+
      '<script>setTimeout(()=>document.querySelector("#go").disabled=false,1400)</script>',
    '/tables':'<table><tr><th>Label</th><th>Amount</th></tr><tr><td>cat</td><td>2</td></tr><tr><td>cattle</td><td>9</td></tr></table>'+
      '<table><tr><th>Item</th><th>Units</th></tr><tr><td>dog</td><td>4</td></tr><tr><td>Cat</td><td>5</td></tr></table>'+
      '<div class=tab-pane hidden><table><tr><td>dog</td><td>Hidden</td></tr></table></div>',
    '/form':'<div class=chip style="width:10px;height:20px;background:#156baa"></div><div hidden class=chip></div>'+
      '<label>Legacy<input disabled placeholder="Unavailable here"></label><input readonly value="Green">'+
      '<input type=password disabled placeholder="Secret hint" value="DoNotRead">'+
      '<select><option>First</option><option>Second</option></select>',
    '/media':'<h1>Loading</h1><img src="/photo.png"><script src="/code.js"></script>'
  };
  res.end('<!doctype html><title>Regression</title><body><main>'+(pages[req.url]||'Other')+'</main></body>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let c,n=0;
function ok(v,s,t=''){assert.ok(v,s+' '+String(t).slice(0,350));console.log('OK  ',s);n++}
const call=async(name,args)=>{
 const r=await c.call('browse_'+name,args);
 assert.ok(!r.isError,r.text);
 return r.text;
};
const read=args=>call('read',args);
const step=steps=>call('do',{steps,view:'none'});
const open=path=>call('open',{url:base+path});
const start=light=>connect({CB_PROFILE_DIR:join(root,String(light)),CB_MODE:'launch',CB_HUMAN_WAIT:'0',CB_LIGHT_READ:String(light)});
try{
 c=await start(false);
 const head=await open('/work');
 ok(head.includes('Alpha')&&head.includes('Beta')&&head.includes('mode:"progress"'),'Label and wait hint',head);
 const url=base+'/work';
 const state=await read({mode:'progress',url,timeout:0});
 ok(state.includes('progress 2')&&state.includes('Beta'),'Two equal values, hidden bar excluded',state);
 // 0.5.34 (Codex, 21/12): fresh:true by URL reloads the no-store document from its address; the tab keeps its progress
 const fresh=await read({mode:'text',url,fresh:true});
 ok(!fresh.includes('[current tab]')&&hits.get('/work')===2,'URL refresh reloads the no-store document',fresh);
 const final=await read({mode:'progress',timeout:4000});
 ok(final.includes('Finished')&&final.match(/100%/g)?.length===2,'Final message after the numeric maximum',final);
 ok((await c.call('browse_read',{mode:'progress',url:url+'?new'})).isError,'Different URL cannot silently inspect active progress');
 ok((await open('/unknown')).includes('Upload: 50%'),'Snapshot respects ARIA minimum');
 const pending=await read({mode:'progress',timeout:180});
 ok(pending.includes('timeout')&&pending.includes('indeterminate')&&pending.includes('Upload 50%'),'Timeout and ARIA range',pending);
 ok((await step([{read:'progress',timeout:0}])).includes('snapshot'),'Batched progress read');
 await open('/wait');
 const loose=await step([{waitFor:'One',timeout:400}]);
 ok(loose.includes('Components'),'Legacy partial match');
 const exact=await c.call('browse_do',{steps:[{waitFor:'One',exact:true,timeout:350}],view:'none'});
 ok(!exact.text.includes('ok 1/1'),'Exact text rejects substring',exact.text);
 const disabled=await c.call('browse_do',{steps:[{waitFor:'HiddenAction',role:'button',timeout:350}],view:'none'});
 ok(!disabled.text.includes('ok 1/1'),'Role wait ignores disabled control',disabled.text);
 const ready=await step([{waitFor:'Next',role:'button',timeout:2500}]);
 ok(ready.includes('ready button'),'Wait for enabled exact accessible name',ready);
 const tables={mode:'table',selector:'@*',filter:'dog|cat|unknown'};
 await open('/tables');
 for(const args of [tables,{...tables,url:base+'/tables'}]){
  const t=await read(args);
  ok(t.includes('Missing: unknown')&&t.includes('Exact matches: 3')&&!/cattle|Hidden/.test(t),'Whole cell, visible tables only',t);
  ok(t.indexOf('dog\t4')<t.indexOf('cat\t2')&&t.includes('Cat\t5')&&t.includes('@2 Item')&&t.includes('@1 Label'),'Requested key order, duplicate sources and headers',t);
  const page=await read({...args,max:1,offset:1});
  ok(page.includes('cat\t2')&&page.includes('offset:2')&&!page.includes('dog\t4'),'Page through matches',page);
  const col=await read({...args,filter:'5',column:2});
  ok(col.includes('Cat\t5')&&!col.includes('cat\t2'),'Independent column and key cache',col);
 }
 // 0.5.24 recovers an omitted filter by listing tables, preserving @* with explicit filters.
 ok((await read({mode:'table',selector:'@*'})).includes('Table index'),'Missing filter offers inventory');
 const h=await open('/form');
 ok(h.includes('Unavailable here')&&h.includes('Green')&&h.includes('First|Second'),'Disabled placeholder, readonly and options',h);
 ok(!h.includes('DoNotRead')&&!(await read({mode:'fields'})).includes('DoNotRead'),'Password never rendered');
 const style=await read({mode:'style',selector:'.chip'});
 ok(style.includes('rgb(21, 107, 170)')&&!style.includes('2. div'),'Visible computed styles',style);
 ok((await step([{read:'style',selector:'.chip'}])).includes('background='),'Batched style');
 ok((await c.call('browse_read',{mode:'style'})).isError,'No unscoped style dump');
 await read({url:base+'/media'});
 ok(hits.get('/photo.png')===1,'Default loads images');
 await c.close();
 c=await start(true);
 const light=await read({url:base+'/media'});
 ok(hits.get('/photo.png')===1&&light.includes('Script ran'),'Optional light mode preserves scripts and skips image',light);
 await read({url:base+'/media',fresh:true});
 ok(hits.get('/photo.png')===2,'Fresh loads full assets');
 await open('/media');
 ok(hits.get('/photo.png')===3,'Foreground stays full');
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
