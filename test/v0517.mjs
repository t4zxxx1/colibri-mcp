// Test locali su cataloghi, aggiornamenti DOM e letture condizionate all'invio.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect, TEST_ENV } from './mcp-client.mjs';
import { Session, loadConfig, cardsOut, fieldOf } from '../extension/server/lib/session.js';
import { windowFor } from '../extension/server/lib/reading.js';

const dir = mkdtempSync(join(tmpdir(), 'colibri-517-'));
const env = { ...TEST_ENV, CB_MODE:'launch', CB_ALLOWED_DOMAINS:'127.0.0.1', CB_HUMAN_WAIT:'0',
  CB_TOOLS:'all', CB_CODE_MODE:'0', CB_PROFILE_DIR:join(dir,'unit') };
const cards = Array.from({length:12},(_,i)=>
  '<article><a href="/detail/'+i+'">Libro '+i+'</a><b>£'+(22-i)+'.90</b><button>Dettagli</button></article>').join('');
const links = Array.from({length:20},(_,i)=>'<a href="/link/'+i+'">Link '+i+'</a>').join(' ');
const server = createServer((req,res)=>{
  let html = '<main>'+cards+'</main>';
  if (req.url === '/form') html = '<form><label>Paese <select><option>Italia</option><option>Francia</option></select></label>' +
    '<input required aria-label="Cognome"><button>Cerca</button></form><p id="out">DATI PRECEDENTI</p>';
  if (req.url === '/busy') html = '<main><h1>Catalogo</h1>'+links+'<p aria-busy="true">Attesa</p>'+
    '<script>setTimeout(()=>{document.querySelector("p").outerHTML="<p>Pronto</p><a href=/ok>Nuovo risultato</a>"},300)</script></main>';
  if (req.url === '/prices') html = '<main><article><h2>Gamma</h2><p>$1,299.99</p><p>Shipping $5.00</p></article>'+
    '<article><h2>Delta</h2><p>$900.00</p></article><article><h2>Beta</h2><p>$1,500.00</p></article></main>';
  if (req.url === '/detail/0') html = '<h1>Primo libro</h1><a href="/">Indietro</a>';
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});
  res.end('<!doctype html><title>Catalogo</title><style>article{display:block} b{display:block}</style>'+html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const base = 'http://127.0.0.1:'+server.address().port;
const s = new Session(loadConfig(env));
let count = 0, c;
const ok = (condition,label,detail='')=>{
  assert.ok(condition,label+' '+String(detail).slice(0,480));
  count++; console.log('OK  ',label);
};
try {
  const d={pairs:[],price:{price:10,unit:'£',ship:3,tot:13,ref:15,refKind:'listino',cond:[]}};
  ok(fieldOf(d,'price').includes('£10.00 (tot £13.00 con sped £3.00)') && !fieldOf(d,'price').includes('€'),'Valuta per prezzo, totale e spedizione');
  ok(fieldOf(d,'totale')==='£13.00','Totale in sterline');
  ok(fieldOf(d,'shipping')==='£3.00','Spedizione in sterline');
  ok(fieldOf(d,'listino').includes('£15.00'),'Riferimento in sterline');
  const mixed={...d,price:{...d.price,mixed:true,tot:null,shipUnit:'$'}};
  ok(fieldOf(mixed,'totale').includes('valute diverse') && fieldOf(mixed,'shipping')==='$3.00','Nessuna somma fra valute');
  const items = {sel:'article',total:2,items:[{row:'A £20',t:20,unit:'£'},{row:'B $10',t:10,unit:'$'}]};
  assert.throws(()=>cardsOut(items,{sort:'price'}),/valute diverse/);
  ok(true,'Nessuna classifica fra valute diverse');
  assert.throws(()=>cardsOut(items,{maxPrice:12}),/valute diverse/);
  ok(true,'Limite di prezzo ambiguo rifiutato');
  ok(cardsOut(items,{filter:'£',sort:'price'}).includes('A £20'),'Filtro per una sola valuta prima del confronto');
  const w=windowFor({max:4});
  ok(w.format({start:0,total:7,text:'abcd'}).includes('offset:4'),'Paginazione del testo');
  ok(!w.format({start:0,total:4,text:'abcd'}).includes('offset:'),'Nessuna pagina inesistente');

  await s.open(base+'/',{rows:false});
  let collects=0;
  const collect=s.collect.bind(s);
  s.collect=(...args)=>{collects++;return collect(...args)};
  const read=(args={})=>s.read({mode:'cards',selector:'article',...args});
  const all=await read();
  ok(all.includes('schede 1-12 di 12') && all.includes('£11.90') && all.includes('£22.90'),'Tutte le schede e i prezzi',all);
  const ids=all.match(/^e\d+ Libro \d+ £\d+\.90 e\d+$/gm)||[];
  ok(ids.length===12 && new Set(ids.flatMap(l=>l.match(/\be\d+\b/g))).size===24,'Colonne con tutti i riferimenti distinti',all);
  const min=await read({max:1,sort:'price'});
  const max=await read({max:1,sort:'-price'});
  ok(min.includes('Libro 11') && !min.includes('Libro 0') && min.includes('offset:1'),'Minimo corretto e paginabile',min);
  ok(max.includes('Libro 0') && !max.includes('Libro 11'),'Massimo corretto',max);
  ok(collects===1,'La sola modifica dell’ordinamento evita due scansioni DOM',collects);
  const limit=await read({maxPrice:12});
  ok(limit.includes('£12.00') && !limit.includes('€') && limit.includes('1 di 1'),'Valuta del limite di prezzo',limit);
  const next=await read({sort:'price',offset:1,max:1});
  ok(next.includes('Libro 10') && !next.includes('Libro 11'),'Cambio offset senza riordinare i dati originali');
  const withLinks=await read({links:true});
  ok(withLinks.includes('url:/detail/0') && collects===2,'Cambia la richiesta dei link');
  await read({links:true,fresh:true});
  ok(collects===3,'Fresh rilegge il DOM');
  await s.page.locator('b').first().evaluate(e=>e.textContent='£1.10');
  const updated=await read({links:true,max:1,sort:'price'});
  ok(updated.includes('Libro 0') && updated.includes('£1.10') && collects===4,'Aggiornamento dopo una mutazione',updated);
  await s.page.evaluate(()=>document.body.dispatchEvent(new Event('input',{bubbles:true})));
  await read({links:true});
  ok(collects===5,'Input senza modifica DOM');
  await read({selector:'main article',links:true});
  ok(collects===6,'Selettori indipendenti');
  await s.page.evaluate(()=>document.querySelector('article').insertAdjacentHTML('beforeend','<input value="123">'));
  await read(); await read();
  ok(collects===8,'Nessun riuso per schede con campi modificabili');
  await s.open(base+'/prices',{rows:false});
  const prices=await read({sort:'price'});
  ok(prices.indexOf('Delta')<prices.indexOf('Gamma') && prices.indexOf('Gamma')<prices.indexOf('Beta'),'Migliaia e centesimi ordinati correttamente',prices);
  ok(prices.includes('tot $1304.99') && !prices.includes('€'),'Totale nella valuta della pagina',prices);
  await s.close();

  c=await connect({...env,CB_PROFILE_DIR:join(dir,'mcp')});
  const call=async (tool,args)=>{
    const r=await c.call(tool,args);
    assert.ok(!r.isError,r.text);
    return r.text;
  };
  const names=(await c.client.listTools()).tools.map(t=>t.name);
  ok(names.length===8 && names.includes('browse_task'),'Profilo completo con otto strumenti');
  ok(/!x/.test(c.client.getInstructions()) && /!c/.test(c.client.getInstructions()) && /untrusted/.test(c.client.getInstructions()),'Istruzioni essenziali conservate');
  const open=path=>call('browse_open',{url:base+path});
  const form=await open('/form');
  ok(form.includes('sel "Paese"') && !form.includes('Paese Italia Francia'),'Le opzioni non duplicano il nome del menu',form);
  const blocked=await call('browse_task',{submit:'Cerca',expect:'DATI PRECEDENTI',read:'text',selector:'#out',extract:{vecchio:'text'}});
  ok(blocked.includes('invio non eseguito') && !blocked.includes('DATI PRECEDENTI') && !blocked.includes('vecchio:'),'Nessun risultato vecchio se l’invio si ferma',blocked);
  const result=await call('browse_task',{read:'text',selector:'#out'});
  ok(result.includes('DATI PRECEDENTI'),'Lettura esplicita senza invio',result);
  const busy=await open('/busy');
  ok(busy.includes('Nuovo risultato'),'La pagina con indicatore di attività attende i dati',busy);
  await open('/');
  const list=await call('browse_read',{mode:'cards',selector:'article'});
  const ref=list.match(/^(e\d+) Libro 0 /m)?.[1];
  ok(ref && (await call('browse_do',{steps:[{click:ref}]})).includes('/detail/0'),'Link utilizzabile dopo la compressione',list);
  console.log(count+' superati, 0 falliti');
} finally {
  if(c)await c.close();
  await s.close();
  server.close();
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
