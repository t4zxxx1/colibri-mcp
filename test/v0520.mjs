// Test MCP locali, indipendenti dalle pagine e dalle risposte del benchmark.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const root=mkdtempSync(join(tmpdir(),'colibri-520-'));
const doc='<h1>Manual</h1><h2>Start</h2>Other text<section><h2>2.3 – Colour settings<a id="colours">#</a></h2>'+
 '<dl><dt>red</dt><dd>Long '+('sample '.repeat(380))+'<dl><dt>nested</dt></dl></dd><dt>blue</dt><dd>Second</dd><dt>green</dt></dl>'+
 '<h3>Variants</h3><div>Bright</div><div hidden>Not shown</div></section><div><h2>Finish</h2><p>Unrelated</p></div>'+
 '<h2>Duplicate</h2>Alpha<h2>Duplicate</h2>Beta<h2 hidden>Secret</h2>';
const visible='<table><tr><th>Label</th><th>Flags</th></tr><tr><td>red</td><td>sun</td></tr><tr><td>sun</td><td>blue</td></tr></table>';
const hidden='<div role="tabpanel" hidden><table><thead><tr><td colspan="2">Size</td></tr></thead><tbody><tr><td>A</td><td>3</td></tr></tbody>'+
 '<thead><tr><td colspan="2">Speed</td></tr></thead><tbody><tr><td>B</td><td>7</td></tr></tbody></table></div>';
const pages={
 '/doc':doc,'/multi':visible+hidden,'/hidden':hidden,'/out':'<div hidden><table><tr><td>private</td></tr></table></div>',
 '/wide':'<table><tr><td>12</td><td>13</td><td>17</td></tr></table>',
 '/table':visible,'/values':'<p>Result: None</p><p>Option: false</p>',
 '/later':'<main></main><script>setTimeout(()=>document.querySelector("main").textContent="Late result",900)</script>',
 '/large':'<table>'+Array.from({length:470},(_,i)=>'<tr><td>hit '+i+'</td><td>'+(i%2?'hit':'miss')+'</td></tr>').join('')+'</table>',
 '/find':Array.from({length:34},(_,i)=>'<p>Row '+i+' contains orange</p>').join('')+'<p>orange blue</p>',
 '/batch':'<h1>Tools</h1><h2>Spec</h2>'+visible+'<p>Colour: Yellow</p>',
 '/first':'<link rel="stylesheet" href="/asset.css"><p>First</p><script>onpagehide=()=>{sessionStorage.test="old";window.name="old"}</script>',
 '/second':'<link rel="stylesheet" href="/asset.css"><p id="state"></p><script>document.querySelector("p").textContent=[window.name,sessionStorage.test,history.length].join("|")</script>',
 '/storage':'<link rel="stylesheet" href="/asset.css"><p>Origin</p><script>sessionStorage.test="old"</script>',
 '/state':'<p>Active tab</p>',
};
const hits=new Map();
const server=createServer((req,res)=>{
 hits.set(req.url,(hits.get(req.url)||0)+1);
 if(req.url==='/asset.css'){res.writeHead(200,{'Content-Type':'text/css','Cache-Control':'no-store'});return res.end('body{color:black}')}
 res.writeHead(200,{'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
 res.end('<!doctype html><title>Regression</title><body>'+(pages[req.url]||''));
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
let c,n=0;
function ok(v,s,t=''){ assert.ok(v,s+' '+String(t).slice(0,320));console.log('OK  ',s);n++ }
const read=async (path,options={})=>{
 const r=await c.call('browse_read',{...(path?{url:base+path}:{}),...options});
 assert.ok(!r.isError,r.text);return r.text;
};
const table=(path,options={})=>read(path,{mode:'table',...options});
try{
 c=await connect({CB_PROFILE_DIR:join(root,'profile')});
 const tools=(await c.client.listTools()).tools;
 const schema=tools.find(t=>t.name==='browse_read').inputSchema.properties;
 ok(schema.section && schema.column,'Parametri MCP pubblici');
 const outline=await read('/doc',{section:'@0'});
 ok(outline.includes('@3 2.3') && !outline.includes('Secret'),'Indice e visibilità');
 const part=await read('/doc',{section:'2.3 Colour settings',max:100});
 ok(part.includes('Entries: red · blue · green') && part.includes('offset:100/'),'Indice di definizioni senza discendenti',part);
 const rest=await read('/doc',{section:'2.3 Colour settings',offset:100,max:9000});
 ok(rest.includes('Bright') && !/Not shown|Unrelated|Finish/.test(rest),'Sottotitoli e fine sezione',rest);
 ok(rest.includes('dalla cache'),'Paginazione di sezione in cache');
 for (const opts of [{section:'@3'},{section:'#colours'},{selector:'#colours'},{section:'colour SETTINGS'}]){
  const t=await read('/doc',opts);
  ok(t.includes('Bright') && !t.includes('Unrelated'),'Sezione '+JSON.stringify(opts));
 }
 const ambiguous=await c.call('browse_read',{url:base+'/doc',section:'Duplicate'});
 ok(ambiguous.isError && ambiguous.text.includes('@6') && ambiguous.text.includes('@7'),'Titolo ambiguo');
 const miss=await c.call('browse_read',{url:base+'/doc',selector:'#missing-colour'});
 ok(miss.isError && miss.text.includes('Colour settings'),'Suggerimento sul selettore mancante',miss.text);
 const initial=await read('/doc',{max:100});
 ok(initial.includes('section:"@0"'),'Indice compatto se il testo è troncato',initial);
 const filtered=await read('/doc',{filter:'colour settings'});
 ok(filtered.includes('section:"@3"'),'Passaggio dal filtro alla sezione');
 ok((await read('/doc',{filter:'sample'})).indexOf('section:"@3"')===-1,'Nessun suggerimento obsoleto');
 const idx=await table('/multi',{selector:'@0'});
 ok(idx.includes('@1 (2) Label') && idx.includes('@2 (2)') && idx.includes('[hidden]'),'Indice tabelle visibili e inattive',idx);
 ok((await table('/multi')).includes('red\tsun'),'Precedenza tabella visibile');
 const h=await table('/multi',{selector:'@2'});
 ok(h.includes('[hidden table]') && h.includes('Speed\tB\t7'),'Gruppo di specifiche sulla stessa riga',h);
 ok((await table('/hidden')).includes('Size\tA\t3'),'Unica tabella nel pannello inattivo');
 ok((await table('/hidden',{selector:'@0'})).includes('[hidden]'),'Tabella inattiva segnalata');
 ok((await c.call('browse_read',{url:base+'/out',mode:'table'})).isError,'Nessun recupero automatico fuori dai pannelli');
 const before=hits.get('/table')||0;
 const t=await table('/table',{filter:'sun',column:2});
 ok(t.includes('red\tsun') && !t.includes('sun\tblue'),'Filtro su colonna con cache',t);
 ok((await table('/table',{filter:'sun',column:1})).includes('sun\tblue'),'Cambio di colonna');
 ok(hits.get('/table')===before+1,'Stessa tabella per due filtri su colonne diverse');
 ok((await table('/large',{filter:'hit',column:2,offset:230,max:5})).includes('5 di 235'),'Filtro colonna oltre finestra');
 ok((await read('/table')).includes('red | sun'),'Separazione celle in testo');
 ok((await read('/wide')).includes('12|13|17'),'Separatore compatto per tabelle ampie');
 ok(!initial.includes('@1 Manual'),'Nessun titolo iniziale ripetuto nella guida');
 const val=await read('/values');
 ok(val.includes('"None"') && val.includes('"false"') && val.includes('Result: None'),'Valori letterali e fonte intatta');
 const word=await read('/find',{mode:'find',query:'orange blue absent',max:2});
 ok(word.includes('orange blue') && word.includes('33 omitted'),'Find segnala righe escluse',word);
 for(const args of [{section:'x',selector:'h2'},{mode:'cards',section:'x'},{column:2},{mode:'table',column:0,filter:'x'}])
  ok((await c.call('browse_read',{url:base+'/doc',...args})).isError,'Parametri incompatibili '+JSON.stringify(args));
 const later=await read('/later');
 ok(later.includes('Late result') && later.includes('Content loaded'),'Attesa mirata del DOM',later);
 await c.call('browse_open',{url:base+'/state'});
 await read('/first');
 const second=await read('/second');
 ok(second.includes('||2') && !second.includes('old'),'Cronologia, nome e sessionStorage puliti',second);
 ok(hits.get('/asset.css')===2,'Rispetto del no-store');
 await read('/storage');
 ok(!(await read('/second',{fresh:true})).includes('old'),'Fresh e stato di sessione separati');
 ok((await read()).includes('Active tab'),'Scheda utente invariata');
 const batch=await Promise.all([read('/batch',{section:'Spec'}),table('/batch'),read('/batch',{mode:'fields',query:'Colour'})]);
 ok(hits.get('/batch')===1 && batch[1].includes('red') && batch[2].includes('Yellow'),'Un caricamento con campi, tabella e sezione',batch);
 await c.call('browse_open',{url:base+'/doc'});
 ok((await read(null,{section:'@3'})).includes('Bright'),'Sezione nella scheda attiva');
 const step=await c.call('browse_do',{steps:[{wait:'10'},{read:'text',section:'#colours',max:100}],view:'none'});
 ok(!step.isError && step.text.includes('Entries:'),'Sezione nei passi e millisecondi in stringa',step.text);
 await c.close();
 c=await connect({CB_PROFILE_DIR:join(root,'english'),CB_READ_LANG:'en',CB_REUSE_TAB:'0'});
 await table('/table');
 ok((await table('/table')).includes('(cached)\nRows 1-2/2'),'Messaggi opzionali in inglese');
 console.log(n+' superati, 0 falliti');
}finally{await c?.close();server.close();rmSync(root,{recursive:true,force:true,maxRetries:3})}
