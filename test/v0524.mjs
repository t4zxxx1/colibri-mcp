import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';
import { Session, loadConfig } from '../extension/server/lib/session.js';

const root=mkdtempSync(join(tmpdir(),'colibri-524-'));
const hits=new Map();
const table=(k,n)=>'<table><tr><th>Label</th><th>Units</th></tr>'+
 Array.from({length:n},(_,i)=>'<tr><td>'+k+i+'</td><td>'+i+'</td></tr>').join('')+'</table>';
const server=createServer((req,res)=>{
 hits.set(req.url,(hits.get(req.url)||0)+1);
 res.setHeader('Cache-Control','public');
 res.setHeader('Content-Type','text/html;charset=utf-8');
 res.end('<!doctype html><title>Regression</title><body><main>'+(
  req.url==='/delayed'?`<input type=button value=Draw onclick="setTimeout(()=>{const tile=document.createElement('div');tile.id='tile';tile.style='width:90px;height:60px;background:#156baa';document.body.append(tile)},1000)">`:
  req.url==='/large'?table('row',501):
  req.url==='/tables'?table('cat',3)+table('dog',4):
  `<button onclick="document.querySelector('#next').disabled=false">Start</button>
  <button id=next disabled onclick="setTimeout(()=>document.querySelector('output').textContent='Finished',550)">Next</button>
  <button onclick="document.querySelector('output').textContent='Wrong'">Other</button>
  <label>Sort<select><option>Initial</option><option>Descending</option></select></label><output>Wait</output><progress max=8 value=8></progress><label>City<input></label>
  <button onclick="paint()">Paint</button>
  <script>function paint(){
   for (const id of ['box0','hiddenBox','transparentBox']){
    const b=document.createElement('div');b.id=id;
    b.style='width:32px;height:40px;background:#156baa';
    if(id==='hiddenBox')b.hidden=true;
    if(id==='transparentBox')b.style.opacity=0;
    document.body.append(b);
   }
  }</script>`+(req.url==='/login'?'<input type=password value="privateValue">':'')
 )+'</main></body>');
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
 const s=new Session(loadConfig({CB_MODE:'launch'}));
 s.cacheSet(base,'a',{rows:[{header:'Header',line:'123'}],missing:['missing']},{}); // 0.5.34: a copy is kept only with a stamp
 ok(s.cache.get(base).get('a').chars===18,'Cache accounts for structured rows and missing keys');
 s.cacheSet(base,'b',{ends:['1','2']},{}); // 0.5.34: a copy is kept only with a stamp
 ok(s.cache.get(base).get('b').chars===4,'Cache accounts for summary rows');
 s.cacheSet(base,'large',{text:'x'.repeat(8*1024*1024)},{}); // 0.5.34: a copy is kept only with a stamp
 ok(!s.cacheHas(base,'a')&&!s.cacheHas(base,'b'),'Eviction after structured results'); // 0.5.34: cacheGet is async
 c=await connect({CB_READ_LANG:'en',CB_PROFILE_DIR:root,CB_MODE:'launch',CB_HUMAN_WAIT:'0',CB_HEADLESS:'true'});
 await open('/actions');
 // Force two complete JSON-RPC messages into one stdin write, as in a batched agent turn.
 const stream=c.client.transport._process.stdin;
 stream.cork();
 const pair=Promise.all([step([{select:'Sort',option:'Descending'},{wait:'idle'}]),read({url:base+'/actions',mode:'text',max:300})]);
 setImmediate(()=>stream.uncork());
 const [action,live]=await pair;
 ok(action.includes('ok 2/2')&&live.includes('[current tab]')&&hits.get('/actions')===1,
    'Same-chunk read stays behind its action',action+' '+live);
 await open('/actions');
 let t=await step([{click:'Start'},{wait:'change',timeout:1100}]);
 ok(t.includes('ok 2/2')&&t.includes('Next')&&!t.includes('Finished'),'Immediate change detected without automatic click',t);
 t=await step([{click:'Next'},{wait:'change',timeout:2400}]);
 ok(t.includes('ok 2/2')&&t.includes('Finished'),'Delayed status detected',t);
 t=await step([{wait:'change',timeout:160},{click:'Other'}]);
 ok(t.includes('ok 0/2')&&t.includes('No new enabled')&&!(await read({})).includes('Wrong'),'Timeout stops plan',t);
 t=await call('do',{steps:[{wait:'change',timeout:150}],script:'return "SHOULD_NOT_RUN"',view:'none'});
 ok(t.includes('ok 0/1')&&!t.includes('SHOULD_NOT_RUN'),'An interrupted English plan cannot execute a trailing script',t);
 t=await step([{click:'Paint'}]);
 ok(t.includes('#box0 rgb(21, 107, 170)')&&!/hiddenBox|transparentBox/.test(t),'Report only visible new color blocks',t);
 t=await read({mode:'style',selector:'#box'});
 ok(t.includes('Try selector: #box0'),'Suggest existing CSS id after miss',t);
 t=await read({mode:'progress',timeout:60000});
 ok(t.includes('timeout capped at 15000 ms'),'Excessive progress timeout is safely capped',t);
 ok((await c.call('browse_read',{mode:'progress',timeout:-1})).isError,'Negative timeout rejected');
 ok((await read({mode:'fields'})).includes('Fields'),'English fields');
 await open('/delayed');
 t=await step([{click:'Draw'}]);
 ok(t.includes('#tile rgb(21, 107, 170)'),'Late block on a sparse page needs no explicit sleep',t);
 await open('/login');
 t=await step([{click:'Paint'}]);
 ok(!/New background|privateValue/.test(t),'No color hint on login form',t);
 await open('/tables');
 const args={mode:'table',selector:'@2',summary:true};
 const verify=t=>t.includes('data rows=4')&&t.includes('First\tdog0')&&t.includes('Last\tdog3')&&!t.includes('dog1');
 t=await read(args);
 ok(verify(t),'Active table summary omits header from count',t);
 t=await read({...args,selector:'table:nth-of-type(2)'});
 ok(t.includes('Table data rows=4')&&!t.includes('@1'),'Scoped summary avoids a misleading global index',t);
 t=await step([{read:'table',selector:'@2',summary:true}]);
 ok(verify(t),'Batched summary',t);
 ok((await c.call('browse_read',{...args,selector:'@*'})).isError,'Reject multi-table summary');
 ok((await c.call('browse_read',{...args,filter:'dog'})).isError,'Reject ambiguous filtered summary');
 const url=base+'/tables', prev=hits.get('/tables');
 t=await read({url,mode:'table',selector:'@*',filter:'dog1|cat2'});
 ok(t.includes('Exact matches: 2'),'Across-table filter',t);
 t=await read({...args,url});
 ok(verify(t)&&t.includes('(cached)'),'Summary from companion cache',t);
 t=await read({mode:'table',selector:'@*',url});
 ok(t.includes('Table index')&&hits.get('/tables')===prev+1,'Recover missing keys without reload',t);
 const big={url:base+'/large',mode:'table',summary:true};
 t=await read(big);
 ok(t.includes('data rows=501')&&t.includes('row500')&&!t.includes('row100'),'Large summary',t);
 t=await read({...big,summary:false,offset:100,max:2});
 ok(t.includes('row100')&&t.includes('row101')&&!t.includes('row500'),'Summary cannot poison ordinary pages',t);
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
