// Novita' 0.5.13: un blocco interrotto (errore, azione !c bloccata, verifica) salva i passi rimasti;
// browse_do {resume:true} li riprende senza che il modello li riscriva.
import fs from 'node:fs';
import path from 'node:path';
import { connect, TMP } from './mcp-client.mjs';
import { serve } from './server.mjs';

fs.mkdirSync(TMP, { recursive: true });
const root = path.join(TMP, 'v0513');
fs.rmSync(root, { recursive: true, force: true });
fs.mkdirSync(root, { recursive: true });
const srv = await serve();
const base = 'http://127.0.0.1:' + srv.address().port;
let pass = 0;
let fail = 0;
const log = [];
const ok = (cond, name, detail = '') => {
  if (cond) pass++;
  else fail++;
  log.push(`${cond ? 'OK  ' : 'FAIL'} ${name}${!cond && detail ? '\n      ' + String(detail).replace(/\n/g, '\n      ').slice(0, 1800) : ''}`);
};

const c = await connect({ CB_PROFILE_DIR: path.join(root, 'prof'), CB_HUMAN_WAIT: '0' });
const doo = async (a) => {
  const r = await c.call('browse_do', { view: 'none', ...a });
  return r.text;
};

// 0. lo schema mostrato al modello espone resume
const tools = await c.client.listTools();
const bd = tools.tools.find((t) => t.name === 'browse_do');
ok(!!(bd && bd.inputSchema && bd.inputSchema.properties && bd.inputSchema.properties.resume), 'browse_do espone il parametro resume', JSON.stringify(bd && bd.inputSchema));

// 1. senza blocco interrotto: resume da' un errore chiaro
await c.call('browse_open', { url: base + '/resume513.html' });
let r = await doo({ steps: [], resume: true });
ok(/nessun blocco interrotto/.test(r), 'resume senza blocco interrotto: errore chiaro', r);

// 2. errore al passo 2: si fermano, e i 4 passi dopo restano salvati
const plan = [{ fill: 'Nome', text: 'Ada' }, { fill: 'Codice fiscale', text: 'X' }, { fill: 'Comune', text: 'Ischia' }, { click: 'Invia domanda' }, { find: 'domanda inviata' }];
r = await doo({ steps: plan });
ok(/^ok 1\/5/.test(r) && /3 passi successivi salvati/.test(r) && /resume:true/.test(r), 'errore al passo 2: 3 passi successivi salvati', r);

// 3. resume con il passo corretto: esegue Cognome, Comune, poi si ferma sull'invio (!c, nessun confirm ereditato)
r = await doo({ steps: [{ fill: 'Cognome', text: 'Lovelace' }], resume: true });
ok(/ripresa: 3 passi salvati/.test(r), 'resume annuncia i passi ripresi', r);
ok(/^ok 2\/4/.test(r) && /BLOCCATO/.test(r) && /1 passo successivo salvato/.test(r), 'resume: compila e si ferma sull\'invio non confermato', r);
r = (await c.call('browse_view', { filter: 'Cognome|Comune' })).text;
ok(/Lovelace/.test(r) && /Ischia/.test(r), 'i campi ripresi sono compilati', r);

// 4. resume con lo stesso passo confermato: invia e poi esegue il find salvato
r = await doo({ steps: [{ click: 'Invia domanda', confirm: true }], resume: true });
ok(/^ok 2\/2/.test(r) && /domanda inviata: Ada,Lovelace,Ischia/.test(r), 'resume con confirm: invio e lettura salvata eseguiti', r);

// 5. un piano si usa una volta sola
r = await doo({ steps: [], resume: true });
ok(/nessun blocco interrotto/.test(r), 'dopo un blocco completato non resta niente da riprendere', r);

// 6. resume senza passi ripete il passo fermo cosi' com'era (qui fallisce di nuovo e il piano resta)
await c.call('browse_open', { url: base + '/resume513.html' });
r = await doo({ steps: [{ fill: 'Inesistente', text: 'X' }, { fill: 'Nome', text: 'Bea' }] });
ok(/^ok 0\/2/.test(r) && /1 passo successivo salvato/.test(r), 'errore al primo passo: 1 passo salvato', r);
r = await doo({ steps: [], resume: true });
ok(/^ok 0\/2/.test(r) && /1 passo successivo salvato/.test(r), 'resume senza passi ripete il passo fermo e risalva il resto', r);

// 7. browse_open su un'altra pagina scarta il blocco interrotto
await c.call('browse_open', { url: base + '/resume513.html' });
r = await doo({ steps: [], resume: true });
ok(/nessun blocco interrotto/.test(r), 'browse_open scarta il blocco interrotto', r);

// 8. blocco completato senza errori: niente salvato
r = await doo({ steps: [{ fill: 'Nome', text: 'Cleo' }] });
ok(/^ok 1\/1/.test(r) && !/salvat/.test(r), 'blocco riuscito: nessun passo salvato', r);

await c.close();
srv.close();
console.log(log.join('\n'));
console.log(`\nv0513: ${pass} ok, ${fail} falliti`);
process.exit(fail ? 1 : 0);
