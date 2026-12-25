// Novita' 0.5.14 (dalla prova con un modello vero): etichette accanto ai campi, gruppi di caselle e menu multipli in
// browse_task, date nel formato del campo, calendari chiusi, campi che compaiono dopo (Citta' dopo Stato), Invio nei
// moduli !c senza invio, pick che scrive da solo, link doppi verso la stessa pagina, letture con selettore CSS.
import fs from 'node:fs';
import path from 'node:path';
import { connect, TMP } from './mcp-client.mjs';
import { serve } from './server.mjs';

fs.mkdirSync(TMP, { recursive: true });
const root = path.join(TMP, 'v0514');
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
const url = base + '/v0514.html';

// 1. etichette visive: colonna a sinistra del campo; con due campi nella stessa riga vince il segnaposto
let r = await c.call('browse_open', { url });
ok(/text "Email \(name@example\.com\)"/.test(r.text), 'campo senza <label for>: nome dalla colonna accanto (+ segnaposto)', r.text);
ok(/text "Date of Birth" ="06 Dec 2026"/.test(r.text), 'calendario: nome dalla colonna accanto e valore attuale', r.text);
ok(/text "First Name"/.test(r.text) && /text "Last Name"/.test(r.text), 'due campi nella stessa riga: segnaposto, non l\'etichetta comune', r.text);
ok(/combo "State and City \(Select State\)"/.test(r.text), 'combobox tipo react-select: etichetta + segnaposto disegnato', r.text);

// 2. browse_task: tutto il modulo in una chiamata
r = await c.call('browse_task', {
  params: { 'First Name': 'Mario', 'Last Name': 'Rossi', Email: 'mario@example.com', 'Date of Birth': '15 March 1990', Hobbies: 'Sports, Music', Languages: 'Italian, French', State: 'NCR', City: 'Delhi' },
  submit: true, confirm: true, read: 'table',
});
ok(/parametri: 8\/8 impostati/.test(r.text) && /inviato/.test(r.text), 'browse_task: 8 parametri su 8 e invio', r.text);
ok(/Date of Birth\t15 Mar 1990/.test(r.text), 'data scritta nel formato del campo ("15 Mar 1990") e calendario chiuso', r.text);
ok(/Hobbies\tSports, Music/.test(r.text), 'gruppo di caselle da un elenco "Sports, Music"', r.text);
ok(/Languages\tItalian, French/.test(r.text), 'menu a scelta multipla da un elenco', r.text);
ok(/State and City\tNCR Delhi/.test(r.text) && /comparso dopo/.test(r.text), 'Citta\' compare dopo lo Stato e viene compilata', r.text);

// 3. Invio in un modulo !c: il tasto arriva al campo, il modulo non parte
await c.call('browse_open', { url });
r = await c.call('browse_do', { steps: [{ fill: 'Email', text: 'a@b.it' }, { press: 'Enter', target: 'Email' }, { read: 'text', selector: '#out' }] });
ok(/ok 3\/3/.test(r.text) && /invio del modulo soppresso/.test(r.text) && !/Thanks/.test(r.text), 'Invio in modulo !c: niente invio, i passi continuano', r.text);
r = await c.call('browse_do', { steps: [{ press: 'Enter', target: 'Email', confirm: true }, { find: 'Thanks' }] });
ok(/Thanks for submitting/.test(r.text), 'Invio con confirm:true invia il modulo', r.text);

// 4. pick senza "type": scrive il testo nel campo indicato e sceglie il suggerimento
await c.call('browse_open', { url });
r = await c.call('browse_do', { steps: [{ pick: 'Haryana', target: 'State and City (Select State)' }] });
ok(/ok 1\/1/.test(r.text), 'pick con target: digita e sceglie', r.text);
r = await c.call('browse_view', {});
ok(/="Haryana"/.test(r.text) && /Select City/.test(r.text), 'valore del widget letto dal div del valore scelto', r.text);

// 5. stesso link ripetuto (immagine e titolo): niente "ambiguo"
r = await c.call('browse_do', { steps: [{ click: 'Libro Uno' }] });
ok(/ok 1\/1/.test(r.text) && !/ambiguo/.test(r.text), 'due link con la stessa destinazione: si usa il primo', r.text);

// 6. lettura con selettore CSS su piu' elementi: conteggio e una riga per elemento
r = await c.call('browse_read', { selector: '.q .a' });
ok(/^5 elementi\n1\. Ada\n2\. Bruno/.test(r.text), 'selettore con piu\' corrispondenze: conteggio + righe', r.text);
r = await c.call('browse_read', { mode: 'fields' });
ok(/campi \(\d+\):/.test(r.text) && /Email/.test(r.text), 'read fields senza query: campi con i valori', r.text);

r = await c.call('browse_read', { url, selector: '.q .a' });
ok(/5 elementi\n1\. Ada/.test(r.text), 'selettore anche con url (scheda di sfondo, una sola chiamata)', r.text);

r = await c.call('browse_read', { mode: 'find', query: 'Total' });
ok(/Population \(2026\) › • Total \| 905,050/.test(r.text), 'find: etichetta corta con il valore dopo e l\'intestazione del gruppo', r.text);

// 7. confirm scritto come testo e sulla chiamata: vale per i passi inviati, ma non rende "inviante" un Invio
await c.call('browse_open', { url });
r = await c.call('browse_do', { steps: [{ fill: 'Email', text: 'x@y.it' }, { press: 'Enter', target: 'Email' }, { read: 'text', selector: '#out' }], confirm: 'true' });
ok(/ok 3\/3/.test(r.text) && /invio del modulo soppresso/.test(r.text), 'confirm sulla chiamata non vale per Invio', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Submit' }, { find: 'Thanks' }], confirm: 'true' });
ok(/ok 2\/2/.test(r.text) && /Thanks for submitting/.test(r.text), 'confirm:"true" sulla chiamata vale per il clic di invio', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Submit' }] });
ok(/BLOCCATO !c/.test(r.text), 'senza confirm l\'invio resta bloccato', r.text);

// 8. errore senza effetti: niente pagina intera, solo intestazione e conteggi
r = await c.call('browse_do', { steps: [{ click: 'Pulsante inesistente xyz' }] });
ok(/errore/.test(r.text) && r.text.length < 1500, 'errore senza effetti: risposta breve', r.text);

// 9. modulo a tabella (dalla prova sui siti mai visti): testo dell'opzione DOPO la casella, calendario che legge solo
// i tasti, testo fuori dal contenuto principale cercato con find su url, describe senza ref
const url2 = base + '/v0514b.html';
r = await c.call('browse_open', { url: url2 });
ok(/chk "Checkbox 1" \[ \]/.test(r.text) && /chk "Checkbox 2" \[x\]/.test(r.text) && /chk "Checkbox 3" \[ \]/.test(r.text), 'casella senza label: nome dal testo che la segue', r.text);
ok(/rad "Radio 2" \[x\]/.test(r.text) && /rad "Radio 3" \[ \]/.test(r.text) && !/Checkbox Items" \[/.test(r.text), 'radio senza label: nome dal testo che la segue, non dall\'etichetta del gruppo', r.text);
r = await c.call('browse_task', { params: { Username: 'mario', 'Checkbox Items': 'Checkbox 1, Checkbox 3', 'Radio Items': 'Radio 3', Date: '03/15/2026' }, submit: true, confirm: true, read: 'text' });
ok(/username=mario&checkboxes%5B%5D=cb1&checkboxes%5B%5D=cb3&radioval=rd3&when=03%2F15%2F2026/.test(r.text), 'browse_task: gruppo di caselle, radio e data del calendario a tasti inviati giusti', r.text);
await c.call('browse_open', { url: url2, rows: false });
r = await c.call('browse_do', { steps: [{ fill: 'Date', text: '04/20/2026' }, { click: 'submit' }, { find: 'Submitted' }], confirm: true });
ok(/when=04%2F20%2F2026/.test(r.text), 'fill su calendario che legge solo i tasti: la data resta dopo la chiusura', r.text);
r = await c.call('browse_read', { mode: 'describe' });
ok(/Username/.test(r.text) && /Date/.test(r.text), 'describe senza ref: campi del modulo', r.text);
r = await c.call('browse_read', { url: url2, mode: 'find', query: 'Download Strumento' });
ok(/Download Strumento 9\.4\.1/.test(r.text), 'find con url: cerca anche nell\'intestazione della pagina', r.text);

// 10. dalla seconda prova cieca: banner che copre la pagina, URL dopo l'invio, lista multipla che reagisce solo ai clic,
// browse_task sulla pagina gia' aperta
const url3 = base + '/v0514c.html';
await c.call('browse_open', { url: url3 });
r = await c.call('browse_do', { steps: [{ click: 'Mostra informativa' }] });
ok(/elementi ora coperti da un banner o overlay/.test(r.text) && !/~ e\d+ "Link due" cop/.test(r.text) && !/We use cookies/.test(r.text), 'banner sopra la pagina: una riga riassuntiva, senza il testo dei cookie', r.text);
await c.call('browse_do', { steps: [{ click: 'Allow all' }] });
r = await c.call('browse_do', { steps: [{ select: 'Stati', option: 'Ohio, Texas' }, { find: 'Clicked' }] });
ok(/Clicked: Ohio,Texas/.test(r.text), 'lista multipla: elenco in una stringa, scelto con clic veri (la pagina reagisce)', r.text);
await c.call('browse_do', { steps: [{ fill: 'Nome', text: 'Mario Rossi' }] });
r = await c.call('browse_task', { url: url3, params: { Indirizzo: 'Via Toledo 1, Napoli' } });
ok(/non ricaricata/.test(r.text), 'browse_task con l\'URL della pagina aperta: niente ricarica', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Invia ordine' }], confirm: true });
ok(/pagina cambiata/.test(r.text) && /\?nome_completo_del_cliente=Mario\+Rossi&indirizzo_di_consegna_completo=Via\+Toledo/.test(r.text) && /stati=Ohio&stati=Texas/.test(r.text), 'dopo l\'invio: URL completo con i valori, campi compilati prima conservati', r.text);

// 11. dalla terza prova cieca: calcolatore con modulo GET (niente conferma), radio nascosto sotto l'etichetta,
// indirizzo aggiornato dalla pagina mentre si scrive (non e' un cambio di pagina)
const url4 = base + '/v0514d.html';
await c.call('browse_open', { url: url4 });
r = await c.call('browse_do', { steps: [{ fill: 'Primo', text: '2' }, { fill: 'Secondo', text: '3' }] });
ok(!/pagina cambiata/.test(r.text) && /2 campi impostati come richiesto/.test(r.text), 'URL aggiornato dalla pagina mentre si scrive: diff, non pagina intera', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Female' }] });
ok(/ok 1\/1/.test(r.text) && /Female" \[x\]/.test(r.text), 'radio nascosto sotto l\'etichetta: clic sull\'etichetta', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Calculate' }, { find: 'Somma' }] });
ok(!/BLOCCATO/.test(r.text) && /Somma: 5 \(f\)/.test(r.text), 'pulsante di calcolo in un modulo GET: nessuna conferma richiesta', r.text);

// 12. dalla terza prova cieca: date solo nell'attributo datetime (GitHub), riga di tabella con la data sopra (BCE)
const url5 = base + '/v0514e.html';
await c.call('browse_open', { url: url5, rows: false });
r = await c.call('browse_read', { mode: 'text' });
// 0.5.33: the text of <relative-time> lives in its shadow root and is now read ("5 days ago"), so the ISO date goes in brackets
ok(/released this 5 days ago \(2026-12-01\)/.test(r.text) && /13 Nov \(2026-11-13\)/.test(r.text) && /October 2, 2026/.test(r.text) && !/2026-10-02/.test(r.text), 'date di <time>/<relative-time>: data ISO aggiunta solo se l\'anno non si vede', r.text);
r = await c.call('browse_read', { mode: 'text' });
ok(!/2026-12-01 2026-12-01/.test(r.text) && (r.text.match(/2026-12-01/g) || []).length === 1, 'la pagina resta com\'era dopo la lettura (niente date doppie)', r.text);
r = await c.call('browse_read', { mode: 'find', query: 'US dollar' });
ok(/4 December 2026 · All currencies quoted against the euro \(base currency\) › Currency \| Spot › USD US dollar \| 1\.0801/.test(r.text), 'find su riga di tabella: data e intestazione sopra la tabella', r.text);
r = await c.call('browse_read', { url: url5, mode: 'find', query: 'US dollar|released this' });
ok(/4 December 2026 .* › USD US dollar \| 1\.0801/.test(r.text) && /released this 5 days ago \(2026-12-01\)/.test(r.text), 'find con url: stessa cosa, anche per le date', r.text);

// 13. dal quarto set cieco (codicefiscale.com): mese per nome in un menu di numeri, suggerimenti in div senza ruolo,
// opzioni dei menu fuori dal testo letto
const url6 = base + '/v0514f.html';
r = await c.call('browse_open', { url: url6 });
const g6 = (name) => (r.text.match(new RegExp('(e\\d+) \\w+ "' + name)) || [])[1];
const [cg, gg, mm, aa, mn, co, calc] = ['Cognome', 'Giorno di nascita', 'Mese di nascita', 'Anno di nascita', 'Mese \\(nome\\)', 'Luogo di nascita', 'Calcola'].map(g6);
r = await c.call('browse_do', { steps: [{ fill: cg, text: 'Rossi' }, { select: gg, option: '1' }, { select: mm, option: 'Gennaio' }, { select: aa, option: '1980' }, { select: mn, option: '3' }] });
ok(/ok 5\/5/.test(r.text) && /="01"/.test(r.text) && /="Marzo"/.test(r.text), 'menu: "1" = "01", "Gennaio" = "01" nel menu dei mesi in numeri, "3" = "Marzo"', r.text);
const t0 = Date.now();
r = await c.call('browse_do', { steps: [{ fill: co, text: 'Napoli' }, { pick: 'NAPOLI - NA' }, { click: calc }, { read: 'fields' }] });
ok(/ok 4\/4/.test(r.text) && /"Luogo di nascita" ="NAPOLI - NA"/.test(r.text) && /="ROSSI-01-01-1980-Marzo-NAPOLI/.test(r.text), 'pick su suggerimenti in div senza ruolo, sotto il campo (non il risultato lontano)', r.text);
ok(Date.now() - t0 < 9000, 'pick generico senza attese lunghe (' + (Date.now() - t0) + ' ms)');
r = await c.call('browse_read', { mode: 'text' });
ok(/1980 \(menu: 128 opzioni\)/.test(r.text) && /01 \(menu: 13 opzioni\)/.test(r.text) && !/\n1979\n/.test(r.text) && r.text.length < 900, 'testo letto senza gli elenchi delle opzioni (' + r.text.length + ' caratteri)', r.text);

// 13b. opzione non trovata: le opzioni simili nell'errore (unitconverters: due "mile"); una sola con tutte le parole si sceglie
r = await c.call('browse_open', { url: url6 });
const un = g6('Unita\'');
// ("mile [mi]" ora sceglie "mile [mi, mi(Int)]": nome uguale tolta la sigla, vedi 29)
r = await c.call('browse_do', { steps: [{ select: un, option: 'land mile' }] });
ok(/opzione non trovata: land mile \(simili: "mile \[mi, mi\(Int\)\]", "mile \(statute\) \[mi, mi \(US\)\]"/.test(r.text), 'opzione assente: opzioni simili nell\'errore', r.text);
r = await c.call('browse_do', { steps: [{ select: un, option: 'kilometer km' }] });
ok(/ok 1\/1/.test(r.text) && /="kilometer \[km\]"/.test(r.text), 'una sola opzione con tutte le parole: scelta', r.text);

// 14. find con piu' parole che non formano una frase (Tuttitalia: "Napoli superficie km"): righe con le singole parole
r = await c.call('browse_open', { url: url5, rows: false });
r = await c.call('browse_read', { mode: 'find', query: 'dollar December rate' });
ok(/righe con le singole parole/.test(r.text) && /4 December 2026/.test(r.text) && /US dollar/.test(r.text), 'find di piu\' parole senza la frase: righe con le parole', r.text);
r = await c.call('browse_read', { url: url5, mode: 'find', query: 'dollar December rate' });
ok(/righe con le singole parole/.test(r.text) && /4 December 2026/.test(r.text), 'find con url: stessa cosa', r.text);
r = await c.call('browse_read', { mode: 'find', query: 'zzqx' });
ok(/nessuna riga contiene "zzqx"$/.test(r.text.trim()), 'una parola sola che non c\'e\': nessuna riga, come prima', r.text);

// 15. dal quinto set cieco (inflationtool.com, Choices.js): menu disegnati con role=listbox, prima non elencati affatto
const url7 = base + '/v0514g.html';
r = await c.call('browse_open', { url: url7 });
ok(/combo "Start year" ="1996"/.test(r.text) && /combo "End year" ="2026"/.test(r.text) && /combo "Country" ="Eurozone"/.test(r.text), 'menu disegnati elencati con etichetta e valore', r.text);
const g7 = (name) => (r.text.match(new RegExp('(e\\d+) \\w+ "' + name)) || [])[1];
const [am7, sy7, ey7, co7] = ['Amount', 'Start year', 'End year', 'Country'].map(g7);
r = await c.call('browse_do', { steps: [{ fill: am7, text: '100' }, { select: sy7, option: '2000' }, { select: ey7, option: '2020' }, { select: co7, option: 'Italy' }, { click: 'Calculate' }, { find: 'in 2020' }] });
ok(/ok 6\/6/.test(r.text) && /Italy: €100\.00 in 2000 = €138\.72 in 2020/.test(r.text), 'select su menu disegnati (anche con casella di ricerca) e calcolo', r.text);
r = await c.call('browse_do', { steps: [{ select: sy7, option: '1890' }] });
ok(/opzione non trovata: 1890 \(nel menu: "1996"/.test(r.text), 'opzione assente: errore con le opzioni del menu', r.text);
r = await c.call('browse_task', { url: url7 + '?t=1', params: { Amount: '50', 'Start year': '2010', 'End year': '2020' }, submit: 'Calculate', read: 'text' });
ok(/€50\.00 in 2010 = €58\.89 in 2020/.test(r.text), 'browse_task con menu disegnati', r.text);

// 16. filter con url (x-rates nel quinto set): prima veniva ignorato e tornava tutto il testo
r = await c.call('browse_read', { url: url5, filter: 'US dollar' });
ok(/righe con "US dollar": 1 di 1/.test(r.text) && !/Japanese yen/.test(r.text), 'browse_read url + filter sul testo', r.text);
r = await c.call('browse_read', { url: url5, mode: 'table', filter: 'yen' });
ok(/righe con "yen": 1 di 1/.test(r.text) && /Currency\tSpot/.test(r.text) && !/US dollar/.test(r.text), 'browse_read url + filter sulla tabella (intestazione tenuta)', r.text);

// 17. dalla prova con Haiku: passi scritti in forme non standard ("click:e18", {"name":"click","target":"e18"}, solo il
// bersaglio) erano scartati da zod come passi vuoti; ruoli alla maniera ARIA ("button") non trovavano il pulsante
const url8 = base + '/v0514h.html';
r = await c.call('browse_open', { url: url8 });
const g8 = (name) => (r.text.match(new RegExp('(e\\d+) \\w+ "' + name + '"')) || [])[1];
const [fe8, ag8, nw8] = ['Female', '15 to 50', 'Newsletter'].map(g8);
r = await c.call('browse_do', { steps: ['click:' + fe8, { name: 'click', target: ag8 }, { name: 'Get values', role: 'button' }] });
ok(/ok 3\/3/.test(r.text) && /passi riscritti \(forma giusta: \{"click":"e18"\}/.test(r.text) && /"click:e\d+" -> \{"click":"e\d+"\}/.test(r.text), 'passi non standard riscritti ed eseguiti, con la forma giusta', r.text);
// 18. valore corto comparso da solo ("15 - 50"): ora con la sua etichetta
ok(/» Gender : Female( \| Age : 15 - 50)?\n/.test(r.text) && /Age : 15 - 50/.test(r.text) && (r.text.match(/Age : 15 - 50/g) || []).length === 1, 'testo nuovo corto mostrato con la sua etichetta (una volta)', r.text);
// solo bersaglio seguito da un'azione sullo stesso elemento: annotazione saltata, la casella si spunta una volta sola
r = await c.call('browse_do', { steps: [{ name: 'Newsletter', role: 'checkbox' }, { click: nw8 }, { action: 'wait', ms: 200 }] });
ok(/ok 2\/2/.test(r.text) && new RegExp(nw8 + ' "Newsletter" \\[x\\]').test(r.text) && /senza azione: saltato/.test(r.text), 'solo bersaglio prima di un clic: saltato, nessun doppio clic', r.text);
r = await c.call('browse_do', { steps: [{ verb: 'select', target: 'nessuno', option: 'x' }, '?? niente'] });
ok(/Invalid arguments|errore|non riconosciuta/.test(r.text), 'forma senza senso: ancora rifiutata', r.text);
// 19. find su un'intestazione senza numeri ("Downloads" | "Full stats →"): si aggiunge il numero poco sotto (NuGet)
r = await c.call('browse_read', { mode: 'find', query: 'Downloads' });
ok(/Downloads \| Full stats → \| Total 10\.1B/.test(r.text), 'find: intestazione con il numero sotto', r.text);
r = await c.call('browse_read', { url: url8 + '?u=1', mode: 'find', query: 'Downloads' });
ok(/Downloads \| Full stats → \| Total 10\.1B/.test(r.text), 'find con url: intestazione con il numero sotto', r.text);
// 20. verifica "sei umano?" dentro un sito con intestazione e piede normali (Open Library): ora riconosciuta
r = await c.call('browse_open', { url: base + '/v0514i.html' });
ok(/verifica anti-bot/.test(r.text), 'muro di verifica dentro il layout del sito riconosciuto', r.text);

// 21. dal set 7 (w3schools "prova tu"): banner di consenso dentro un iframe di una CMP senza "cookie" negli id, e
// risultato di un invio dentro un iframe, che non compariva ne' nel diff ne' nella lettura del testo
r = await c.call('browse_open', { url: base + '/v0514j.html' });
ok(/cookie: rifiutati i non necessari \(Rifiutare\)/.test(r.text) && !/ cop\b/.test(r.text), 'banner di consenso in un iframe CMP rifiutato da solo', r.text);
const g9 = (name) => (r.text.match(new RegExp('(f\\d+e\\d+) \\w+ "' + name)) || [])[1];
const [fn9, ln9, sb9] = ['First name', 'Last name', 'Submit'].map(g9);
r = await c.call('browse_do', { steps: [{ fill: fn9, text: 'Mario' }, { fill: ln9, text: 'Rossi' }, { click: sb9, confirm: true }] });
ok(/» iframe iframeResult \([^)]*v0514j-done\.html[^)]*\): Submitted Form Data \| Your input was received as: \| fname=Mario&lname=Rossi/.test(r.text), 'invio dentro un iframe: risultato nel diff', r.text);
r = await c.call('browse_read', { mode: 'text' });
ok(/\[iframe iframeResult\]\nSubmitted Form Data[\s\S]*fname=Mario&lname=Rossi/.test(r.text), 'lettura del testo: anche gli iframe grandi', r.text);
r = await c.call('browse_read', { mode: 'text', selector: 'body' });
ok(/\[iframe iframeResult\]\nSubmitted Form Data/.test(r.text), 'lettura con selector body: anche gli iframe grandi', r.text);
// set 8: stesso invio con view:"full" (il modello chiede la pagina intera): il risultato dell'iframe c'e' lo stesso
r = await c.call('browse_open', { url: base + '/v0514j.html' });
const [fnA, lnA, sbA] = ['First name', 'Last name', 'Submit'].map(g9);
r = await c.call('browse_do', { steps: [{ fill: fnA, text: 'Anna' }, { click: sbA, confirm: true }], view: 'full' });
ok(/» iframe iframeResult \([^)]*v0514j-done\.html[^)]*\): .*fname=Anna/.test(r.text), 'invio dentro un iframe con view full: risultato nella risposta', r.text);

// 22. dal set 7: banner Google con solo "Acconsento" e "Gestisci le opzioni", menu che si attiva dopo la scelta
// precedente, testo in una finestra prompt, messaggio che compare e sparisce durante i passi
r = await c.call('browse_open', { url: base + '/v0514k.html' });
ok(/cookie: rifiutati i non necessari \(Gestisci le opzioni → Conferma le scelte, nessun consenso\)/.test(r.text) && !/ cop\b/.test(r.text), 'banner senza rifiuto: opzioni aperte e scelte confermate', r.text);
r = await c.call('browse_read', { mode: 'find', query: 'consenso:' });
ok(/scelte confermate senza consenso/.test(r.text), 'il consenso spuntato dalla pagina viene tolto prima di confermare', r.text);
r = await c.call('browse_do', { steps: [{ select: 'Make', option: 'Fiat' }, { select: 'Year', option: '2015' }] });
ok(/^ok 2\/2/.test(r.text) && /attivo dopo \d/.test(r.text) && /="2015"/.test(r.text), 'menu dipendente: si aspetta che si attivi', r.text);
r = await c.call('browse_do', { steps: [{ dialog: 'accept', value: 'colibri', confirm: true }, { click: 'Click for JS Prompt' }, { read: 'text', selector: '#r' }] });
ok(/con il testo "colibri"/.test(r.text) && /You entered: colibri/.test(r.text) && /passi riscritti/.test(r.text), 'finestra prompt: testo scritto (anche con value al posto di text)', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Click for JS Prompt' }] });
ok(/annullata \(per accettarla: passo \{"dialog":"accept","text":"\.\.\."/.test(r.text), 'prompt senza passo dialog: annullata, con la forma per scriverci', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Enable' }, { waitFor: "It's enabled!" }, { wait: 2500 }] });
ok(/visto "It's enabled!"/.test(r.text), 'waitFor riporta il messaggio visto anche se poi sparisce', r.text);

// 23. elenco a scorrimento infinito (set 7): scroll:"all" carica fino in fondo, anche con "Load more" alla fine;
// l'elenco lungo letto con un selettore tiene le ultime righe
r = await c.call('browse_open', { url: base + '/v0514l.html', rows: false });
r = await c.call('browse_do', { steps: [{ scroll: 'all' }, { read: 'text', selector: '.item', max: 400 }] });
ok(/caricato fino in fondo: altezza \d+ -> \d+ px in \d+ giri, [\d.]+ s, 2 clic su "carica altri"; 70 elementi ripetuti "div\.item"/.test(r.text) && /^70 elementi/m.test(r.text), 'scroll all: elenco caricato fino in fondo (anche "Load more"), con il conteggio', r.text);
ok(/… righe \d+-67 omesse \(offset:\d+\)\n68\. Item 68 · \$168\n69\. Item 69 · \$169\n70\. Item 70 · \$170/.test(r.text), 'elenco lungo tagliato: restano le ultime righe', r.text);
r = await c.call('browse_do', { steps: [{ scroll: 'all' }] });
ok(/la pagina non cresce scorrendo/.test(r.text), 'scroll all su una pagina gia\' completa: lo dice', r.text);

// 24. Haiku sul set 7: valore nell'azione e bersaglio in name ({"name":"yearsel1","select":"2022"}), forma "select:e18+2022"
r = await c.call('browse_open', { url: base + '/v0514k.html', rows: false });
r = await c.call('browse_do', { steps: [{ name: 'Make', select: 'Ford' }] });
ok(/^ok 1\/1/.test(r.text) && /="Ford"/.test(r.text) && /passi riscritti/.test(r.text), 'valore nell\'azione, bersaglio in name: scambiati', r.text);

// 25. set 8: pulsante "More" fatto con <a> senza href (non era elencato) e caricato da scroll:"all" senza toccare il
// "More" del menu in alto; nome lungo con il CAP in fondo; script con codice da pagina
r = await c.call('browse_open', { url: base + '/v0514m.html' });
ok(/link "More"[\s\S]*link "More"/.test(r.text), '<a class="btn">More</a> senza href elencato', r.text);
ok(/link "Castle dell'Ovo, Piazzetta Marinari, Pizzofal … 80132, Italia"/.test(r.text), 'nome lungo: resta la fine con il CAP', r.text);
r = await c.call('browse_do', { steps: [{ scroll: 'all' }, { read: 'text', selector: '.item', max: 300 }] });
ok(/3 clic su "carica altri"/.test(r.text) && /^21 elementi/m.test(r.text) && /21\. Tablet 21 · \$71/.test(r.text) && !/MENU APERTO/.test(r.text), 'scroll all: "More" in fondo cliccato, quello del menu no', r.text);
r = await c.call('browse_do', { steps: [{ wait: 100 }], script: "return document.querySelectorAll('.item').length" });
ok(/document is not defined \(lo script gira fuori dalla pagina/.test(r.text), 'script con document: spiega che gira fuori dalla pagina', r.text);

// 26. set 8 (rapidtables): banner Snigel con pulsanti fatti di div ("Personalizza le scelte" -> "Salva le preferenze"),
// pulsante di calcolo con un simbolo davanti ("= Calculate") senza !c
r = await c.call('browse_open', { url: base + '/v0514n.html' });
ok(/cookie: rifiutati i non necessari \(Personalizza le scelte → Salva le preferenze, nessun consenso\)/.test(r.text) && !/ cop\b/.test(r.text), 'banner con pulsanti div: scelte salvate senza consenso', r.text);
ok(/btn "= Calculate"(?! .*!c)/.test(r.text), '"= Calculate" non chiede conferma', r.text);
r = await c.call('browse_do', { steps: [{ fill: 'Investimento iniziale', text: '1000' }, { fill: 'Tasso annuo', text: '5' }, { click: '= Calculate' }, { find: 'consenso:' }] });
ok(/^ok 4\/4/.test(r.text) && /Valore futuro: 1628\.89/.test(r.text) && /preferenze salvate senza consenso/.test(r.text), 'calcolo eseguito senza conferma', r.text);

// 27. set 8 (RockAuto): riquadro scorrevole che la pagina apre sul nodo scelto: prima la parte in vista
r = await c.call('browse_open', { url: base + '/v0514o.html' });
ok(/link "Make 150"[\s\S]*link "ELECTRIC"/.test(r.text) && !/link "Make 1"$/m.test(r.text) && /\[nascosti \d+ in riquadro scorrevole, sopra la parte in vista: scope:"all" o filter\]/.test(r.text), 'riquadro scorso dalla pagina: prima la parte in vista', r.text);
r = await c.call('browse_view', { scope: 'all', max: 400 });
ok(/link "Make 1"\.\."Make 150"/.test(r.text), 'scope all: anche quello sopra', r.text.slice(0, 400));

// 28. Haiku set 2: invio che porta a una pagina di esito con pochi elementi: il testo dell'esito e' nella risposta
r = await c.call('browse_open', { url: base + '/v0514p.html', rows: false });
r = await c.call('browse_do', { steps: [{ fill: 'First name:', text: 'Mario' }, { fill: 'Last name:', text: 'Rossi' }, { click: 'Submit', confirm: true }] });
ok(/pagina cambiata[\s\S]*testo: Submitted Form Data \| Your input was received as: \| fname=Mario&lname=Rossi/.test(r.text), 'pagina di esito: testo nella risposta', r.text);
// 29. Haiku set 6: "mile [mi]" e' "mile [mi, mi(Int)]", non "mile (statute) [mi, mi (US)]"
r = await c.call('browse_open', { url: base + '/v0514q.html', rows: false });
r = await c.call('browse_do', { steps: [{ select: 'From unit', option: 'mile [mi]' }] });
ok(/="mile \[mi, mi\(Int\)\]"/.test(r.text), 'opzione con la sigla: nome uguale senza parentesi quadre', r.text);

// 30. set 9 (auto-data.net): find mostra le voci sorelle senza la parola e il ref dei link; righe di codice escluse
r = await c.call('browse_open', { url: base + '/v0514r.html', rows: false });
r = await c.call('browse_read', { mode: 'find', query: 'Panda' });
ok(/Panda III \(319, facelift 2020, 2020 – \)[^\n]*accanto: Pandina \(2024 – \)/.test(r.text) && /^Fiat Panda \| 1981 – \[e\d+\]$/m.test(r.text) && !/function\(/.test(r.text), 'find: voci sorelle, ref dei link, niente codice', r.text);
// 31. filter con pochi risultati: anche la voce stretta tra due risultati
r = await c.call('browse_view', { filter: 'Panda' });
ok(/link "Fiat Panda"\n\S+ link "Pandina \(2024 – \)"\n\S+ link "Panda III/.test(r.text), 'filter: voce tra due risultati inclusa', r.text);
// 32. filter scritto come espressione regolare
r = await c.call('browse_view', { filter: 'Panda III \\(319' });
ok(/link "Panda III \(319/.test(r.text), 'filter con barre davanti alle parentesi', r.text);
// 33. nome preso dal titolo del link ("Fiat Pandina" e' il title di "Pandina (2024 – )")
r = await c.call('browse_do', { steps: [{ click: 'Fiat Pandina' }, { find: 'Hp' }] });
ok(/1\.0 GSE \(70 Hp\)/.test(r.text), 'clic col titolo del link', r.text);
// 34. {"name":"campo"} poi {"type":"type","text":...}: il testo va nel campo indicato
r = await c.call('browse_open', { url: base + '/v0514p.html', rows: false });
r = await c.call('browse_do', { steps: [{ name: 'First name:' }, { type: 'type', text: 'Mario' }] });
ok(/="Mario"/.test(r.text) && !/nessun elemento "type"/.test(r.text), 'type:type dopo un passo di solo bersaglio', r.text);
// 35. pagina che risponde 428 e si ricarica da sola: la lettura con url non e' un errore
r = await c.call('browse_read', { url: base + '/guard', mode: 'find', query: 'Pozzuoli' });
ok(/Contenuto vero: Pozzuoli 80078/.test(r.text) && !/HTTP 428/.test(r.text), 'read url: 428 che si ricarica', r.text);
// 36. pubblicita' a tutto schermo (#goog_rewarded): non e' una finestra della pagina; il link si apre col suo indirizzo
r = await c.call('browse_open', { url: base + '/v0514s.html' });
ok(!/\[MODALE/.test(r.text) && /link "Vai alla Pandina"/.test(r.text), 'pubblicita\' a tutto schermo: elementi visibili', r.text);
r = await c.call('browse_do', { steps: [{ click: 'Vai alla Pandina' }, { find: 'Hp' }] });
ok(/aperto il link direttamente/.test(r.text) && /70 Hp/.test(r.text), 'link coperto da pubblicita\': aperto col suo indirizzo', r.text);

// 37. set 8 con la v11: pulsante "Rifiutare" dentro un div con lo stesso testo (W3Schools, fast-cmp): si clicca il pulsante
{
  const c2 = await connect({ CB_PROFILE_DIR: path.join(root, 'prof-t'), CB_HUMAN_WAIT: '0' });
  r = await c2.call('browse_open', { url: base + '/v0514t.html' });
  ok(/cookie: rifiutati i non necessari \(Rifiutare\)/.test(r.text) && !/Accettare|fast-cmp|\bcop\b/.test(r.text), 'banner con pulsante dentro un div: rifiutato davvero', r.text);
  await c2.close();
}

// 38. set 9 con Haiku: pulsante di calcolo ("Encrypt") senza conferma; con view:"none" il testo nuovo arriva lo stesso
r = await c.call('browse_open', { url: base + '/v0514u.html' });
ok(/btn "Encrypt with Rot-13"(?! !c)/.test(r.text), 'pulsante di calcolo senza !c', r.text);
r = await c.call('browse_do', { steps: [{ fill: 'Plain text', text: 'colibri browser' }, { click: 'Encrypt with Rot-13' }], view: 'none' });
ok(/testo nuovo: [^\n]*pbyvoev oebjfre/.test(r.text), 'view none: testo comparso dopo il clic', r.text);

await c.close();
srv.close();
console.log(log.join('\n'));
console.log(`\n${pass} superati, ${fail} falliti`);
process.exit(fail ? 1 : 0);
