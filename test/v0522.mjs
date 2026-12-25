// Test MCP locali, indipendenti dalle pagine e dalle risposte del benchmark.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-522-'));
const hits=new Map();
const server=createServer((req,res)=>{
 hits.set(req.url,(hits.get(req.url)||0)+1);
 res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
 const pager=req.url==='/paged'?'<ul class=pager><li class=next><a href="/page2?type=all">Next</a></li></ul>':
  req.url==='/unsafe'?'<a rel=next href="https://other.invalid/">Next</a><a rel=next href="/next?token=private">Next</a>':'';
 res.end('<!doctype html><title>Listing</title><body><form><input type=search aria-label="Keyword">'+
 '<select aria-label="Order"><option>Initial</option><option>Reverse</option></select></form>'+
 '<h1>Original</h1><main></main><table><tr><th>Label</th></tr><tr><td>Original</td></tr></table>'+
 '<script>function paint(name){document.querySelector("h1").textContent=name;document.querySelector("td").textContent=name;'+
 'document.querySelector("main").innerHTML=[1,2,3].map(i=>"<article><a href=/detail>"+name+i+"</a><b>$"+i+"</b></article>").join("")}'+
 'paint("Original");document.querySelector("select").onchange=()=>setTimeout(()=>paint("Sorted"),160);'+
 'document.forms[0].onsubmit=e=>{e.preventDefault();paint("Found")}</script>'+pager);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const url=base+'/list';
let c,n=0;
function ok(v,s,t=''){assert.ok(v,s+' '+String(t).slice(0,320));console.log('OK  ',s);n++}
const read=async(args={})=>{
 const r=await c.call('browse_read',{url,...args});
 assert.ok(!r.isError,r.text);return r.text;
};
try{
 c=await connect({CB_PROFILE_DIR:join(root,'profile'),CB_MODE:'launch',CB_HUMAN_WAIT:'0'});
 await read({selector:'h1'});
 const blank=await c.call('browse_screenshot',{});
 ok(blank.isError&&!blank.image&&blank.text.includes('browse_open'),'No empty image after a background read');
 await c.call('browse_open',{url});
 const count=hits.get('/list');
 await read({selector:'h1'});
 const [action,items]=await Promise.all([
  c.call('browse_do',{steps:[{select:'Order',option:'Reverse'},{wait:'idle'}],view:'none'}),
  read({mode:'cards',sort:'-price',max:1})
 ]);
 ok(!action.isError&&items.includes('Sorted3')&&!items.includes('Original'),'Action ordered before same-URL read',items);
 ok(items.includes('/detail'),'Default URL links retained',items);
 ok(!(await read({mode:'cards',links:false})).includes('/detail'),'Explicit link suppression');
 for(const args of [{selector:'h1'},{mode:'find',query:'Sorted'},{mode:'table'}]){
  const t=await read(args);
  ok(t.includes('Sorted')&&!t.includes('Original'),'Live read '+JSON.stringify(args),t);
 }
 ok(hits.get('/list')===count,'No new GET after local change');
 ok((await read({url:url+'?page=2'})).includes('Original'),'Independent query string');
 ok((await read({url:url+'#other'})).includes('Original'),'Independent fragment');
 ok((await read({selector:'h1'})).includes('Sorted'),'Background reads preserve active filters');
 // 0.5.34 (Codex, 21/12): fresh:true by URL reloads the document from its address; the tab keeps its filters
 const before=hits.get('/list');
 const fresh=await read({fresh:true,selector:'h1'});
 ok(fresh.includes('Original')&&!fresh.includes('[current tab]')&&hits.get('/list')===before+1,'URL refresh reloads the document',fresh);
 ok((await c.call('browse_read',{selector:'h1'})).text.includes('Sorted'),'Tab keeps its filters after a URL refresh');
 ok((await c.call('browse_screenshot',{})).image,'Actual visible tab still supports screenshots');
 await c.call('browse_open',{url});
 ok(!(await read({selector:'h1'})).includes('Sorted'),'Reopen clears the interaction');
 const [search,found]=await Promise.all([c.call('browse_open',{url,search:'examples'}),read({mode:'cards'})]);
 ok(!search.isError&&found.includes('Found1')&&!found.includes('Original'),'Same-URL site search before cards',found);
 const paged={mode:'cards',url:base+'/paged'};
 const more=await read({...paged,max:1});
 ok(more.includes('next page: /page2?type=all')&&more.includes('offset:1'),'Separate page and card offset',more);
 const hidden=await read({...paged,links:false});
 ok(hidden.includes('next page available')&&!hidden.includes('/page2'),'No pagination URL with links disabled');
 ok((await read({...paged,filter:'missing'})).includes('next page:')&&!hits.has('/page2?type=all'),'No implicit navigation even with no matches');
 ok(!(await read({mode:'cards',url:base+'/unsafe'})).includes('next page'),'No cross-origin or sensitive pagination hint');
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
