// Colibri 0.5.26. Browser + real MCP calls against isolated origins.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {connect} from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-526-'));
const hits=new Map();
const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i+1)).join('');
const spec='<table><thead><tr><th colspan="2">Body</th></tr></thead><tbody><tr><td>Length</td><td>18</td></tr></tbody>'+
  '<thead><tr><th colspan="2">Lens</th></tr></thead><tbody><tr><td>Width</td><td>30</td></tr></tbody></table>';
const product='<section><h2>Slate X</h2><p>Type: tablet</p><p>Maker: Kai</p><p>'+'Description '.repeat(130)+'</p>'+
 '<div class="price">39,99 €</div><p class="availability">In stock</p></section>';
const server=createServer((req,res)=>{
 const path=req.url.split('?')[0];
 hits.set(path,(hits.get(path)||0)+1);
 res.setHeader('Content-Type','text/html;charset=utf-8');
 res.setHeader('Cache-Control',path==='/private'?'private,no-store':'public');
 const pages={
  '/find':many(41,i=>'<p>Row '+i+': ' + 'x'.repeat(48)+'</p>'),
  '/words':many(23,i=>'<p>violet '+i+' '+ 'z'.repeat(48)+'</p>'),
  '/links':many(76,i=>'<div><a href="/detail/'+i+'">Report '+i+'</a></div>'),
  '/frame':'<p>Marker parent</p><iframe src="/child"></iframe>',
  '/child':'<p>Marker child</p>',
  '/table':'<section id="spec" hidden>'+spec+'</section>',
  '/mixed':'<section id="mixed">Before'+spec+'After</section>',
  '/wait':'<nav>'+many(250,i=>'<a hidden href="/unused/'+i+'">Hidden '+i+'</a>')+'<a href="/wrong">Other menu</a><a href="/d" hidden id="news">Added item</a></nav>'+
    '<span>Components</span><button onclick="setTimeout(()=>{let b=document.createElement(\'button\');b.textContent=\'One\';document.body.append(b);document.querySelector(\'#news\').hidden=false},550)">Start</button>',
  '/cards':many(4,i=>'<a class="card" href="/detail/'+i+'">'+(i===1?'<span class="badge">NEW</span>':'')+
    '<h3>'+(i===2?'ECO ':'')+'Atlas '+i+'</h3><div>$'+(i+3)+'.99</div></a>'),
  '/detail/1':'<p>Active Atlas 1</p>',
  '/product':'<aside>Sidebar</aside><div>Navigation before the product</div>'+product,
  '/private':product, '/fresh':product,
  '/ambiguous':'<h2>Catalog</h2><p>Type: automatic</p><p>Shipping type: Express</p>'+product,
  '/sensitive':'<input type=password>'+product,
  '/delayed':'<article><h1>Page</h1><p class="stock">Ready</p><table>'+many(4,i=>'<tr><th>Property '+i+'</th><td>Value</td></tr>')+
    '</table><p id="later">Before</p><script>setTimeout(()=>document.querySelector("#later").textContent="Final value",265)</script></article>',
  '/one':'<h1>About the book</h1><dl><dt>Title</dt><dd>A real title</dd></dl>',
  '/tight':'<p>Type: Expense</p>',
  '/competing':product.replace('Maker: Kai','Shipping type: Express')
 };
 if(!pages[path]) res.statusCode=404;
 res.end('<!doctype html><title>Regression</title><body><main>'+(pages[path]||'Missing page')+'</main></body>');
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let checks=0,c;
function ok(value,name,details=''){
 assert.ok(value,name+' '+String(details).slice(0,480));
 console.log('OK  ',name);
 checks++;
}
async function call(tool,args){
 const r=await c.call('browse_'+tool,args);
 assert.ok(!r.isError,r.text);
 return r.text;
}
const open=path=>call('open',{url:base+path});
const read=args=>call('read',args);
const step=steps=>call('do',{steps,view:'none'});
const query={mode:'find',query:'Row'};
try {
 c=await connect({CB_READ_LANG:'en',CB_PROFILE_DIR:root,CB_MODE:'launch',CB_HUMAN_WAIT:'0',CB_HEADLESS:'true'});
 for (const active of [false,true]) {
   if (active) await open('/find');
   const find=offset=>read({...query,...(active?{}:{url:base+'/find'}),offset});
   const page1=await find(0),page2=await find(20),page3=await find(40);
   ok(page1.includes('offset:20') && !page1.includes('Row 21:'),'Continuation on match 21',page1);
   ok(page2.includes('Row 21:') && page2.includes('offset:40') && !page2.includes('Row 1:'),'Offset starts from match 21',page2);
   ok(!page3.includes('offset:') && page3.includes('Row 41:'),'Last page without phantom continuation',page3);
   ok((await find(41)).includes('End of matches'),'Past last match');
   const all=[page1,page2,page3].flatMap(p=>Array.from(p.matchAll(/Row (\d+):/g),m=>Number(m[1])));
   ok(all.length===41 && all.every((n,i)=>n===i+1),'Pages preserve source order');
   if (!active) ok(hits.get('/find')===1,'All URL windows share the body cache');
 }
 ok(!(await read({...query,max:41})).includes('offset:'),'Exact limit boundary');
 ok((await step([{find:'Row',offset:40}])).includes('Row 41:'),'Batch offset');
 const words=await read({url:base+'/words',mode:'find',query:'violet missing',offset:20});
 ok(words.includes('violet 23') && !words.includes('violet 1 '),'Ranked fallback supports offset',words);
 for (const url of [base+'/links',undefined]){
   if(!url) await open('/links');
   const links=offset=>read({url,mode:'find',query:'Report',links:true,offset});
   const page=await links(0);
   ok(page.includes('offset:6') && !page.includes('/detail/7'),'Bounded link output',page);
   ok((await links(6)).includes('/detail/7'),'Next link page');
   ok((await links(64)).includes('/detail/65'),'Second cached link block');
   ok(!(await links(70)).includes('offset:'),'Final full link page');
 }
 await open('/frame');
 const frame=await read({mode:'find',query:'Marker',offset:1,max:1});
 ok(frame.includes('Marker child') && !frame.includes('Marker parent'),'Offsets span frames',frame);
 const text=await read({url:base+'/table',selector:'#spec'});
 ok(text.includes('Body\tLength\t18') && text.includes('Lens\tWidth\t30'),'Group and cell boundaries in hidden table',text);
 const mixed=await read({url:base+'/mixed',selector:'#mixed'});
 ok(mixed.includes('Before')&&mixed.includes('After'),'Mixed text preserved');
 const label=await read({url:base+'/one',mode:'fields',query:'title'});
 ok(label.includes('title: A real title'),'Exact field wins over heading',label);
 for(const path of ['/tight','/competing']){
   const ambiguous=await read({url:base+path,mode:'fields',query:'device type'});
   ok(ambiguous.includes('device type: not found'),'No guesses for generic or conflicting type '+path,ambiguous);
 }
 for(const i of [1,2]){
   const late=await read({url:base+'/delayed?item='+i});
   ok(late.includes('Final value'),'Timed change on detail '+i,late);
 }
 const fields={mode:'fields',query:'title,maker,device type,price,availability,age rating'};
 const result=await read({...fields,url:base+'/product'});
 ok(result.includes('title: Slate X') && result.includes('device type: tablet') && result.includes('availability: In stock'),'Scoped fields',result);
 ok(result.includes('price: 39,99€') && result.includes('age rating: not found'),'Exact price and absent rating',result);
 const short=await read({url:base+'/product',max:100});
 ok(short.includes('Slate X') && short.includes('39,99') && short.includes('In stock'),'Important product values early',short);
 ok(hits.get('/product')===1,'Fields to text without extra navigation');
 const original=await read({url:base+'/product',selector:'main',max:100});
 ok(original.includes('Navigation before') && !original.includes('In stock'),'Explicit selector preserves original order',original);
 for (const p of ['/private','/fresh','/sensitive']){
   await read({...fields,url:base+p,fresh:p==='/fresh'});
   await read({url:base+p});
   ok(hits.get(p)===2,'No companion snapshot '+p);
 }
 const conflict=await read({...fields,url:base+'/ambiguous'});
 ok(conflict.includes('device type: not found') && conflict.includes('title: not found'),'Ambiguous type and heading stay missing',conflict);
 const links=await open('/cards');
 ok(links.includes('"Atlas 1" · badge: NEW') && links.includes('ECO Atlas 2'),'Link view keeps a genuine title prefix',links);
 const cards=await read({mode:'cards',selector:'.card'});
 ok(cards.includes('title: Atlas 1 | badge: NEW') && cards.includes('ECO Atlas 2'),'Cards separate badges',cards);
 await step([{click:'Atlas 1'}]);
 ok((await read({})).includes('Active Atlas 1'),'Original action target still works');
 await open('/wait');
 const loose=await step([{waitFor:'One',timeout:400}]);
 ok(loose.includes('Components'),'Standalone partial search remains compatible');
 const after=await step([{click:'Start'},{waitFor:'One',timeout:2600}]);
 ok(after.includes('"One"') && !after.includes('Components'),'Post-action wait avoids embedded words',after);
 await open('/wait');
 const old=await step([{click:'Start'},{waitFor:'Other menu',timeout:900}]);
 ok(old.includes('ok 1/2') && old.includes('wait:"change"'),'Stale navigation link cannot satisfy implicit wait',old);
 await open('/wait');
 const added=await step([{click:'Start'},{waitFor:'Added item',timeout:2600}]);
 ok(added.includes('ok 2/2'),'Newly visible navigation link still matches',added);
 const exact=await step([{click:'Start'},{waitFor:'Other menu',exact:true,timeout:600}]);
 ok(exact.includes('ok 2/2'),'Explicit exact wait still includes menu',exact);
 const miss=await c.call('browse_read',{url:base+'/missing'});
 ok(miss.isError && /HTTP 404/.test(miss.text),'Observed HTTP status',miss.text);
 const usage=await call('stats',{});
 ok(usage.includes('URL cache hits')&&usage.includes('background loads'),'Internal metrics available on demand');
 console.log('v0526:',checks,'passed');
}finally{
 if(c)await c.close();
 server.close();
 rmSync(root,{recursive:true,force:true});
}
