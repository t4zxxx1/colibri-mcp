import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect} from './mcp-client.mjs';

const tmp=mkdtempSync(join(tmpdir(),'colibri-529-'));
const hits=[];
const count=p=>hits.filter(x=>x===p).length;
const cards=[1,2,3,4].map(i=>'<article class="product"><h2><a title="Long '+i+'" href="/item/'+i+'">Thing '+i+'</a></h2><p class="price">00'+i+'</p><span class="code">'+(i===1?'None':'X')+'</span><span class="empty" title="">.</span><b hidden>secret</b><i>x</i><i>y</i></article>').join('');
const server=createServer((req,res)=>{
  req.resume();
  const path=req.url;
  hits.push(path);
  if(path==='/redirect'){res.writeHead(302,{Location:'/never'});res.end();return;}
  const next=({'/a':'/b','/b':'/c','/loop':'/loop','/action':'/delete','/else':'http://localhost:1234/x'})[path];
  const body=path==='/later'?'<div id="slot">Loading…</div><script>setTimeout(()=>document.getElementById("slot").innerHTML='+JSON.stringify(cards)+',1200)</script>':
    path==='/large'?'<article><p>'+('a'.repeat(19000))+'</p></article>':
    path==='/table'?'<table><tbody>'+[1,2,3].map(i=>'<tr><td>Key '+i+'</td><td>Value '+i+'</td></tr>').join('')+'</tbody></table>':
    path==='/blank'?'<p>Empty</p>':cards+(next?'<a rel="next" href="'+next+'">Next</a>':'')+
    (path==='/a'?'<script>document.querySelector(".code").innerText="changed";fetch("/script")</script><img src="/image">':'');
  res.writeHead(path==='/404'?404:200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
  res.end('<!doctype html><title>Results</title><body><main>'+body+'</main>');
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const u=p=>'http://127.0.0.1:'+server.address().port+p;
const start=on=>connect({CB_PROFILE_DIR:join(tmp,on),CB_ALLOWED_DOMAINS:'127.0.0.1',CB_HUMAN_WAIT:'0',CB_MODE:'launch',CB_READ_LANG:'en',CB_RECORDS:on,CB_LAB:'0'}); // 0.5.31: interface without the DOM laboratory
let checks=0,c;
const ok=(v,m,s='')=>{assert.ok(v,m+' '+JSON.stringify(s).slice(0,320));console.log('OK  ',m);checks++};
const read=a=>c.call('browse_read',a);
const json=async a=>{
  const r=await read(a);
  if(r.isError)throw Error(r.text.slice(0,240));
  return JSON.parse(r.text);
};
const schema=async()=> (await c.client.listTools()).tools.find(t=>t.name==='browse_read').inputSchema.properties;
const spec={selector:'article.product',fields:{id:'h2',url:'a@href',price:'.price',code:'.code',empty:'.empty@title',extra:'.missing',hidden:'b',amb:'i',cls:'@class'}};
try{
  c=await start('1');
  ok((await schema()).fields,'Optional fields map exposed');
  const url=u('/cards');
  const normal=(await read({url})).text;
  const hint=normal.match(/JSON rows (\{.*\})/);
  ok(hint,'Ordinary read suggests relative selectors',normal);
  const proposed=await json({url,...JSON.parse(hint[1])});
  ok(proposed.found===4&&proposed.rows[0].href==='/item/1'&&proposed.rows[0].price==='001','Hint is executable',proposed);
  const opened=await c.call('browse_open',{url});
  const n=count('/cards');
  const r=await json({...spec,url,max:2});
  ok(!opened.isError&&count('/cards')===n,'Stable active URL has no second GET');
  ok(r.found===4&&r.returned===2&&r.offset===0&&r.nextOffset===2,'Exact window and continuation',r);
  const row=r.rows[0];
  ok(row.code==='None'&&row.empty===''&&row.extra===null&&row.hidden===null&&row.price==='001','Literal values and missing fields',r);
  ok(row.url==='/item/1'&&row.cls==='product'&&r.missing.extra===2&&r.missing.hidden===2&&r.multipleFirstUsed.amb===2,'Raw attributes, missing counts and ambiguity',r);
  const tail=await json({...spec,offset:r.nextOffset});
  ok(tail.rows[0].id==='Thing 3'&&tail.returned===2&&!tail.nextOffset,'Read the remaining rows from active tab');
  const none=await json({...spec,selector:'.absent'});
  ok(none.found===0&&none.returned===0&&!none.rows.length,'Empty match is explicit');
  for(const [key,a] of Object.entries({
    invalidCSS:{selector:'.absent',fields:{x:'['}},sort:{sort:'price'},legacyMode:{mode:'table'}, // 0.5.30: filter and mode:"fields" accepted
    attr:{fields:{x:'input@value'}},reserved:{fields:{constructor:'a'}},empty:{fields:{}},
    mixed:{urls:[u('/unused')],url},duplicate:{urls:[u('/unused'),u('/unused')]},
    foreign:{urls:[u('/unused'),'https://example.test/']},credentials:{urls:[u('/unused').replace('://','://user@')]},
    limit:{urls:Array(11).fill(u('/unused'))}, // 0.5.30: up to 10 urlsunbounded:{url:u('/unused'),next:'a'}
  }))ok((await read({...spec,...a})).isError,'Rejected '+key);
  ok(!count('/unused'),'Invalid batches rejected before navigation');
  const later=await json({...spec,url:u('/later')});
  ok(later.found===4&&count('/later')===1,'Wait for visible loading status without reloading',later);
  const local=await c.call('browse_do',{steps:[],script:'return JSON.parse(await colibri.read({selector:"article",fields:{key:"h2",link:"a@href"}})).rows[0]'});
  ok(!local.isError&&local.text.includes('/item/1'),'Same JSON access from local code',local);
  const huge=await json({url:u('/large'),selector:'article',fields:{data:'p'}});
  ok(huge.found===1&&huge.returned===0&&huge.stopped?.includes('too large'),'No partial string returned');
  const table=(await read({url:u('/table')})).text;
  ok(!table.includes('JSON rows'),'0.5.30: tables get no JSON rows hint (mode:"table" is the direct path)',table);
  const list=await json({...spec,urls:[u('/a'),u('/b')]});
  ok(list.staticHTML&&list.requested===2&&list.found===8&&list.returned===8&&!list.stopped,'Explicit URL list',list);
  ok(!count('/image')&&!count('/script')&&list.pages[0].rows[0].code==='None','No subresources or scripts');
  const paged=await json({...spec,url:u('/a'),next:'a[rel=next]',pages:2});
  ok(paged.stopped==='page limit'&&paged.resume===u('/c')&&paged.found===8&&!count('/c'),'Page limit and resume',paged);
  const done=await json({...spec,url:u('/a'),next:'a[rel=next]',pages:5});
  ok(done.pages.length===3&&done.returned===12&&!done.stopped,'Ends at last page',done);
  for(const p of ['/loop','/action','/else']){
    const stop=await json({...spec,url:u(p),next:'a[rel=next]',pages:4});
    ok(stop.stopped&&stop.pages.length===1&&count(p)===1,'Stop on '+p,stop);
  }
  for(const p of ['/redirect','/404']){
    const stop=await read({...spec,urls:[u(p),u('/skip')]});
    ok(stop.isError&&/No page read/.test(stop.text),'0.5.30: nothing read is an error on '+p,stop.text);
  }
  const blank=await json({...spec,urls:[u('/blank'),u('/skip')]});
  ok(blank.stopped&&blank.returned===0,'Stop on /blank',blank);
  const short=await json({...spec,urls:[u('/a'),u('/skip')],max:1});
  ok(short.pages[0].nextOffset===1&&short.stopped==='row limit'&&short.resume===u('/a'),'Partial batch preserves continuation',short);
  ok(!count('/skip')&&!count('/delete')&&!count('/never'),'No navigation after failure or redirect');
  await c.close();
  c=await start('0');
  ok(!(await schema()).fields&&!(await read({url})).text.includes('JSON rows'),'Control profile excludes map and hint');
  ok((await read({...spec,url})).isError,'Control profile disables structured reads');
  console.log(checks+' checks passed');
}finally{
  await c?.close();
  server.close();
  rmSync(tmp,{recursive:true,force:true});
}
