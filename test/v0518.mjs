// HTTP locale, browser reale e richieste MCP concorrenti.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, TEST_ENV } from './mcp-client.mjs';
import { Session, loadConfig } from '../extension/server/lib/session.js';
import { fold } from '../extension/server/lib/engine.js';
import { optionList, excerpt } from '../extension/server/lib/reading.js';

const dir = mkdtempSync(join(tmpdir(), 'colibri-518-'));
const hits = new Map();
const years = Array.from({length:128}, (_,i)=>String(2026-i));
const hours = Array.from({length:24}, (_,i)=>String(i).padStart(2,'0')+':00');
const menu = values => '<select aria-label="Anno">'+values.map(x=>'<option>'+x+'</option>').join('')+'</select>';
const server = createServer((req,res)=>{
  const n = (hits.get(req.url) || 0)+1;
  hits.set(req.url,n);
  res.writeHead(req.url==='/error'?404:200, {'Content-Type':'text/html;charset=utf-8','Cache-Control':'public'});
  const data = '<h1>Titolo '+n+'</h1><main><p id="a">Paragrafo '+n+'</p><p id="b">Secondo '+n+'</p>'+
    '<table><tr><th>Nome</th></tr><tr><td>Riga '+n+'</td></tr></table></main>';
  if (req.url==='/long'||req.url==='/huge') res.end('<main>'+ 'testo '.repeat(req.url==='/huge'?92000:200)+'Costo totale 78 euro '+ 'fine '.repeat(60)+'<br>Costo totale 12 euro</main>');
  else if (req.url==='/menu') res.end(menu(years));
  else if (req.url==='/many') res.end(menu(Array.from({length:260},(_,i)=>String(i))));
  else if (req.url==='/late') res.end(data+'<a href="/">voce</a>'.repeat(20)+'<script>setTimeout(()=>document.querySelector("h1").textContent="Pronto",120)</script>');
  else setTimeout(()=>res.end(data),40);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base='http://127.0.0.1:'+server.address().port;
const env={...TEST_ENV, CB_MODE:'launch', CB_ALLOWED_DOMAINS:'127.0.0.1', CB_HUMAN_WAIT:'0', CB_PROFILE_DIR:join(dir,'unit')};
const s=new Session(loadConfig(env));
let count=0, client;
const ok=(value,msg,detail='')=>{
  assert.ok(value,msg+' '+String(detail).slice(0,350));
  console.log('OK  ',msg); count++;
};
const args=[{selector:'#a'},{selector:'h1'},{mode:'table'},{mode:'find',query:'Secondo'}];
const batch=path=>Promise.all(args.map(opt=>s.read({url:base+path,...opt})));
try {
  ok(optionList(years)==='2026…1899 passo -1','Anni decrescenti');
  ok(optionList(hours)==='00:00…23:00 ogni 60 min','Orari regolari');
  for(const [name,opts] of [['buco',hours.filter((_,i)=>i!==10)],['formati diversi',['0:00',...hours.slice(1)]],['duplicati',years.map((x,i)=>i===3?years[2]:x)],['segnaposto',['Scegli',...years]]]){
    ok(optionList(opts)===opts.join(' | '),'Elenco esplicito con '+name);
  }
  ok(excerpt('x'.repeat(50)+'FINE',4,['fine'])==='FINE','Budget uguale al termine');
  ok(excerpt('titolo'+'.'.repeat(500)+'PREZZO 26',30,['prezzo'],fold).includes('PREZZO 26'),'Posizione su testo normalizzato');
  const results=await batch('/data');
  ok(results.every((r,i)=>r.includes(['Paragrafo 1','Titolo 1','Riga 1','Secondo 1'][i])),'Quattro estrazioni indipendenti',results);
  ok(hits.get('/data')===1,'Una sola GET con quattro richieste simultanee');
  ok(!s.bgBusy && !s.pendingReads.size && s.ctx.pages().length===1,'Chiusura della scheda e rilascio coda');
  ok((await batch('/data')).every(r=>r.includes('dalla cache')) && hits.get('/data')===1,'Cache indipendenti');
  const mixed=await Promise.allSettled([s.read({url:base+'/partial',selector:'#assente'}),s.read({url:base+'/partial',mode:'table'})]);
  ok(mixed[0].status==='rejected' && mixed[1].value.includes('Riga 1') && hits.get('/partial')===1,'Errore di un selettore isolato');
  const failed=await Promise.allSettled(args.map(opt=>s.read({url:base+'/error',...opt})));
  ok(failed.every(r=>r.status==='rejected') && hits.get('/error')===1,'Errore HTTP condiviso');
  ok(!s.bgBusy && !s.pendingReads.size && s.ctx.pages().length===1,'Pulizia dopo errore');
  await Promise.all([s.read({url:base+'/new',selector:'h1'}),s.read({url:base+'/new',selector:'#b',fresh:true})]);
  ok(hits.get('/new')===2,'Fresh separa le generazioni');
  await Promise.all([s.read({url:base+'/hash#a',selector:'h1'}),s.read({url:base+'/hash#b',selector:'#b'})]);
  ok(hits.get('/hash')===2,'Frammenti distinti');
  const filter={selector:'main',filter:'inesistente|COSTO TOTALE',max:44};
  for (const path of ['/long','/huge']){
    const url=base+path;
    const r=await s.read({url,...filter});
    ok(r.includes('Costo totale 78 euro') && r.includes('offset:1'),'Estratto via URL '+path,r);
    const cached=await s.read({url,...filter,max:35});
    ok(cached.includes('Costo totale 78 euro') && cached.includes('dalla cache'),'Estratto in cache '+path,cached);
    const next=await s.read({url,...filter,offset:1});
    ok(next.includes('Costo totale 12 euro') && !next.includes('78 euro'),'Offset per righe '+path,next);
  }
  await s.open(base+'/long',{rows:false});
  const local=await s.read(filter);
  ok(local.includes('Costo totale 78 euro'),'Estratto sulla scheda attiva',local);
  const find={mode:'find',query:'costo totale',max:1};
  const [currentHit, continuation, ...extra] = (await s.read(find)).split('\n');
  ok(continuation==='More matches · offset:1' && !extra.length,'Continuazione separata dal testo');
  const nextHit = await s.read({...find,offset:1});
  ok(nextHit.includes('Costo totale 12 euro') && !nextHit.includes('offset:'),'Secondo risultato intero senza falsa continuazione');
  ok(currentHit.includes('Costo totale 78 euro'),'Find sulla scheda attiva');
  ok(currentHit.startsWith('…') && currentHit.endsWith('…') && currentHit.length<=260,'Estratto parziale segnalato');
  ok((await s.read({...find,url:base+'/long'})).includes('Costo totale 78 euro'),'Find via URL');
  ok((await s.read({url:base+'/late',selector:'h1'})).includes('Pronto'),'Nessun anticipo se la pagina ha script');
  await s.close();
  client=await connect({...env,CB_PROFILE_DIR:join(dir,'mcp'),CB_TOOLS:'all',CB_CODE_MODE:'0'});
  const out=await Promise.all(args.map(opt=>client.call('browse_read',{url:base+'/mcp',...opt})));
  ok(out.every(r=>!r.isError) && hits.get('/mcp')===1,'Concorrenza attraverso MCP stdio');
  for (const path of ['/menu','/many']){
    const {text}=await client.call('browse_open',{url:base+path});
    const ref=text.match(/(e\d+) sel /)?.[1];
    const d=(await client.call('browse_read',{mode:'describe',ref})).text;
    ok(!d.includes('testo:') && (path==='/menu'? d.includes('2026…1899 passo -1') && d.includes('selezionato: 2026'):d.includes('150 di 260')),'Opzioni senza testo duplicato '+path,d);
  }
  console.log(count+' superati, 0 falliti');
} finally {
  if(client) await client.close();
  await s.close();
  server.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
