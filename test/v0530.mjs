// 0.5.30: fixes from the 0.5.29 pilot with Claude (rapporti/esperimento-0529/ANALISI_PILOTA_0529.md, section 12).
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect} from './mcp-client.mjs';

const tmp=mkdtempSync(join(tmpdir(),'colibri-530-'));
const hits=[];
const count=p=>hits.filter(x=>x===p).length;
const row=(k,r,v)=>'<li class="entry"><h2 class="key">'+k+'</h2><span class="region">'+r+'</span> <b class="serial">'+v+'</b></li>';
const list=(n,p)=>Array.from({length:6},(_,i)=>row('R'+p+i,i%2?'East':'West','V'+p+i)).join('');
const nav=(n,last)=>'<nav><span>Page '+n+'</span>'+(last?'':' <a href="/p'+(n+1)+'">Next page</a>')+'</nav>';
const pages={
  '/p1':nav(1)+'<ul>'+list(6,1)+'</ul>'+nav(1),
  '/p2':nav(2)+'<ul>'+list(6,2)+'</ul>'+nav(2),
  '/p3':nav(3,true)+'<ul>'+list(6,3)+'</ul>'+nav(3,true),
  '/d1':'<article><h2>Product RD1</h2><dl><dt>Previous serial</dt><dd>VOLD1</dd><dt>Current serial</dt><dd class="c">VNEW1</dd></dl></article>',
  '/d2':'<article><h2>Product RD2</h2><dl><dt>Previous serial</dt><dd>VOLD2</dd><dt>Current serial</dt><dd class="c">VNEW2</dd></dl></article>',
  '/spec':'<article><h2>Product RS1</h2><p><b>Status:</b> Discontinued</p><table><tr><th>Weight</th><td>12 kg</td></tr></table><div class="k">Current serial</div><div class="v">VSPEC</div></article>',
  '/tables':'<h2>Archived</h2><table><caption>Archived</caption><tr><th>Ref</th><th>Region</th></tr><tr><td>RA1</td><td>East</td></tr></table>'+
    '<h2>Overview</h2><p>x</p><table><caption>Active</caption><tr><th>Ref</th><th>Region</th></tr><tr><td>RB1</td><td>East</td></tr><tr><td>RB2</td><td>West</td></tr></table>',
  '/go':'<a href="/long">Open report</a>',
  '/long':'<p>'+'word '.repeat(300)+'END-MARKER</p>',
  '/rec':'<ul>'+Array.from({length:12},(_,i)=>row('RK'+i,i%3?'West':'East','VS'+i)).join('')+'</ul>',
};
const server=createServer((req,res)=>{
  req.resume();
  hits.push(req.url);
  const body=pages[req.url];
  res.writeHead(body?200:404,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'no-store'});
  res.end('<!doctype html><title>Ledger</title><body><main>'+(body||'')+'</main>');
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const u=p=>'http://127.0.0.1:'+server.address().port+p;
const start=(env={})=>connect({CB_PROFILE_DIR:join(tmp,String(Math.random())),CB_ALLOWED_DOMAINS:'127.0.0.1',CB_HUMAN_WAIT:'0',CB_MODE:'launch',CB_READ_LANG:'',CB_LAB:'0',...env}); // 0.5.31: these checks cover the interface without the DOM laboratory
let checks=0,c;
const ok=(v,m,s='')=>{assert.ok(v,m+' '+JSON.stringify(s).slice(0,400));console.log('OK  ',m);checks++};
const read=a=>c.call('browse_read',a);
const json=async a=>{
  const r=await read(a);
  if(r.isError)throw Error(r.text.slice(0,300));
  return JSON.parse(r.text);
};
const F={id:'.key',value:'.serial',region:'.region'};
try{
  c=await start();
  // English by default, Italian on request
  const blank=await c.call('browse_do',{steps:[{click:'Next page'}]});
  ok(blank.isError || /No page open in the active tab/.test(blank.text),'Click without an open page says so (English default)',blank.text);
  ok(/No page open/.test(blank.text),'Message names browse_open',blank.text);
  // mode:"fields" next to a map, filter by field
  const one=await json({url:u('/p1'),mode:'fields',selector:'li.entry',fields:F,filter:'region=East'});
  ok(one.found===3&&one.scanned===6&&one.rows.every(r=>r.region==='East'),'mode:"fields" accepted, filter keeps exact field matches',one);
  const words=await json({url:u('/p1'),selector:'li.entry',fields:F,filter:'East -R11'});
  ok(words.found===2&&!words.rows.some(r=>r.id==='R11'),'Word filter with exclusion',words);
  const badField=await read({url:u('/p1'),selector:'li.entry',fields:F,filter:'zone=East'});
  ok(badField.isError&&/not in fields/.test(badField.text),'Filter on an unknown field is an error',badField.text);
  const extra=await read({url:u('/p1'),selector:'li.entry',fields:F,sort:'price'});
  ok(extra.isError&&/remove sort/.test(extra.text),'Unsupported options are named',extra.text);
  // pagination by link text, repeated next link is not ambiguous
  const paged=await json({url:u('/p1'),selector:'li.entry',fields:F,next:'Next page',pages:10,filter:'region=East'});
  ok(paged.pages.length===3&&paged.found===9&&!paged.stopped,'Next by plain link text, nav above and below the list',paged);
  const has=await json({url:u('/p1'),selector:'li.entry',fields:F,next:'a:has-text("Next page")',pages:3});
  ok(has.pages.length===3&&has.found===18,':has-text() accepted',has);
  const list=await json({url:u('/p1'),selector:'li.entry',fields:F,next:'a[rel=next], .next, a:has-text("Next")',pages:3});
  ok(list.pages.length===3&&!list.stopped,'Comma list of selectors and :has-text partial text for next',list);
  const word=await json({url:u('/p1'),selector:'li.entry',fields:F,next:'Next',pages:2});
  ok(word.pages.length===2,'A word of the link text is enough for next',word);
  const missing=await json({url:u('/p1'),selector:'li.entry',fields:F,next:'a[rel=next]',pages:5});
  ok(missing.pages.length===1&&/matched no visible link on the first page/.test(missing.stopped),'Next that matches nothing on page 1 is reported',missing);
  const none=await read({urls:[u('/nothing')],fields:F});
  ok(none.isError&&/No page read/.test(none.text),'Nothing read is an error',none.text);
  // detail pages: urls + fields without selector, one row per page
  const det=await json({urls:[u('/d1'),u('/d2')],fields:{id:'h2',value:'dd.c'}});
  ok(det.found===2&&det.pages[1].rows[0].value==='VNEW2'&&det.pages[0].rows[0].id==='Product RD1','urls + fields without selector: one row per page',det);
  const lab=await json({urls:[u('/d1'),u('/d2')],fields:{id:'h2',current:'Current serial',old:'Previous serial:'}});
  ok(lab.pages[0].rows[0].current==='VNEW1'&&lab.pages[1].rows[0].old==='VOLD2'&&lab.pages[0].valueNextToLabel?.current===1,'Label text as field reads the value next to it (dt/dd)',lab);
  const spec=await json({url:u('/spec'),fields:{status:'Status',weight:'Weight',serial:'Current serial',color:'Color'}});
  ok(spec.rows[0].status==='Discontinued'&&spec.rows[0].weight==='12 kg'&&spec.rows[0].serial==='VSPEC'&&spec.rows[0].color===null&&spec.missing.color===1,'Label: value, th/td and sibling labels; unknown label stays null',spec);
  const css=await json({url:u('/spec'),fields:{name:'h2'}});
  ok(css.rows[0].name==='Product RS1'&&!css.valueNextToLabel,'CSS that matches keeps priority over labels',css);
  const q=await read({url:u('/p1'),mode:'find'});
  ok(q.isError&&/^Error: needs "query"/.test(q.text),'Italian throw sites reach the model in English',q.text);
  const ten=await read({urls:Array.from({length:10},(_,i)=>u('/x'+i)),fields:{id:'h2'}});
  ok(!/1–5/.test(ten.text),'Up to 10 urls accepted by validation',ten.text);
  const noFields=await read({urls:[u('/d1')]});
  ok(noFields.isError&&/add fields/.test(noFields.text),'urls without fields explains the JSON rows path',noFields.text);
  // tables: caption as section, missing heading lists headings
  const cap=(await read({url:u('/tables'),mode:'table',section:'Active'})).text;
  ok(/RB1/.test(cap)&&!/RA1/.test(cap),'Table caption works as section',cap);
  const miss=await read({url:u('/tables'),mode:'table',section:'Current'});
  ok(miss.isError&&/Headings: "Archived", "Overview"/.test(miss.text),'Missing heading lists the headings',miss.text);
  ok(!/JSON rows/.test((await read({url:u('/tables')})).text),'No JSON rows hint for tables');
  // navigation with view:"none" and cut preview
  await c.call('browse_open',{url:u('/go')});
  const nav1=await c.call('browse_do',{steps:[{click:'Open report'}],view:'none'});
  ok(/Page changed → .*\/long/.test(nav1.text),'view:"none" reports the navigation',nav1.text);
  await c.call('browse_open',{url:u('/go')});
  const nav2=await c.call('browse_do',{steps:[{click:'Open report'}]});
  ok(/more chars: browse_read/.test(nav2.text)&&!/END-MARKER/.test(nav2.text),'Cut preview is marked',nav2.text);
  // find on record lists: the context is the record's own header, not the next record's
  const fu=(await read({url:u('/rec'),mode:'find',query:'East'})).text;
  ok(/RK0 \| East VS0/.test(fu)&&/RK9 \| East VS9/.test(fu)&&!/VS0 \| RK1/.test(fu),'find with url keeps id and value of the same record',fu);
  await c.call('browse_open',{url:u('/rec')});
  const ft=(await read({mode:'find',query:'East'})).text;
  ok(/RK3 \| East VS3/.test(ft)&&!/VS3 \| RK4/.test(ft),'find on the open tab keeps id and value of the same record',ft);
  const err=await read({url:u('/p1'),mode:'table',section:'Nope'});
  ok(/^Error: /.test(err.text),'Errors start with "Error:" in English',err.text);
  await c.close();
  c=await start({CB_READ_LANG:'it'});
  const it=await read({url:u('/p1'),mode:'table',section:'Nope'});
  ok(/^errore: /.test(it.text),'CB_READ_LANG=it keeps Italian',it.text);
  console.log(checks+' checks passed');
}finally{
  await c?.close();
  server.close();
  rmSync(tmp,{recursive:true,force:true});
}
