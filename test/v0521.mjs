// Test MCP locali, indipendenti dalle pagine e dalle risposte del benchmark.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-521-'));
const hits=new Map();
const items=(n=6)=>Array.from({length:n},(_,i)=>
  '<article class="product-item"><span>Cap '+i+'</span><b>$'+(i+1)+'</b></article>').join('');
const pages={
 '/sparse':items(),
 '/filters':'<nav>'+items()+'</nav><aside>'+items().replaceAll('article','div').replaceAll('product-item','facet')+'</aside>',
 '/times':items().replaceAll(/\$\d/g,'09:30'),
 '/manual':'<h1>Overview</h1><h2>2.7 – First topic</h2>Unique sentence<h2>Next</h2>Other sentence<h2>Next</h2>End',
 '/tables':'<table><tr><th>Title</th></tr><tr><td>First</td></tr></table>'+
   '<div role="tabpanel" hidden><table><tr><th>Name</th><th>Value</th></tr><tr><td>red</td><td>sun</td></tr><tr><td>sun</td><td>blue</td></tr></table></div>',
 '/index':Array.from({length:605},(_,i)=>'<h2>Topic '+i+'</h2>').join(''),
 '/scroll':'<style>article{height:250px}b{display:block}</style><main>'+items()+'</main>'+
   '<script>onscroll=()=>{onscroll=null;document.querySelector("main").insertAdjacentHTML("beforeend",'+JSON.stringify(items(5))+')}</script>',
 '/limit':'<div style="height:2600px"></div><script>onscroll=()=>{onscroll=null;fetch("/rate")}</script>'+
   '<button onclick="fetch(\'/unexpected\')">Load more</button>',
 '/hidden':'<main>Ready</main><div style="opacity:0"><div class="loader">loading</div></div>',
 '/delayed':'<main>Starting</main><div class="loader">Loading</div>'+
   '<script>setTimeout(()=>{document.querySelector(".loader").remove();document.querySelector("main").textContent="Arrived"},1000)</script>',
};
const server=createServer((req,res)=>{
 const n=(hits.get(req.url)||0)+1;
 hits.set(req.url,n);
 res.writeHead(req.url==='/rate'?429:200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
 res.end('<!doctype html><title>Regression</title><body>'+(pages[req.url]||
    '<nav>NavigationOnly '+n+'</nav><main><h1>Handbook</h1><h2>Details '+n+'</h2><p>'+
    'Some text '.repeat(130)+'</p><time datetime="2024-12-01">Yesterday</time></main>'));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let c,n=0;
function ok(v,s,t=''){assert.ok(v,s+' '+String(t).slice(0,320));console.log('OK  ',s);n++}
const read=async(path,args={})=>{
 const r=await c.call('browse_read',{url:base+path,...args});
 assert.ok(!r.isError,r.text);return r.text;
};
const find=(path,query)=>read(path,{mode:'find',query});
const scroll=()=>c.call('browse_do',{steps:[{scroll:'all'}],view:'none'});
try {
 c=await connect({CB_PROFILE_DIR:join(root,'profile'),CB_HUMAN_WAIT:'0'});
 const main=await read('/doc',{max:35});
 ok(!main.includes('NavigationOnly')&&main.includes('Handbook'),'Testo principale indipendente');
 const index=await read('/doc',{section:'@0'});
 ok(index.includes('@2 Details 1')&&hits.get('/doc')===1,'Indice completo senza navigazione');
 const body=await find('/doc','NavigationOnly');
 ok(body.includes('NavigationOnly 1')&&hits.get('/doc')===1,'Find conserva la navigazione');
 ok((await find('/doc','2024-12-01')).includes('Yesterday'),'Date ISO incluse in find');
 const navigation=await find('/reverse','NavigationOnly');
 const article=await read('/reverse',{filter:'Details'});
 ok(navigation.includes('NavigationOnly 1')&&article.includes('Details 1')&&hits.get('/reverse')===1,'Find seguito dal testo filtrato con una GET');
 ok(!(await read('/reverse')).includes('NavigationOnly'),'Il testo principale resta distinto da find');
 const fresh=await read('/doc',{fresh:true});
 ok(fresh.includes('Details 2')&&hits.get('/doc')===2,'Fresh ricarica il documento');
 ok((await find('/doc','NavigationOnly')).includes('NavigationOnly 3'),'Nessun riuso obsoleto dopo fresh');
 const first=await read('/manual',{query:'2.7 first topic'});
 ok(first.includes('Unique sentence')&&!first.includes('Other sentence'),'Query sul titolo univoco',first);
 ok((await read('/manual',{query:'Next'})).includes('Overview'),'Titolo ambiguo senza scelta arbitraria');
 ok((await read('/manual')).includes('Other sentence'),'Cache del capitolo separata');
 ok((await read('/manual',{query:'2.7 first topic',filter:'Other'})).includes('Other sentence'),'Il filtro esplicito ha precedenza');
 ok((await read('/manual',{query:'2.7 first topic',selector:'h1'})).includes('Overview'),'Il selettore esplicito ha precedenza');
 await read('/tables',{mode:'table',selector:'@0'});
 const second=await read('/tables',{mode:'table',selector:'@2',filter:'sun',column:2});
 ok(second.includes('red\tsun')&&!second.includes('sun\tblue')&&second.includes('[hidden table]'),'Colonna e avviso del pannello in cache',second);
 ok((await read('/tables',{mode:'table',selector:'@1'})).includes('First')&&hits.get('/tables')===1,'Indice e due tabelle con una GET');
 await read('/index');
 const tail=await read('/index',{section:'@0',filter:'Topic 604'});
 ok(tail.includes('@605 Topic 604'),'Indice oltre 600 voci completo',tail);
 for(const mode of ['cards','table']){
  const path='/absent-'+mode;
  const r=await c.call('browse_read',{url:base+path,mode});
  ok(r.isError,'Errore esplicito per '+mode+' assente');
  ok((await read(path)).includes('Details 1')&&(await find(path,'NavigationOnly')).includes('NavigationOnly 1')&&hits.get(path)===1,'Recupero senza nuova GET per '+mode);
 }
 const cards=await read('/sparse',{mode:'cards',sort:'price',maxPrice:3,links:false});
 ok(cards.includes('Cap 0')&&cards.includes('Cap 2')&&!cards.includes('Cap 3'),'Schede con nome e prezzo e limite',cards);
 for(const path of ['/filters','/times']){
  ok((await c.call('browse_read',{mode:'cards',url:base+path})).isError,'Nessuna falsa scheda '+path);
 }
 let r=await c.call('browse_open',{url:base+'/scroll',rows:false});
 // dalla 0.5.32, con il laboratorio, il suggerimento e' la lettura in una chiamata (browse_read con js e scroll:true)
 ok(r.text.includes('"scroll":"all"')||r.text.includes('browse_read {url, js, scroll:true}'),'Suggerimento mirato su elenco dinamico',r.text);
 r=await scroll();
 ok(r.text.includes('11 elementi ripetuti')&&r.text.includes('last: Cap 4 $5'),'Conteggio DOM con duplicati e ultimo elemento',r.text);
 r=await c.call('browse_open',{url:base+'/limit',rows:false});
 ok(!r.text.includes('Infinite list'),'Nessun suggerimento generico');
 r=await scroll();
 ok(r.text.includes('429')&&hits.get('/rate')===1&&!hits.has('/unexpected'),'Stop HTTP 429 prima di Load more',r.text);
 r=await c.call('browse_read',{url:base+'/hidden'});
 ok(r.text.includes('Ready')&&r.ms<4500,'Spinner con genitore trasparente ignorato',r.text);
 ok((await read('/delayed')).includes('Arrived'),'Spinner reale rispettato');
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
