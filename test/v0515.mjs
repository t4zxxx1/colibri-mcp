// Regressioni su letture via URL, filtri, menu sostituiti e diff delle schede.
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { connect, TMP } from './mcp-client.mjs';
import { serve } from './server.mjs';
import { normalizeSteps } from '../extension/server/lib/steps.js';
import { Session } from '../extension/server/lib/session.js';
import { windowFor } from '../extension/server/lib/reading.js';

mkdirSync(TMP, { recursive: true });
const dir = mkdtempSync(join(TMP, 'v0515-'));
const srv = await serve();
const url = 'http://127.0.0.1:' + srv.address().port + '/v0515.html#';
let pass = 0;
const ok = (cond, msg, detail = '') => {
  assert.ok(cond, msg + '\n' + detail.slice(0, 1000));
  pass++;
  console.log('OK   ' + msg);
};
let c;
try {
  const [fill, type, scroll, literal] = normalizeSteps([
    { type: 'fill', name: 'e16', text: 'FIAT' }, { type: 'type', name: 'Make', text: 'Fiat' },
    { name: 'scroll:bottom' }, { name: 'scroll:bottom', role: 'button' }
  ]);
  ok(fill.fill === 'e16' && type.type === 'Make' && !fill.type, 'Aliasing di fill e type');
  ok(scroll.scroll === 'bottom' && literal.click.name === 'scroll:bottom', 'Scroll abbreviato e pulsante omonimo');
  const w = windowFor({ offset: 80000, max: 5 }, true);
  ok(!w.covers({ text:'a'.repeat(80000), start:0, total:90000 }), 'Mai usare la fine di una finestra come fine documento');
  // Esercita la scadenza senza rallentare la suite di 90 secondi.
  const partial = await Session.prototype.scrollAll({evaluate: async () => ({h: 1900, n: 40})}, Date.now());
  ok(partial.partial && /elenco parziale/.test(partial.note) && !/fino in fondo/.test(partial.note), 'Limite di tempo distinto da elenco completo');
  c = await connect({ CB_PROFILE_DIR:join(dir, 'profile'), CB_MODE:'launch', CB_HUMAN_WAIT:'0' });
  const call = async (tool, args) => {
    const r = await c.call(tool, args);
    assert.ok(!r.isError, r.text);
    return r.text;
  };
  const read = args => call('browse_read', args);
  const open = name => call('browse_open', { url:url + name, rows:false });
  const task = args => call('browse_task', args);
  const run = steps => call('browse_do', { steps });
  let r = await read({url:url+'/a'});
  ok(r.includes('ALFA'), 'Prima vista', r);
  r = await read({url:url+'/b'});
  ok(r.includes('BETA') && !r.includes('ALFA'), 'Cache distinta per frammento', r);
  ok((await read({url:url+'/b'})).includes('dalla cache'), 'Riuso della stessa vista');
  await read({url:url+'/b',selector:'main',fresh:true});
  ok(!(await read({url:url+'/b'})).includes('dalla cache'), 'Fresh invalida anche altre rappresentazioni');

  r = await read({url:url+'/b',filter:'BETA'});
  ok(r.includes('dalla cache') && r.includes('1 di 1'), 'Una lettura completa si riusa anche per un nuovo filtro', r);
  const tab = { url:url+'table', mode:'table' };
  r = await read({ ...tab, selector:'#small' });
  ok(r.includes('Solo qui'), 'Selettore di tabella con url', r);
  r = await read({ ...tab, max:1 });
  ok(r.includes('di 5100') && !r.includes('Solo qui'), 'Totale reale oltre 400 e chiave per selettore', r);
  r = await read({ ...tab, offset:399, max:3 });
  ok(r.includes('dato_400') && r.includes('dato_402') && r.includes('offset:402'), 'Pagina a cavallo della finestra di cache', r);
  r = await read({ ...tab, filter:'dato_5100' });
  ok(r.includes('Nome\tCodice\nRiga 5100\tdato_5100'), 'Filtro prima del taglio delle righe', r);
  r = await read({ ...tab, filter:'dato_5', offset:1, max:2 });
  ok(r.includes('dato_50\n') && r.includes('dato_51') && r.includes('offset:3'), 'Paginazione dopo filtro su tabella estesa', r);
  await open('table');
  r = await read({ mode:'table', filter:'dato_5100' });
  ok(r.includes('Riga 5100\tdato_5100'), 'Oltre 5000 righe anche nella scheda aperta', r);
  await read({ url:url+'long', max:100 });
  r = await read({ url:url+'long', offset:102000 });
  ok(r.includes('Ultimo paragrafo'), 'Finestra del testo oltre 80k', r);
  r = await read({ url:url+'long', filter:'Ultimo paragrafo' });
  ok(r.includes('1 di 1') && r.includes('Ultimo paragrafo'), 'Filtra anche il testo oltre 80k', r);
  const list = { url:url+'list', selector:'.item', max:400 };
  r = await read(list);
  const offset = Number(r.match(/offset:(\d+)/)?.[1]);
  ok(offset && r.includes('Voce 80 '), 'Anteprima con ultime tre righe e offset', r);
  r = await read({ ...list, offset });
  ok(r.includes('dalla cache') && !r.includes('omesse') && !r.includes('Voce 80 '), 'Pagina successiva sulle righe reali', r);
  r = await read({ ...list, filter:'Voce', max:40, offset:1 });
  ok(r.includes('Voce 2 ') && !r.includes('Voce 1 ') && r.includes('offset:2'), 'Offset delle righe filtrate', r);
  r = await read({ url:url+'prices', mode:'cards', selector:'article', sort:'price', max:1 });
  ok(r.includes('1-1 di 301') && r.includes('Prodotto 301') && !r.includes('90,00'), 'Minimo oltre la scheda 300', r);
  await open('replace');
  r = await run([{select:'Make',option:'Fiat'}, {select:'Year',option:'2015'}, {read:'text',selector:'#out'}]);
  ok(r.includes('ok 3/3') && r.includes('Anno scelto 2015'), 'Ritrova il menu sostituito durante l’attesa', r);
  await open('/a');
  await open('replace');
  r = await task({params:{Make:'Fiat',Year:'2015'},read:'text',selector:'#out'});
  ok(r.includes('2/2 impostati') && r.includes('Anno scelto 2015'), 'Menu ricreato durante browse_task', r);
  await open('combo');
  r = await run([{type:'Marca',text:'Fiat'},{pick:'Fiat'},{read:'text',selector:'#out'}]);
  ok(r.includes('Scelta right') && !r.includes('Scelta wrong'), 'pick sceglie la lista associata al campo', r);
  await open('/a');
  await open('combo');
  r = await task({params:{Marca:'Fiat'}, read:'text', selector:'#out'});
  ok(r.includes('Scelta right') && !r.includes('Scelta wrong'), 'browse_task sceglie la lista corretta', r);
  await open('cards');
  const opts = {read:'cards', selector:'article', sort:'price', max:1};
  r = await run([{click:'Cerca'}, opts]);
  ok(r.includes('Offerta 5') && !r.includes('Offerta 1') && !r.includes('40,00'), 'Il diff rispetta la selezione', r);
  ok(r.includes('Ultimi posti disponibili') && r.includes('Altri orari'), 'Avvisi e pulsanti esterni preservati', r);
  r = await task({ ...opts, filter:'Offerta', maxPrice:25, sort:'-price' });
  ok(r.includes('Offerta 4') && !r.includes('Offerta 5') && /filtrate da 5/.test(r), 'Opzioni di lettura in browse_task', r);
  console.log('\n'+pass+' superati, 0 falliti');
} finally {
  if (c) await c.close();
  srv.close();
}
