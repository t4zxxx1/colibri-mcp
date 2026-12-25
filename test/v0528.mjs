// Count real HTTP requests at the loopback origin. Compare URL output with
// a separate background load, including the header and full card URLs.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {TEST_ENV} from './mcp-client.mjs';
import {Session,loadConfig} from '../extension/server/lib/session.js';

const root=mkdtempSync(join(tmpdir(),'colibri-528-'));
const hits=new Map();
const count=key=>hits.get(key)||0;
const cards=[1,2,3,4].map(i=>'<article class="product"><a href="/detail/'+i+'"><h2>Novel '+i+'</h2></a><p>£1'+i+'.99</p><button>Buy</button></article>').join('');
const search=(to,method='get')=>'<form action="'+to+'" method="'+method+'" role="search"><input type="search" name="q"><button>Search</button></form>';
const server=createServer((req,res)=>{
  req.resume();
  const path=new URL(req.url,'http://localhost').pathname;
  const n=count(path)+1;
  hits.set(path,n);
  const pages={
    '/':search('/result'), '/start-private':search('/private'), '/start-post':search('/receipt','post'),
    '/cards':cards, '/dated':'<time datetime="2026-03-22">Yesterday</time>',
    '/find':'<nav>NavigationOnly</nav><main><h1>Readers</h1>'+Array.from({length:26},(_,i)=>'<p>Marker '+(i+1)+'</p>').join('')+'</main>',
    '/receipt':req.method==='POST'?'POST receipt':'Independent GET'
  };
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':path==='/private'?'private, no-store':'public'});
  res.end('<!doctype html><title>Results</title><body>'+(pages[path]??('<input aria-label="Note"><main><h1>Search result '+n+'</h1><p>Publication AAA</p><p>Publication BBB</p></main>')));
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const base='http://127.0.0.1:'+server.address().port;
const s=new Session(loadConfig({...TEST_ENV,CB_PROFILE_DIR:root,CB_ALLOWED_DOMAINS:'127.0.0.1',CB_HUMAN_WAIT:'0',CB_MODE:'launch'}));
let checks=0;
const ok=(v,m,t='')=>{assert.ok(v,m+' '+String(t).slice(0,320));console.log('OK  ',m);checks++};
const open=path=>s.open(base+path,{rows:false});
const read=(path,opts={})=>s.read({url:base+path,...opts});
const runSearch=(term='lake',path='/')=>s.open(base+path,{search:term});
const find={mode:'find',query:'Marker',max:2};
const catalog={mode:'cards',selector:'article'};
try{
  const path='/result?q=lake';
  const view=await runSearch();
  ok(view.includes(path)&&s.opened?.searched,'New GET navigation recorded',view);
  const first=await read(path,{max:2000});
  ok(first.includes('Search result 1')&&first.startsWith(base.slice(7)+path+'\n'),'Search URL header retained',first);
  ok(count('/result')===1 && s.stats.tabReads===1,'Reading a result avoids another GET');
  ok(!s.cache.has(base+path),'Search result has no persistent URL snapshot');
  const more=await read(path,{offset:3,max:30});
  ok(!more.includes('Search result 1') && more.includes('rch result 1') && count('/result')===1,'Search offset and limit',more);
  const filtered=await read(path,{selector:'main',filter:'AAA'});
  ok(filtered.includes('AAA')&&!filtered.includes('BBB')&&count('/result')===1,'Search selector and filter',filtered);
  const again=await read(path,{fresh:true});
  ok(again.includes('Search result 2')&&count('/result')===2&&!s.opened,'Fresh requests a new document',again);
  await runSearch();
  ok((await read(path)).includes('Search result 3')&&count('/result')===3,'Reopening search invalidates old cache');
  await s.page.evaluate(()=>{document.querySelector('h1').textContent='Local change'});
  ok((await read(path)).includes('Search result 4')&&count('/result')===4,'Mutation rejects transient data');
  ok((await s.read({mode:'text'})).includes('Local change'),'Background read leaves active DOM intact');
  await runSearch('two');
  ok((await read('/result?q=two#different')).includes('Search result 6'),'Different fragment gets independent read');
  await runSearch('three');
  await s.page.locator('input').fill('secret');
  ok((await read('/result?q=three')).includes('Search result 8'),'Input event invalidates even without mutation');
  await runSearch('four');
  s.opened.at-=31000;
  ok((await read('/result?q=four')).includes('Search result 10'),'Expired snapshot is rejected');
  await runSearch('test','/start-private');
  ok(!s.opened && (await read('/private?q=test')).includes('Search result 2'),'Private GET excluded');
  await s.close(); // Isolate the POST check from the preceding private page.
  await runSearch('test','/start-post');
  ok(!s.opened && (await read('/receipt')).includes('Independent GET'),'POST receipt never supplies a GET');
  ok((await s.read({mode:'text'})).includes('POST receipt'),'POST page remains active');
  await s.close();
  await open('/find');
  const nav=await read('/find',{mode:'find',query:'NavigationOnly'});
  ok(nav.includes('NavigationOnly')&&count('/find')===1,'URL find retains the full body');
  const page1=await read('/find',find);
  ok(page1.includes('Marker 1') && page1.includes('offset:2')&&!page1.includes('[e'),'URL find has no live references',page1);
  const page2=await read('/find',{...find,offset:2});
  ok(page2.includes('Marker 3') && !page2.includes('Marker 1 ') && count('/find')===1,'Find pagination reuses document',page2);
  ok(page1===await read('/find',{...find,fresh:true}),'Find output matches a fresh background read');
  await open('/cards');
  const listing=await read('/cards',catalog);
  ok(count('/cards')===1 && listing.includes('url:/detail/1')&&!/\[e\d+|\[ref\]/.test(listing),'Card links instead of interactive refs',listing);
  const less=await read('/cards',{...catalog,links:false,max:2});
  ok(!less.includes('url:')&&!less.includes('Novel 3')&&count('/cards')===1,'Cards respect links and max',less);
  const interactive=await s.read(catalog);
  ok(/\[e\d+/.test(interactive),'Interactive cards still have references',interactive);
  ok(listing===await read('/cards',{...catalog,fresh:true}),'Card output equals fresh URL output');
  await open('/cards');
  await s.page.evaluate(()=>{document.querySelector('h2').textContent='Not on server'});
  const stable=await read('/cards',catalog);
  ok(stable.includes('Novel 1')&&count('/cards')===4,'Changed cards require background read',stable);
  await open('/dated');
  const date=await read('/dated',{mode:'find',query:'2026-03-22'});
  ok(date.includes('Yesterday')&&count('/dated')===2,'Date enrichment falls back without editing the tab',date);
  await open('/changed');
  await s.page.reload();
  ok(!s.opened&&(await read('/changed',{mode:'find',query:'result'})).includes('Search result 3'),'Reload at the same address invalidates the snapshot');
  console.log('v0528:',checks,'passed');
}finally{
  await s.close();
  server.close();
  rmSync(root,{recursive:true,force:true});
}
