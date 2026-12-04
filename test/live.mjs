// Prove su siti reali (rete necessaria, non in CI): npm run test:live
// Flussi ripetuti dell'uso quotidiano: ricerca web, lettura pagina, PDF pubblico, modulo vero con invio,
// sito grande senza falsi blocchi. Le pagine reali cambiano: un errore qui va guardato, non e' per forza un difetto.
import fs from 'node:fs';
import path from 'node:path';
import { connect, TMP } from './mcp-client.mjs';

fs.mkdirSync(TMP, { recursive: true });
const prof = path.join(TMP, 'prof-live');
fs.rmSync(prof, { recursive: true, force: true });
let pass = 0;
let fail = 0;
const log = [];
const ok = (cond, name, detail = '') => {
  if (cond) pass++;
  else fail++;
  log.push(`${cond ? 'OK  ' : 'FAIL'} ${name}${!cond && detail ? '\n      ' + String(detail).replace(/\n/g, '\n      ').slice(0, 1200) : ''}`);
};
const has = (t, s) => t.includes(s);

try {
  await fetch('https://example.com', { signal: AbortSignal.timeout(8000) });
} catch {
  console.log('rete non disponibile: prove live saltate');
  process.exit(0);
}

const c = await connect({ CB_PROFILE_DIR: prof, CB_HUMAN_WAIT: '0' });
const timed = async (name, args) => {
  const r = await c.call(name, args);
  return { ...r, info: `${Math.round(r.ms)} ms, ${r.text.length} caratteri` };
};

// ricerca web (DuckDuckGo HTML)
let r = await timed('browse_search', { query: 'playwright github microsoft', max: 5 });
const n = (r.text.match(/^\d+\. /gm) || []).length;
ok(!r.isError && n >= 3 && has(r.text, 'github.com'), `search reale: ${n} risultati, link reali (${r.info})`, r.text);
ok(!has(r.text, 'duckduckgo.com/l/'), 'search reale: nessun link di reindirizzamento', r.text);

// pagina statica
r = await timed('browse_open', { url: 'https://example.com' });
ok(has(r.text, 'Example Domain'), `example.com aperto (${r.info})`, r.text);

// PDF pubblico
r = await timed('browse_read', { mode: 'pdf', query: 'https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf' });
ok(/dummy pdf/i.test(r.text), `PDF pubblico letto (${r.info})`, r.text);

// modulo reale con invio (httpbin: echo dei dati inviati, nessun effetto)
r = await timed('browse_task', {
  url: 'https://httpbin.org/forms/post',
  params: { 'customer name': 'Mario Rossi', telephone: '3331234567', 'e-mail': 'mario@example.com', size: 'Medium', bacon: true, 'delivery time': '19:30', instructions: 'citofono Rossi' },
  submit: true,
  confirm: true,
  expect: 'Mario Rossi',
  view: 'none',
});
ok(/parametri: 7\/7/.test(r.text) && !r.isError, `httpbin: 7/7 campi (${r.info})`, r.text);
ok(/"custname": "Mario Rossi"/.test(r.text) || /atteso.*trovato|trovato/i.test(r.text) || has(r.text, 'Mario Rossi'), 'httpbin: invio verificato dalla risposta del server', r.text);

// ripresa di un blocco interrotto sullo stesso modulo reale: errore a meta', invio bloccato, poi confermato
await timed('browse_open', { url: 'https://httpbin.org/forms/post', rows: false });
r = await timed('browse_do', {
  steps: [{ fill: 'Customer name', text: 'Luigi Verdi' }, { fill: 'Codice fiscale', text: 'X' }, { fill: 'Telephone', text: '3337654321' }, { click: 'Submit order' }, { find: 'Luigi Verdi' }],
  view: 'none',
});
ok(/^ok 1\/5/.test(r.text) && /3 passi successivi salvati/.test(r.text), `httpbin: errore al passo 2, 3 passi salvati (${r.info})`, r.text);
r = await timed('browse_do', { steps: [{ fill: 'Delivery instructions', text: 'ripresa' }], resume: true, view: 'none' });
ok(/^ok 2\/4/.test(r.text) && /BLOCCATO/.test(r.text) && /1 passo successivo salvato/.test(r.text), `httpbin: resume compila e si ferma sull'invio (${r.info})`, r.text);
r = await timed('browse_do', { steps: [{ click: 'Submit order', confirm: true }], resume: true, view: 'none' });
ok(/^ok 2\/2/.test(r.text) && has(r.text, 'Luigi Verdi'), `httpbin: resume con confirm invia e legge la risposta (${r.info})`, r.text);
r = await timed('browse_read', { mode: 'find', query: '3337654321' });
ok(has(r.text, '3337654321') && !/"custtel": ""/.test(r.text), 'httpbin: il server ha ricevuto anche il passo ripreso (telefono)', r.text);

// sito grande: nessun falso blocco anti-bot
r = await timed('browse_open', { url: 'https://it.wikipedia.org/wiki/Trochilidae' });
ok(!/verifica|captcha|cloudflare/i.test(r.text.split('\n').slice(0, 3).join(' ')) && /Trochilidae|colibr/i.test(r.text), `Wikipedia: nessun falso blocco (${r.info})`, r.text.slice(0, 400));
r = await timed('browse_read', { mode: 'find', query: 'becco', max: 3 });
ok(!r.isError && has(r.text.toLowerCase(), 'becco'), `Wikipedia: find nel testo (${r.info})`, r.text);

// area "trascina qui" con input file nascosto (nessun file viene caricato)
r = await timed('browse_open', { url: 'https://www.imgto3d.ai/' });
ok(/e\d+ file "[^"]*(carica|upload|drag|trascina)/i.test(r.text), `IMGto3D: area di caricamento con ref (${r.info})`, r.text.slice(0, 600));

await c.close();
console.log(log.join('\n'));
console.log(`\nlive: ${pass} ok, ${fail} falliti`);
process.exit(fail ? 1 : 0);
