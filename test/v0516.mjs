// Conta richieste HTTP reali sul loopback. Nessun servizio esterno.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TEST_ENV, connect } from './mcp-client.mjs';
import { Session, loadConfig } from '../extension/server/lib/session.js';

const hits = new Map();
const server = createServer((req, res) => {
  const name = new URL(req.url, 'http://localhost').pathname;
  const n = (hits.get(name) || 0) + 1;
  hits.set(name, n);
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public' });
  let html = '<title>Elenco ufficiale</title><h1>Elenco</h1><input aria-label="Nota">' +
    '<table id="uno"><tr><th>Nome</th></tr><tr><td>Prima ' + n + '</td></tr></table>' +
    '<table id="due"><tr><th>Nome</th></tr><tr><td>Seconda ' + n + '</td></tr></table>';
  if (name === '/lungo' || name === '/enorme') {
    html = '<main>INIZIO ' + n + '<br>' + 'Riga di prova<br>'.repeat(name === '/lungo' ? 27000 : 45000) + 'FINE ' + n + '</main>';
  }
  if (name === '/date') html += '<time datetime="2026-03-15">15 marzo 2026</time>';
  if (name === '/relativa') html += '<time datetime="2026-03-15">ieri</time>';
  if (name === '/cards') html = '<style>img{width:26px;height:26px}</style>' +
    [1,2,3].map(i => '<article><a href="/p'+i+'"><img alt="Foto"></a><a href="/p'+i+'">Libro '+i+
      '</a><div>£1'+i+'.99</div><button>Aggiungi</button><a href="/altro'+i+'"><img alt="Altra foto"></a></article>').join('');
  res.end('<!doctype html>' + html);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port;
const env = { ...TEST_ENV, CB_MODE:'launch', CB_ALLOWED_DOMAINS:'127.0.0.1', CB_HUMAN_WAIT:'0',
  CB_PROFILE_DIR:mkdtempSync(join(tmpdir(), 'colibri-516-')) };
const s = new Session(loadConfig(env));
let count = 0;
const ok = (value,msg,detail='') => {
  assert.ok(value,msg + ' ' + String(detail).slice(0,400));
  console.log('OK  ',msg);
  count++;
};
const table = (name,selector,extra={}) => s.read({url:base+name,mode:'table',selector,...extra});
const open = name => s.open(base+name,{rows:false});
try {
  const header = await open('/tabelle');
  ok(header.includes('Elenco ufficiale') && !header.includes('h1: Elenco'),'Titolo senza ripetere h1',header);
  ok((await table('/tabelle','#uno')).includes('Prima 1'),'Prima tabella');
  ok((await table('/tabelle','#due')).includes('Seconda 1') && hits.get('/tabelle')===1,'Due selettori, una navigazione');
  ok((await s.read({url:base+'/tabelle',selector:'h1'})).includes('Elenco') && hits.get('/tabelle')===1,'Anche il testo riusa il documento');
  ok((await table('/tabelle','#uno',{fresh:true})).includes('Prima 2'),'Fresh salta la scheda aperta e la cache');
  ok((await table('/tabelle','#due')).includes('Seconda 3'),'Fresh invalida gli altri selettori');
  await open('/tabelle');
  ok((await table('/tabelle','#uno')).includes('Prima 4'),'Riapertura senza risposte obsolete');

  await open('/modifica');
  await s.page.evaluate(()=>{ document.querySelector('td').textContent='Valore locale'; });
  ok((await table('/modifica','#uno')).includes('Prima 2'),'Modifica DOM esclude il riuso');
  ok(await s.page.locator('td').first().innerText()==='Valore locale','Scheda attiva invariata');
  await open('/input');
  await s.page.locator('input').fill('locale');
  ok((await table('/input','#due')).includes('Seconda 2'),'Input senza mutazione DOM esclude il riuso');
  await open('/scaduta');
  s.opened.at-=31000;
  ok((await table('/scaduta','#uno')).includes('Prima 2'),'Scadenza del riuso breve');
  await open('/hash#a');
  ok((await table('/hash#b','#uno')).includes('Prima 2'),'Nessun riuso fra viste diverse');
  await open('/date');
  const date = await s.read({url:base+'/date',selector:'body'});
  ok(date.includes('15 marzo 2026') && hits.get('/date')===1,'Una data già leggibile non causa una navigazione');
  await open('/relativa');
  const relative = await s.read({url:base+'/relativa',selector:'body'});
  ok(relative.includes('2026-03-15') && hits.get('/relativa')===2,'Integra una data relativa in background');

  const long = {url:base+'/lungo',selector:'body'};
  const [a,b,c] = await Promise.all([
    s.read({...long,filter:'INIZIO'}),s.read({...long,filter:'FINE'}),s.read({...long,offset:95000,max:100})
  ]);
  ok(a.includes('INIZIO 1') && !a.includes('FINE') && b.includes('FINE 1') && !b.includes('INIZIO') && c.includes('offset:95100'),'Filtri simultanei indipendenti');
  ok(hits.get('/lungo')===1 && s.pendingReads.size===0,'Tre letture simultanee, una richiesta HTTP');
  const next=await s.read({...long,filter:'FINE'});
  ok(next.includes('dalla cache') && next.includes('FINE 1') && hits.get('/lungo')===1,'Testo esteso disponibile per il filtro successivo');

  const large = {url:base+'/enorme',selector:'body'};
  const [first,last] = await Promise.all([s.read({...large,max:50}),s.read({...large,filter:'FINE'})]);
  ok(first.includes('INIZIO 1') && last.includes('FINE 2') && hits.get('/enorme')===2,'Oltre il limite, seconda finestra per un filtro diverso',last);
  ok((await s.read({...large,filter:'FINE'})).includes('dalla cache'),'La finestra parziale filtrata resta riusabile');
  const failed=await Promise.allSettled([table('/errore','#assente'),table('/errore','#assente')]);
  ok(failed.every(x=>x.status==='rejected') && hits.get('/errore')===1 && !s.pendingReads.size,'Errore condiviso e coda liberata');
  ok((await table('/errore','#uno')).includes('Prima 2'),'Una lettura successiva può riuscire');
  await s.close();

  const unit=new Session(loadConfig(env));
  let release;
  const data = text => ({complete:true,start:0,total:text.length,text});
  // 0.5.34: a copy is served only with a valid stamp, taken when its load starts (as a real page load does); no browser here,
  // so the cookie jar is empty. The slow read starts before fresh, so its stamp is older than fresh's epoch.
  unit.ctx = { cookies: async () => [] };
  const lu = unit.checkUrl(long.url, { strip: true });
  const stampNow = () => ({ ...unit.policy.stampFor(lu), ttl: 600000, epochs: { [lu]: unit.policy.epochUrl(lu) }, sites: {} });
  const withStamp = (text, stamp) => Object.defineProperty(data(text), 'stamp', { value: stamp, enumerable: false });
  unit.loadReadData=async (_u,_kind,_sel,_w,fresh) => { const st=stampNow(); return fresh ? withStamp('aggiornato',st) : new Promise(r=>{release=()=>r(withStamp('vecchio',st))}); };
  const stale=unit.readUrl(long);
  const updated=await unit.readUrl({...long,fresh:true});
  release();
  await stale;
  // a later read must come from the fresh copy (a reload would say 'ricaricato'; the late slow answer would say 'vecchio')
  unit.loadReadData=async () => withStamp('ricaricato', stampNow());
  const later=await unit.readUrl(long);
  ok(updated.includes('aggiornato') && later.includes('aggiornato'),'Una risposta lenta non annulla fresh',later);
  const payload='x'.repeat(512*1024);
  for(let i=0;i<20;i++)unit.cacheSet('doc'+i,'body',{text:payload},{}); // 0.5.34: a copy is kept only with a stamp
  ok(unit.cache.size<=16 && !unit.cacheHas('doc0','body') && unit.cacheHas('doc19','body'),'Limite cumulativo della cache testuale');

  const client=await connect({...env,CB_PROFILE_DIR:mkdtempSync(join(tmpdir(),'colibri-516-mcp-'))});
  try {
    await client.call('browse_open',{url:base+'/cards',rows:false});
    const {text}=await client.call('browse_read',{mode:'cards',selector:'article'});
    const row=text.split('\n').find(l=>l.includes('Libro 1')) || '';
    ok((row.match(/\be\d+\b/g)||[]).length===3 && row.includes('£11.99'),'Link immagine duplicato omesso, link distinti e pulsante presenti',text);
    const id=row.match(/\[(e\d+) Libro 1\]/)?.[1];
    ok(id && (await client.call('browse_do',{steps:[{click:id}]})).text.includes('/p1'),'Riferimento del titolo utilizzabile',row);
  } finally {await client.close();}
  console.log(count+' superati, 0 falliti');
} finally {
  await s.close();
  server.close();
}
