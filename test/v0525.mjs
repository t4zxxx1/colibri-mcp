import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { connect } from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-525-'));
const hits=new Map();
const table=name=>'<table><tr><th>Label</th><th>N</th></tr><tr><td>'+name+'</td><td>12</td></tr></table>';
const server=createServer((req,res)=>{
 const path=req.url.split('?')[0];
 hits.set(path,(hits.get(path)||0)+1);
 if (path==='/go') { res.writeHead(302,{Location:'/dest'}); return res.end(); }
 if (path==='/blocked') res.statusCode=429;
 res.setHeader('Cache-Control',path==='/private'?'private,no-store':'public');
 res.setHeader('Content-Type','text/html;charset=utf-8');
 const data={
  '/actions':`<button onclick="setTimeout(()=>document.querySelector('#end').disabled=false,600)">Start</button>
    <button id=end disabled onclick="document.querySelector('output').textContent='Finished'">Continue</button>
    <button onclick="document.querySelector('output').textContent='Wrong'">Other</button>
    <output>Wait</output>`,
  '/later':`<button onclick="setTimeout(()=>{let b=document.createElement('div');b.style='width:32px;height:40px;background:#156baa';document.body.append(b)},1150)">Paint</button>
    <p>Extra rendered text to keep the delayed result outside the short sparse-page observation path.</p>`,
  '/anchors':`<h1>Manual</h1><a name="first_value"></a><div>Default: 33</div><p>First definition</p>
    <a name="second_value"></a><div>Default: 99</div>
    <h2>Appendix</h2><a href="/detail">1.2. First</a> <a href="/more">Second</a>
    <a href="/other">FirstAid</a> <a href="/never?token=hidden">First</a>
    <a hidden href="/hidden">First</a><a href="https://other.invalid/example">First</a>`,
  '/manual':`<section id="api"><h2>Functions</h2><dl>`+
    ['alpha','bravo','charlie'].map(k=>'<dt class=sig>'+k+'()</dt><dd>'+'long '.repeat(350)+'</dd>').join('')+'</dl></section>',
  '/tables':'<h2>Old</h2>'+table('old')+'<h2 id="now">Now</h2>'+table('current')+
    '<h2>Ambiguous</h2>'+table('one')+table('two')+'<h2>Empty</h2>',
  '/page':'<article>Other</article><nav class=pagination><a rel=next href="/next">Next</a></nav>',
  '/end':'<article>Other</article><a rel=next href="/end">Next</a>',
  '/blocks':Array.from({length:6},(_,i)=>'<div class="record"><h2>Row '+i+'</h2><p>Units</p></div>').join(''),
  '/static':'<p>Static value</p><img src="/never"><script>document.querySelector("p").textContent="Dynamic";fetch("/never")</script>',
  '/list':'<a href="/static">Static</a> <a href="/go">Redirect</a> <a href="/detail">One</a> <a href="/more">Two</a> <a href="/blocked">Limit</a> <a href="/never">Stop</a>',
  '/history':`<button onclick="history.pushState({},'', '/variant');document.querySelector('p').textContent='New variant'">Change</button><p>Old</p>`,
  '/search':'<article><h2><a href="https://else.invalid/">Other</a></h2></article>'+
    '<article><h2><a href="https://docs.example.org/item">Manual</a></h2><p>Source passage</p></article>'
 };
 res.end('<!doctype html><title>Regression</title><body><main>'+(data[path]||'<p>'+path+' no. '+hits.get(path)+'</p>')+'</main></body>');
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
try{
 c=await connect({CB_READ_LANG:'en',CB_PROFILE_DIR:root,CB_MODE:'launch',CB_HUMAN_WAIT:'0',CB_HEADLESS:'true',
   CB_READ_BATCH:'1',CB_SEARCH_URL:base+'/search?q={q}'});
 await open('/actions');
 ok((await step([{click:'Start'},{wait:'idle'}])).includes('ok 2/2'),'Click with trailing idle completes');
 await sleep(750);
 let t=await step([{wait:'change',timeout:450}]);
 ok(t.includes('ok 1/1') && t.includes('Continue'),'Between-call change',t);
 t=await step([{wait:'change',timeout:180},{click:'Other'}]);
 ok(t.includes('ok 0/2') && t.includes('Visible') && !(await read({})).includes('Wrong'),'One-use baseline and stop',t);
 t=await step([{click:'Continue'},{waitFor:'Missing',role:'button',timeout:300}]);
 ok(t.includes('ok 1/2') && t.includes('Finished'),'Explicit role times out and shows observed status',t);
 await open('/actions');
 await step([{click:'Start'}]);
 await open('/actions');
 t=await step([{wait:'change',timeout:150}]);
 ok(t.includes('ok 0/1'),'Reload cancels pending action',t);
 await open('/later');
 await step([{click:'Paint'}]);
 await sleep(1300);
 t=await call('view',{});
 ok(t.includes('rgb(21, 107, 170)') && !(await call('view',{})).includes('New background'),'Late colour reported once',t);
 await open('/history');
 await step([{click:'Change'}]);
 // 0.5.34 (Codex, 21/12): the tab's document was not loaded from /variant, so a read by that URL loads its address;
 // the read without url keeps the state built in the tab
 t=await read({url:base+'/variant'});
 ok(!t.includes('New variant') && hits.get('/variant')===1,'URL read after pushState loads the address',t);
 t=await read({});
 ok(t.includes('New variant'),'Filter survives pushState',t);
 await open('/anchors');
 for (const scope of [{},{url:base+'/anchors'}]){
   t=await read({...scope,section:'first_value'});
   ok(t.includes('First definition')&&!t.includes('99'),'Named definition ends at peer',t);
   t=await read({...scope,section:'#second_value'});
   ok(t.includes('99')&&!t.includes('Appendix'),'Last definition ends at heading',t);
   t=await read({...scope,mode:'find',links:true,query:'First\nSecond'});
   ok(t.includes('/detail')&&t.includes('/more')&&!/token|hidden|other.invalid/.test(t),'Bounded local links',t);
   t=await read({...scope,mode:'find',links:true,query:'First'});
   ok(t.includes('/detail')&&!t.includes('FirstAid'),'Numbered exact link preferred',t);
 }
 t=await step([{find:'Second',links:true}]);
 ok(t.includes('/more'),'Batched link',t);
 t=(await c.call('browse_read',{section:'Second'})).text;
 ok(t.includes('Section not found')&&t.includes('/more')&&!hits.get('/more'),'Missing heading suggests link without opening it',t);
 t=await read({url:base+'/manual',section:'Functions'});
 ok(t.includes('3 entries')&&t.includes('#api dt.sig'),'Signature selector for long manuals',t);
 const tableArgs={url:base+'/tables',mode:'table',summary:true};
 t=await read({...tableArgs,section:'Now'});
 ok(t.includes('current')&&!t.includes('old')&&t.includes('@2'),'Table within heading',t);
 for (const section of ['Ambiguous','Empty','Absent']) {
   const r=await c.call('browse_read',{...tableArgs,section});
   ok(r.isError && r.text.includes('selector'),'No guessing for '+section,r.text);
 }
 const selector='article:has(b) span';
 t=await read({url:base+'/page',selector});
 ok(t.includes('0 matches')&&t.includes('/next')&&!hits.get('/next'),'Empty intermediate page',t);
 t=await read({url:base+'/end',selector});
 ok(t.includes('0 matches')&&t.includes('No next'),'Ignore self link',t);
 t=await read({url:base+'/go'});
 ok(t.includes('Final: '+base+'/dest'),'Final source after redirect',t);
 const privateRead=()=>read({url:base+'/private'});
 const one=await privateRead(),two=await privateRead();
 ok(one!==two && hits.get('/private')===2,'Private responses stay out of shared cache',two);
 t=await call('search',{query:'manual',site:'example.org',max:1});
 ok(t.includes('docs.example.org/item')&&t.includes('Source passage')&&!t.includes('else.invalid'),'Apply site before result limit',t);
 const hint=await c.call('browse_read',{url:base+'/blocks',mode:'table'});
 // dalla 0.5.32 i blocchi ripetuti si leggono come righe (prima: errore con il selettore osservato)
 ok(hint.text.includes('div.record')&&(hint.isError?hint.text.includes('6 blocks'):/6 repeated blocks/.test(hint.text)&&hint.text.includes('Row 5')),'Missing table offers an observed repeated selector',hint.text);
 await open('/list');
 const batch=urls=>c.call('browse_read',{urls,selector:'p'});
 for(const links of [['/detail','/detail'],['/unknown'],['https://other.invalid/'],['/detail?token=123']])
   ok((await batch(links)).isError,'Reject invalid group '+links[0]);
 ok(!hits.get('/detail'),'Validate whole batch before reading');
 t=(await batch(['/static'])).text;
 ok(t.includes('Static value')&&!hits.get('/never'),'Static group loads neither image nor script',t);
 const previous=hits.get('/dest');
 t=(await batch(['/go','/never'])).text;
 ok(t.includes('Stopped:')&&previous===hits.get('/dest')&&!hits.get('/never'),'Group stops before following redirect',t);
 t=(await batch(['/more','/detail','/blocked','/never'])).text;
 ok(t.includes('/more no.')&&t.includes('/detail no.')&&t.indexOf('/more')<t.indexOf('/detail') &&
   t.includes('429')&&!hits.get('/never')&&hits.get('/blocked')===1,'Ordered batch stops on rate limit',t);
 ok((await read({})).includes('One'),'Foreground unchanged after batch');
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
