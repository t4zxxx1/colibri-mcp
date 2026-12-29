import { toEnglish } from './messages-en.js';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { chromium } from 'playwright-core';
import { readRecords } from './records.js';
import { readWithCode, waitLoaded } from './lab.js';
import { MUT_INIT } from './document.js';
import { readLinkedPages } from './linked-pages.js';
import { ReadCache } from './read-cache.js';
import { CachePolicy } from './cache-policy.js';
import { ActionWindow, controlChangeInPage, waitPattern } from './observation.js';
import { configureLightRead } from './resources.js';
import * as P from './page-script.js';
import { renderView, renderDiff, snapKeys, lineOf, readCover, filterAlts, matchesFilter } from './render.js';
import { fold, similarity, choice, decide, PRESETS, splitList } from './engine.js';
import { runTask } from './task.js';
import { cdpAlive, findRunningChrome, launchRealChrome, userDataDirs } from './realchrome.js';
import { ACTIONS, isScrollAll } from './steps.js';
import { excerpt, optionList, windowFor } from './reading.js';
import { pdfText } from './pdf.js';

const clean = (v) => (typeof v === 'string' && !v.startsWith('${') ? v.trim() : '');
const list = (s) =>
  clean(s)
    .split(/[,;\s]+/)
    .map((x) => x.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^\*\./, ''))
    .filter(Boolean);
const yes = (v, def) => {
  const c = clean(v);
  if (!c) return def;
  return /^(1|true|yes|si|sì|on)$/i.test(c);
};
// evaluate con tempo massimo: alcuni iframe (es. about:blank con frammento, frame mai inizializzati) non rispondono mai
const evalIn = (f, fn, arg, ms = 2500) => {
  let t;
  return Promise.race([f.evaluate(fn, arg), new Promise((_, rej) => (t = setTimeout(() => rej(new Error('frame non risponde')), ms)))]).finally(() => clearTimeout(t));
};
const firstLine = (e) => String((e && e.message) || e).split('\n')[0].replace(/^\w+Error: /, '').slice(0, 220);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// passi rimasti di un blocco interrotto: si possono riprendere con resume:true per qualche minuto
const PLAN_TTL_MS = 10 * 60 * 1000;
const planHint = (n, failed, en=false) =>
  n && en ? ` · ${n} steps saved. resume:true with ${failed?'corrected step or steps:[] to retry':'steps:[] after verification'}` :
  n ? ` · ${n} ${n > 1 ? 'passi successivi salvati' : 'passo successivo salvato'}: resume:true con ${failed ? 'steps:[passo corretto] o steps:[] per riprovare' : 'steps:[] dopo la verifica'}` : '';
export const within = (p, ms, msg = 'tempo scaduto') => {
  let t;
  return Promise.race([p, new Promise((_, rej) => (t = setTimeout(() => rej(new Error(msg)), ms)))]).finally(() => clearTimeout(t));
};
// scheda o collegamento rotti (CDP fuori sincrono, renderer bloccato): si ripristina con una scheda nuova
export const BROKEN = /No frame with given id|Target page, context or browser has been closed|Target closed|Target crashed|Page crashed|Session closed|browser has been disconnected|frame non risponde|pagina non risponde/i;
// parametri che servono solo a tracciare chi clicca: l'URL resta lo stesso senza
const TRACK_PARAM = /^(utm_\w+|gclid|gclsrc|gbraid|wbraid|dclid|fbclid|msclkid|yclid|twclid|ttclid|li_fat_id|mc_cid|mc_eid|_hsenc|_hsmi|igshid|srsltid|_gl|oly_anon_id|oly_enc_id|vero_id|mkt_tok)$/i;
const hostOf = (u) => {
  try {
    return new URL(u).hostname;
  } catch {
    return '';
  }
};
// 0.5.34: an address shown in a message without query and fragment (they may carry tokens); other schemes only by name
const bareUrl = (u) => {
  try {
    const v = new URL(u);
    return /^https?:$/.test(v.protocol) ? v.origin + v.pathname : v.protocol;
  } catch {
    return String(u).split(/[?#]/)[0];
  }
};
// reti pubblicitarie e di affiliazione: le schede che restano li' non servono a chi naviga
const JUNK_HOST = /(^|\.)(doubleclick\.net|googlesyndication\.com|googleadservices\.com|adservice\.google\.[a-z.]+|awin1\.com|tradedoubler\.com|zanox\.com|webgains\.com|clickbank\.net|redirectingat\.com|skimresources\.com|tradetracker\.net|prf\.hn|linksynergy\.com|anrdoezrs\.net|dpbolvw\.net|jdoqocy\.com|kqzyfj\.com|tkqlhce\.com|go2cloud\.org|sjv\.io|pxf\.io|taboola\.com|outbrain\.com|criteo\.com|adnxs\.com|admitad\.com|kelkoogroup\.net)$|^(track|tracking|click|clicks|redirect|adclick)\./i;
export const isJunkUrl = (u) => !u || u === 'about:blank' || JUNK_HOST.test(hostOf(u));

const money = (n, unit = '€') => unit === '€' ? n.toFixed(2).replace('.', ',') + '€' : unit + n.toFixed(2);

/** Schede filtrate, ordinate e paginate lato server: si legge solo cio' che serve. */
export function cardsOut(r, { en=false, offset = 0, max, sort, filter, maxPrice } = {}) {
  let items = r.items;
  const how = [];
  if (filter) {
    const words = String(filter).replace(/\s*\|\s*/g, '|').split(/\s+/).filter(Boolean);
    // "a|b" dentro una parola: basta una delle alternative
    const alts = (w) => w.split('|').map((x) => fold(x).trim()).filter(Boolean);
    const inc = words.filter((w) => !w.startsWith('-')).map(alts).filter((a) => a.length);
    const exc = words.filter((w) => w.startsWith('-') && w.length > 1).flatMap((w) => alts(w.slice(1)));
    items = items.filter((it) => {
      const f = fold(it.row);
      return inc.every((a) => a.some((w) => f.includes(w))) && !exc.some((w) => f.includes(w));
    });
    how.push((en?"filter ":"filtro ")+JSON.stringify(filter));
  }
  const capped = maxPrice !== undefined && maxPrice !== null && maxPrice !== '';
  const units = new Set(items.map(it => it.unit).filter(Boolean));
  if ((sort || capped) && (units.size > 1 || items.some(it => it.mixed)))
    throw new Error('valute diverse: filtra le schede per valuta prima di confrontare i prezzi');
  if (capped) {
    items = items.filter((it) => it.t !== null && it.t !== undefined && it.t <= Number(maxPrice));
    how.push(`max ${money(Number(maxPrice), [...units][0])}`);
  }
  if (sort === 'price' || sort === '-price') {
    const d = sort === 'price' ? 1 : -1;
    items = [...items].sort((a, b) => (a.t === null) - (b.t === null) || d * ((a.t || 0) - (b.t || 0)));
    how.push(en ? (d>0?'total price ascending':'total price descending') : `per prezzo totale ${d > 0 ? 'crescente' : 'decrescente'}`);
  }
  const hint = !offset && r.recordHint ? '\n'+r.recordHint : '';
  const pageHint = r.next ? (r.next === true ? ' · next page available' : ' · next page: '+r.next) : '';
  const tag = how.length ? how.join(', ') : r.sel;
  if (en && (!items.length || offset>=items.length))
    return (items.length?'End of list':'No matching cards')+` (${tag})${pageHint}`;
  if (!items.length) return `nessuna scheda corrisponde su ${r.total} (${tag})${pageHint}`;
  if (offset >= items.length) return `fine elenco: ${items.length} schede (${tag})${pageHint}`;
  // Una pagina breve va restituita per intero. Un limite esplicito ha sempre precedenza.
  const limit = max || (items.length - offset <= 40 ? 40 : 20);
  const part = items.slice(offset, offset + limit);
  // Su cataloghi omogenei separa le colonne una volta sola. Conserva tutti i
  // riferimenti e i prezzi originali. Se un campo è ambiguo resta il formato esteso.
  const simple = /^\[(e\d+) ([^\[\]\n]+)\] ([£$€]\d+[.,]\d{2}) \[(e\d+)\]$/;
  const columns = part.length >= 8 && r.common?.filter(x => x.startsWith('[ref]=')).length === 1 &&
    part.every(it => simple.test(it.row));
  const more = items.length - offset - part.length;
  if (en) return `Cards ${offset+1}-${offset+part.length}/${items.length} (${tag})${pageHint}\n` +
    (r.common?.length ? 'Shared: '+r.common.join(' · ')+'\n':'') +
    (columns ? 'ref title price [ref]\n':'') +
    part.map(it=>columns?it.row.replace(simple,'$1 $2 $3 $4'):it.row).join('\n') +
    (more>0?`\n${more} more cards · offset:${offset+part.length}`:'') + hint;
  const of = items.length !== r.total ? `${items.length} (filtrate da ${r.total})` : `${r.total}`;
  return (
    `schede ${offset + 1}-${offset + part.length} di ${of} (${tag})${pageHint}\n` +
    (r.common && r.common.length ? `in tutte: ${r.common.join(' · ')}\n` : '') +
    (columns ? 'ref titolo prezzo [ref]\n' : '') +
    part.map(it => columns ? it.row.replace(simple, '$1 $2 $3 $4') : it.row).join('\n') +
    (more > 0 ? `\nALTRE ${more} SCHEDE NON MOSTRATE · continua con offset:${offset + part.length}` : '') + hint
  );
}

const PRICE_KEY = /^(prezzo|price|costo|cost|prix|preis|precio)( totale| total)?$|^(totale|total)$|^(spedizione|sped|shipping|consegna|versand)$|prezzo (di )?riferimento|prezzo consigliato|listino/;
const DIMS = [
  [/^(larghezza|width|breite|largeur|ancho)\b/, 'L'],
  [/^(altezza|height|hohe|hauteur|alto)\b/, 'A'],
  [/^(profondita|depth|tiefe|profondeur|fondo)\b/, 'P'],
];

/** Valore di una chiave nella scheda tecnica: etichetta uguale, contenuta o simile. */
export function fieldOf(d, key) {
  const fk = fold(key).replace(/\s+/g, ' ').trim();
  const headingKey = /^(?:title|product title|product name|titolo|nome prodotto)$/.test(fk);
  if (d.availability && /^(?:availability|stock|in stock|disponibilita)$/.test(fk)) return d.availability;
  if (d.price && PRICE_KEY.test(fk)) {
    const p = d.price;
    const amount = n => money(n, p.unit);
    if (p.mixed && /total/.test(fk)) return 'non calcolabile: valute diverse';
    if (/sped|shipping|consegna|versand/.test(fk)) return p.ship === null ? null : p.ship ? money(p.ship, p.shipUnit || p.unit) : 'gratis';
    if (/riferimento|consigliato|listino/.test(fk)) return p.ref === null ? null : `${money(p.ref, p.refUnit || p.unit)} ${p.refKind} (non verificato)`;
    if (/total/.test(fk)) return p.tot !== null ? amount(p.tot) : p.price !== null ? amount(p.price) : null;
    if (p.price !== null) {
      let s = amount(p.price);
      if (p.ship === 0) s += ' (sped gratis)';
      else if (p.tot !== null) s += ` (tot ${amount(p.tot)} con sped ${money(p.ship, p.shipUnit || p.unit)})`;
      if (p.ref !== null) s += ` | rif ${money(p.ref, p.refUnit || p.unit)} ${p.refKind} -${Math.round((1 - p.price / p.ref) * 100)}%`;
      if (p.cond.length) s += ` | cond:"${p.cond.join('; ')}" non confermato`;
      return s;
    }
  }
  let best = null;
  for (const [l, v] of d.pairs) {
    const fl = fold(l).replace(/\s+/g, ' ').trim();
    let sc = 0;
    if (fl === fk) sc = 3;
    else if ((' ' + fl + ' ').includes(' ' + fk + ' ')) sc = 2 + 1 / (1 + fl.length);
    else if (fk.length >= 4 && fl.includes(fk)) sc = 1.5 + 1 / (1 + fl.length);
    else {
      const s = similarity(fk, fl);
      if (s >= 0.8) sc = s;
    }
    if (sc && (!best || sc > best.sc)) best = { sc, v };
  }
  if (headingKey && d.heading && best?.sc!==3) return d.heading;
  if (best) return best.v;
  // Accept a shorter label only if no competing type could supply the value.
  if (d.product && /^[\p{L}\d -]+ type$/u.test(fk)) {
    const options = d.pairs.filter(([l])=>/(?:^| )type$/.test(fold(l).trim()));
    if (options.length===1 && fold(options[0][0]).trim()==='type') return options[0][1];
  }
  if (/^(dimensioni|dimensions|misure|abmessungen|ingombro)/.test(fk)) {
    const got = [];
    for (const [re, tag] of DIMS) {
      const hit = d.pairs.find(([l]) => re.test(fold(l).trim()));
      if (hit) got.push(`${tag} ${hit[1]}`);
    }
    if (got.length >= 2) return got.join(' x ');
  }
  return null;
}

// codice del modello nel titolo (lettere e cifre): serve a riconoscere lo stesso prodotto su siti diversi
const modelTokens = (title) => [...new Set((String(title).match(/[A-Za-z0-9][A-Za-z0-9-]{4,}/g) || []).filter((t) => /\d/.test(t) && /[A-Za-z]/.test(t)).map((t) => t.toUpperCase().replace(/-/g, '')))];

function safeSource(url) {
  try {
    const u=new URL(url);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return '';
    if (u.href.length>400 || /token|secret|signature|session|auth|password|api[_-]?key|(?:^|[?&#])(?:key|sig|code|sid|nonce|otp)=/i.test(u.search+u.hash) ||
        [...u.searchParams.keys()].some(k=>/token|secret|signature|session|auth|password|api[_-]?key/i.test(k))) return u.origin+' [path omitted]';
    return u.href;
  } catch { return ''; }
}

/** Background tabs cannot supply clickable foreground references. */
const noRefs = (s) => s.replace(/ →\S+/g, '').replace(/\[[a-z]?\d*e\d+\]( \| )?/g, '').replace(/\[[a-z]?\d*e\d+ ([^\]]*)\]/g, '$1');

export const ATTACH_HELP =
  'Nessun Chrome gia\' aperto con il debug remoto attivo. Nel tuo Chrome apri chrome://inspect/#remote-debugging, attiva ' +
  '"Allow remote debugging for this browser instance" (Chrome 144+) e ripeti: Chrome chiedera\' di consentire il collegamento. ' +
  'In alternativa avvia Chrome con --remote-debugging-port=9222 (CB_CDP_URL) oppure indica il profilo con CB_USER_DATA_DIR.';

export function loadConfig(env = process.env) {
  const home = os.homedir();
  const dl = path.join(home, 'Downloads');
  // cartella delle versioni precedenti al nome Colibri: se esiste si tiene, per non perdere gli accessi fatti
  const legacy = path.join(home, '.compact-browser');
  const base = fs.existsSync(legacy) ? legacy : path.join(home, '.colibri');
  return {
    mode: ['cdp', 'attach'].includes(clean(env.CB_MODE)) ? clean(env.CB_MODE) : 'launch',
    cdpUrl: clean(env.CB_CDP_URL) || 'http://127.0.0.1:9222',
    // attach: cartella del profilo di cui leggere DevToolsActivePort (vuoto = Chrome/Edge/Brave di tutti i giorni)
    userDataDir: clean(env.CB_USER_DATA_DIR),
    // scheda di lavoro nel Chrome dell'utente: "active" = quella che sta guardando, "new" = una scheda nuova
    tab: ['active', 'new'].includes(clean(env.CB_TAB)) ? clean(env.CB_TAB) : ['cdp', 'attach'].includes(clean(env.CB_MODE)) ? 'active' : 'new',
    chromePath: clean(env.CB_CHROME_PATH),
    profileDir: clean(env.CB_PROFILE_DIR) || path.join(base, 'profile'),
    realProfileDir: clean(env.CB_REAL_PROFILE_DIR) || path.join(base, 'real-chrome'),
    // modalita' cdp: se nessun Chrome e' in ascolto in locale, Colibri avvia il Chrome reale da solo
    autoChrome: yes(env.CB_AUTO_CHROME, true),
    downloadsDir: clean(env.CB_DOWNLOADS_DIR) || (fs.existsSync(dl) ? dl : path.join(base, 'downloads')),
    headless: yes(env.CB_HEADLESS, false),
    reuseTab: yes(env.CB_REUSE_TAB, true),
    lightRead: yes(env.CB_LIGHT_READ, false),
    records: yes(env.CB_RECORDS, true),
    // 0.5.31: DOM laboratory (browse_read js and mode "outline"); CB_LAB=0 turns it off
    lab: yes(env.CB_LAB, true),
    readBatch: yes(env.CB_READ_BATCH, false),
    // 0.5.30: English by default for the model; CB_READ_LANG=it keeps the Italian messages
    readEnglish: clean(env.CB_READ_LANG)!=='it',
    allowed: list(env.CB_ALLOWED_DOMAINS),
    confirmSensitive: yes(env.CB_CONFIRM_SENSITIVE, true),
    // 0.5.33: click and scroll of browse_read act on the tab: on the user's own Chrome (attach, cdp) they are off unless
    // CB_READ_CLICK=1; browse_do, which asks before actions, does the same work there
    readClick: yes(env.CB_READ_CLICK, !['cdp', 'attach'].includes(clean(env.CB_MODE))),
    allowScreenshot: yes(env.CB_ALLOW_SCREENSHOT, true),
    rejectCookies: yes(env.CB_REJECT_COOKIES, true),
    closePopups: yes(env.CB_CLOSE_POPUPS, true),
    stripTracking: yes(env.CB_STRIP_TRACKING, true),
    maxItems: Math.max(20, parseInt(clean(env.CB_MAX_ITEMS) || '120', 10) || 120),
    extraArgs: clean(env.CB_EXTRA_ARGS) ? clean(env.CB_EXTRA_ARGS).split(/\s+/) : [],
    // secondi di attesa quando compare un CAPTCHA o una verifica anti-bot (0 = non aspettare)
    humanWait: Math.max(0, parseInt(clean(env.CB_HUMAN_WAIT) || '50', 10) || 0),
    humanShow: yes(env.CB_HUMAN_SHOW, true),
    // pagine di ricerca per browse_search ({q} = testo cercato), in ordine: se una chiede una verifica si passa alla successiva.
    // DuckDuckGo HTML non chiede CAPTCHA come Google; Bing come riserva (DuckDuckGo blocca spesso Chrome senza finestra)
    searchUrls: clean(env.CB_SEARCH_URL) ? clean(env.CB_SEARCH_URL).split(/\s+/) : ['https://html.duckduckgo.com/html/?q={q}', 'https://www.bing.com/search?q={q}'],
  };
}

// quiete minima dopo l'ultima richiesta di rete (ms)
const NET_QUIET = 60;
const ROLE_ALIAS = {
  button: ['btn', 'clk', 'summary'], btn: ['btn', 'clk', 'summary'], link: ['link'], a: ['link'],
  radio: ['rad'], radiobutton: ['rad'], checkbox: ['chk', 'sw'], switch: ['sw', 'chk'],
  textbox: ['text', 'area', 'edit', 'num', 'date', 'pwd'], input: ['text', 'area', 'edit', 'num', 'date', 'pwd'], textarea: ['area', 'text'], searchbox: ['text'], spinbutton: ['num', 'text'],
  combobox: ['combo', 'sel'], select: ['sel', 'combo'], listbox: ['sel', 'combo'], option: ['opt'], menuitem: ['menu', 'opt', 'link', 'btn'],
  // 0.5.32 (d2): ARIA tabs are listed as buttons (btn) in the view; role "tab" finds them too
  tab: ['tab', 'btn', 'link'], slider: ['range'],
};
const PICK_SEL = [
  '[role=option]', '[role=listbox] li', '.ui-menu-item', '.autocomplete-suggestion', '.tt-suggestion', '.pac-item',
  '.select2-results__option', '.mat-option', '.mat-mdc-option', '.ng-option', '.dropdown-item', '.choices__item--choice',
  '.awesomplete li', '.typeahead li', 'datalist option',
].map((s) => s + ':visible').join(',');

// 0.5.34: thrown inside a shared load when the page may not be reused; the reader starts its own load
const OWN_READ = Symbol('own read');

// the requests that pass through the hook of a page that only reads: the documents, and what its scripts can send
const CHECK_TYPES = ['Document', 'XHR', 'Fetch', 'Ping', 'EventSource', 'Other'];

// 0.5.34: the pages the laboratory renders in the background. In place before the page's own scripts, in every frame, and without effect until
// the page only reads: from its opening when it is opened to check a hidden text (readOnly), otherwise from the moment it has been copied
// (holdPage sets __cbQuiet). A page that only reads does not send (forms, fetch, XHR and beacons other than GET, WebSocket messages) and opens
// no window; it is not told of an error, and its own handlers still run. Once copied it does not submit GET forms or follow links either.
// __cbHeldSend: it tried to send something whose answer it would use; __cbNeeds: to its own site, so data may be missing.
const readerPage = (readOnly) => {
  const quiet = () => window.__cbQuiet === true, only = () => readOnly || quiet();
  const attr = Element.prototype.getAttribute, kind = new WeakMap();
  const site = (h) => h.split('.').slice(-2).join('.');
  const reads = (m) => /^(GET|HEAD|OPTIONS)$/i.test(m || 'GET');
  const asked = (u) => { window.__cbHeldSend = true; try { if (site(new URL(u, document.baseURI).hostname) === site(location.hostname)) window.__cbNeeds = true; } catch {} };
  // the native function stays what it is (name, length, behaviour) for the page; f decides whether a call goes through
  const wrap = (o, name, f) => { const native = o && o[name]; if (typeof native === 'function') o[name] = new Proxy(native, { apply: (call, self, args) => f(() => Reflect.apply(call, self, args), self, args) }); };
  const method = (f, by) => ((by && attr.call(by, 'formmethod')) || attr.call(f, 'method') || '').trim().toLowerCase();
  const posts = (f, by) => only() && method(f, by) === 'post';
  wrap(HTMLFormElement.prototype, 'submit', (go, form) => { if (posts(form)) window.__cbHeldForm = true; else if (!quiet()) return go(); });
  // the page's own handlers go first and see the event as it is (many send it with fetch unless it was cancelled); then the default
  // POST is cancelled, and if a handler stops the event on the way it can only aim at this tab, where the hook stops it
  addEventListener('submit', (e) => { if (posts(e.target, e.submitter) || quiet()) { e.target.setAttribute('target', '_self'); e.submitter?.removeAttribute('formtarget'); } }, true);
  addEventListener('submit', (e) => { if (e.defaultPrevented) return; if (posts(e.target, e.submitter)) { window.__cbHeldForm = true; e.preventDefault(); } else if (quiet()) e.preventDefault(); });
  wrap(window, 'fetch', (go, self, [what, how]) => {
    if (!only() || reads(how?.method || what?.method)) return go();
    // sent and forgotten (statistics): the page does not wait for the answer
    if (!(how?.keepalive ?? what?.keepalive) && (how?.mode || what?.mode) !== 'no-cors') asked(what?.url || String(what));
    return new Promise(() => {});
  });
  // beacons and fetch with keepalive do not pass through the hook of the tab
  wrap(window.Navigator?.prototype, 'sendBeacon', (go) => (only() ? true : go()));
  wrap(window.WebSocket?.prototype, 'send', (go) => { if (!only()) return go(); window.__cbHeldSend = true; });
  wrap(XMLHttpRequest.prototype, 'open', (go, x, [m, u]) => { kind.set(x, [m, u]); return go(); });
  wrap(XMLHttpRequest.prototype, 'send', (go, x) => { const [m, u] = kind.get(x) || []; if (!only() || reads(m)) return go(); asked(u); });
  // no new window, which would leave the hook's sight: in a visit the browser stops the ones opened without a gesture of the person
  wrap(window, 'open', (go) => (only() ? null : go()));
  addEventListener('click', (e) => {
    const a = only() && e.composedPath().find((n) => n.localName === 'a' || n.localName === 'area');
    if (a && (quiet() || !/^(|_self|_top|_parent)$/i.test(attr.call(a, 'target') || document.querySelector('base[target]')?.target || ''))) e.preventDefault();
  }, true);
};

export class Session {
  constructor(cfg) {
    this.cfg = cfg;
    this.ctx = null;
    this.browser = null;
    this.page = null;
    this.launching = null;
    this.hooked = new WeakSet();
    this.crashed = new WeakSet();
    this.frameIds = new WeakMap();
    this.frameN = 0;
    this.idN = 0;
    this.newPages = [];
    this.bornAt = new WeakMap();
    this.owned = new Set();
    this.refInfo = new Map();
    this.acting = false;
    this.events = [];
    this.pending = new Set();
    this.net = new WeakMap();
    this.navAt = new WeakMap();
    this.cardCache = new WeakMap();
    // Only Colibri actions, in a browser we launched, opt a document into live reads.
    this.interacted = new WeakMap();
    this.typed = new WeakMap(); // tabs in which the caller has filled in or chosen something, with their address
    this.lightPages = new WeakSet();
    // schede aperte da Colibri per conto suo (ricerche, letture di sfondo, ripristino): non sono popup da adottare
    this.internal = new WeakSet();
    this.bgBusy = 0;
    this.bgQueue = [];
    this.inUse = new Set();
    // 0.5.34 (S1): tabs recover() is reloading; the end of another call does not release their hook
    this.recovering = new Set();
    this.blankAfterRecover = null;
    this.idleRead = null;
    this.recycled = new WeakSet();
    this.readers = new WeakSet(); // pages with readerPage in place
    this.delayed = new WeakMap();
    // pagine appena lette: testo, coppie etichetta-valore, schede; valgono 10 minuti
    this.cache = new ReadCache();
    // 0.5.34: one decision for every reuse point (see cache-policy.js)
    this.policy = new CachePolicy(this);
    this.guards = new WeakMap();
    this.callGuarded = new Set(); // 0.5.34: tabs that got the domain hook during the current call (user's Chrome)
    // 0.5.34: navigations stopped by the allowed domains (CDP hook of a tab or route of the context), newest last
    this.blocks = [];
    this.callStart = 0;
    // 0.5.34: with allowed domains, a route on the whole context checks every navigation request before it is sent, also the
    // first request of a tab opened by the page (a CDP hook can only be attached once Chrome reports the tab). Playwright turns
    // the browser's HTTP cache off while a route is active: only with CB_ALLOWED_DOMAINS (always in Colibri's own browser,
    // during calls in the user's Chrome, where it applies only to the tabs Colibri drives or that open during the call).
    this.routeGuard = async (route, req) => {
      let u = '';
      try { u = req.url(); } catch {}
      if (req.isNavigationRequest() && /^https?:/i.test(u)) {
        let pg = null, orphan = false;
        try { pg = req.frame().page(); } catch { orphan = true; }
        if (this.cfg.mode === 'launch' || !pg || !this.hooked.has(pg) || pg === this.page || this.callGuarded.has(pg) || this.owned.has(pg)) {
          if (!this.allowedUrl(u)) {
            this.noteBlock(pg, u);
            return route.abort('blockedbyclient').catch(() => {});
          }
          // 0.5.34 (Codex, 21/12): the first request of a tab opened by the page (popup, target=_blank) is issued before
          // Playwright knows its tab: no hook can be on it, and Chrome does not show its redirect hops to a hook added later.
          // It is not sent, the empty tab left behind is closed, and Colibri opens the same address in a tab of its own whose hook is
          // active before the first request (GET, same referrer), so a redirect toward an excluded host is stopped too.
          // A first request that is not a GET (a form sent to a new tab) is not sent and the answer says so.
          if (orphan) {
            let method = 'GET', referer;
            try { method = req.method(); referer = req.headers().referer; } catch {}
            // registered at once: the end of the action waits for it before looking at the new tabs
            let done;
            const pending = new Promise((ok) => (done = ok));
            this.pendingOpen.add(pending);
            try {
              // 0.5.34 (ottava revisione, M2): in the user's Chrome only a tab opened by a tab Colibri drives is Colibri's; the
              // first request of one opened by a tab of the person's own is not stopped (unchecked, as between calls); like any
              // tab that opens during a call it may then be hooked, reported and treated as Colibri's (as in 0.5.33).
              // When the opener cannot be told, the request is treated as Colibri's (not sent).
              // bounded: a lookup that does not answer counts as "Colibri's" (the request is not sent)
              const orphans = await within(this.orphanTargets(), 5000).catch(() => []);
              const ours = this.cfg.mode !== 'launch' ? await within(this.ownTargetIds(), 5000).catch(() => null) : null;
              const pick = (list) => (ours ? list.filter((t) => ours.has(t.openerId)) : list);
              let mine = pick(orphans);
              if (ours && orphans.length && !mine.length) return route.fallback().catch(() => {});
              await route.abort('aborted').catch(() => {});
              // the tab left behind stays empty and never finishes opening (a later connection to the browser could wait on
              // it): it is closed. Not found before the abort (nona revisione, N2): looked for once more.
              if (!orphans.length) {
                await new Promise((ok) => setTimeout(ok, 200));
                mine = pick(await within(this.orphanTargets(), 5000).catch(() => []));
              }
              await within(this.closeTargets(mine), 8000).catch(() => {});
              if (method === 'GET') this.openInstead({ url: u, referer });
              else this.events.push(this.cfg.readEnglish ? 'the page tried to open a new tab with a form submission: not opened, it could not be checked against the allowed domains'
                : "la pagina ha provato ad aprire una scheda nuova inviando un modulo: non aperta, non si poteva controllare con i domini consentiti");
              return;
            } finally {
              done();
              this.pendingOpen.delete(pending);
            }
          }
          // 0.5.34 (Codex, 21/12): the first request of a tab opened by the page (popup, target=_blank) can start before the
          // tab's CDP hook is active, and Chrome does not show the redirect hops of a request already started to a hook added
          // later (the route itself does not see redirect hops). That request is not sent: once the hook is active Colibri
          // loads the same address in the tab (GET, same referrer), so a redirect toward an excluded host is stopped too.
          // A first request that is not a GET, or a tab whose hook cannot be installed, stays unsent and the tab is not used.
          const g = pg && !pg.isClosed() ? this.guards.get(pg) : null;
          if (pg && !pg.isClosed() && !(g && g.active)) {
            let main = false, method = 'GET', referer;
            try { main = req.frame() === pg.mainFrame(); method = req.method(); referer = req.headers().referer; } catch {}
            if (main) {
              await route.abort('aborted').catch(() => {});
              const again = (async () => {
                if (this.cfg.mode !== 'launch') this.callGuarded.add(pg);
                const h = g ? await within(g.ready, 8000).then(() => g) : await within(this.guardPage(pg), 8000);
                if (!h || method !== 'GET') throw new Error('unchecked');
                if (!pg.isClosed()) await pg.goto(u, { referer, waitUntil: 'commit', timeout: 15000 }).catch(() => {});
              })().catch(() => { this.unchecked.add(pg); });
              this.reroutes.set(pg, again);
              return;
            }
            try {
              if (!(await within(g ? g.ready.then(() => g) : this.guardPage(pg), 8000))) throw new Error('no hook');
            } catch {
              this.noteBlock(pg, u);
              return route.abort('blockedbyclient').catch(() => {});
            }
          }
        }
      }
      return route.fallback().catch(() => {});
    };
    this.actionWindow = new ActionWindow();
    // 0.5.34 (Codex, 21/12): tabs opened by the page whose first request is loaded again once their hook is active, and tabs
    // whose first request could not be checked (not sent, never used)
    this.reroutes = new WeakMap();
    this.unchecked = new WeakSet();
    this.pendingOpen = new Set();
    this.substitutes = new WeakSet(); // tabs Colibri opened in place of a tab opened by the page (openInstead)
    this.targetIds = new WeakMap(); // page -> CDP target id (opener of the tabs it opens)
    this.privatePages = new WeakSet();
    this.docPrivacy = new WeakMap(); // page -> Cache-Control of its main document: { priv, noStore } (0.5.34)
    this.pendingReads = new Map();
    this.readLoads = new WeakMap();
    this.opened = null;
    // valori letti con mode "fields" per l'avviso di incoerenza tra fonti
    this.facts = [];
    this.dialogAccept = false;
    this.last = null; // { page, url, modal, keys }
    this.PICK_SEL = PICK_SEL;
    this.stats = { calls: 0, chars: 0, actions: 0, observations: 0, shots: 0, shotTokens: 0, reads: 0, cacheHits: 0, loads: 0, tabReads: 0, toolMs: 0, vw: 1280, vh: 800 };
  }

  // ---------- avvio e gestione browser ----------
  async ensure() {
    if (this.page && this.crashed.has(this.page)) {
      const p = await this.recover();
      this.events.push(this.blankAfterRecover === p ? 'la scheda era andata in crash: ' + this.blankText()
        : 'la scheda era andata in crash: riaperta sulla stessa pagina');
      return p;
    }
    if (this.ctx && this.page && !this.page.isClosed()) return this.page;
    if (this.ctx) {
      // scheda di lavoro chiusa dall'utente: si passa a quella che ha davanti
      if (this.cfg.tab === 'active' && this.cfg.mode !== 'launch' && (await this.useActive())) return this.page;
      const pages = this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p));
      this.page = pages[pages.length - 1];
      if (!this.page) {
        this.page = await within(this.ctx.newPage(), 10000, 'il browser non risponde');
        this.owned.add(this.page);
        this.internal.add(this.page);
      }
      this.hook(this.page, { existing: this.cfg.mode !== 'launch' });
      return this.page;
    }
    if (!this.launching) this.launching = this.launch().finally(() => (this.launching = null));
    await this.launching;
    return this.page;
  }

  async launch() {
    const c = this.cfg;
    if (c.mode === 'cdp' || c.mode === 'attach') {
      let endpoint = c.cdpUrl;
      let where = '';
      if (c.mode === 'attach') {
        // il Chrome di tutti i giorni gia' aperto: nessun avvio, nessun profilo separato
        const run = await findRunningChrome(c.userDataDir ? [c.userDataDir] : [...userDataDirs(), c.realProfileDir]);
        if (run) {
          endpoint = run.ws;
          where = run.dir;
        } else if (c.userDataDir) {
          // 0.5.34 (Codex, 21/12): a profile named in CB_USER_DATA_DIR that is not open with remote debugging is an error,
          // never a reason to connect to whatever Chrome listens on CB_CDP_URL (another profile, another person's session)
          throw new Error(c.readEnglish
            ? `No Chrome with remote debugging is open on the profile in CB_USER_DATA_DIR (${c.userDataDir}): Colibri does not connect to another Chrome. Open Chrome on that profile, enable chrome://inspect/#remote-debugging and retry.`
            : `Nessun Chrome con il debug remoto attivo e' aperto sul profilo indicato in CB_USER_DATA_DIR (${c.userDataDir}): Colibri non si collega a un altro Chrome. Apri Chrome con quel profilo, attiva chrome://inspect/#remote-debugging e ripeti.`);
        } else if (await cdpAlive(c.cdpUrl)) where = c.cdpUrl;
        else throw new Error(ATTACH_HELP);
        this.httpBase = run ? `http://127.0.0.1:${run.port}` : c.cdpUrl;
        // Chrome chiede di consentire il collegamento: il tempo di risposta dell'utente non conta nei limiti
        this.humanActive = (this.humanActive || 0) + 1;
        try {
          this.browser = await chromium.connectOverCDP(endpoint, { timeout: 90000 });
        } catch (e) {
          throw new Error(`Collegamento al tuo Chrome (${where}) non riuscito: nella finestra di Chrome clicca "Consenti" sulla richiesta di debug remoto, poi ripeti. Dettaglio: ${firstLine(e)}`);
        } finally {
          this.humanActive--;
        }
        this.events.push(`collegato al tuo Chrome gia' aperto (${where}): stessi accessi e cookie, nessuna scheda nuova`);
      } else {
        this.httpBase = c.cdpUrl;
        const connect = () => chromium.connectOverCDP(c.cdpUrl, { timeout: 8000 });
        try {
          // un Chrome appena avviato dall'utente puo' metterci un attimo ad aprire la porta: si ricontrolla prima di avviarne uno
          let alive = await cdpAlive(c.cdpUrl);
          for (let k = 0; !alive && k < 3; k++) {
            await new Promise((r) => setTimeout(r, 500));
            alive = await cdpAlive(c.cdpUrl);
          }
          if (c.autoChrome && !alive) {
            await launchRealChrome({ cdpUrl: c.cdpUrl, chromePath: c.chromePath, profileDir: c.realProfileDir });
            this.events.push(`avviato Chrome reale (porta di debug, profilo ${c.realProfileDir}): resta aperto anche quando Colibri si chiude`);
          }
          this.browser = await connect();
        } catch (e) {
          throw new Error(`Nessun Chrome in ascolto su ${c.cdpUrl}. Avvialo con: npx -y github:t4zxxx1/colibri-mcp --chrome (oppure Chrome con --remote-debugging-port e un --user-data-dir dedicato). Dettaglio: ${firstLine(e)}`);
        }
      }
      this.ctx = this.browser.contexts()[0] || (await this.browser.newContext());
      // il Chrome e' dell'utente: si lavora nella scheda che sta guardando (CB_TAB=active) oppure in una scheda
      // vuota o nuova; solo le schede aperte da Colibri verranno chiuse all'uscita
      if (c.tab === 'active') this.page = await this.activePage();
      if (!this.page) {
        const blank = this.ctx.pages().find((p) => /^(about:blank|chrome:\/\/(newtab|new-tab-page)\/?)$/.test(p.url()));
        if (blank) this.page = blank;
        else {
          this.page = await this.ctx.newPage();
          this.owned.add(this.page);
          this.internal.add(this.page);
        }
      }
      // 0.5.34: only the current connection resets the session (an older one may be kept open by recover, see there)
      const b = this.browser;
      b.on('disconnected', () => { if (this.browser === b) this.reset(); });
    } else {
      fs.mkdirSync(c.profileDir, { recursive: true });
      const base = {
        headless: c.headless,
        viewport: c.headless ? { width: 1280, height: 800 } : null,
        acceptDownloads: true,
        // 0.5.34 (Codex, 21/12): with allowed domains no service worker: a navigation answered by a service worker is not
        // seen by the domain hook of the tab (the worker may fetch another host and return it as the page)
        serviceWorkers: c.allowed.length ? 'block' : 'allow',
        args: ['--no-first-run', '--no-default-browser-check', ...c.extraArgs],
      };
      const tries = c.chromePath ? [{ executablePath: c.chromePath }] : [{ channel: 'chrome' }, { channel: 'msedge' }, {}];
      let err;
      for (const t of tries) {
        try {
          this.ctx = await chromium.launchPersistentContext(c.profileDir, { ...base, ...t });
          break;
        } catch (e) {
          err = e;
          if (/ProcessSingleton|profile.*in use|already running|SingletonLock/i.test(String(e && e.message))) {
            throw new Error(`Il profilo ${c.profileDir} e' gia' aperto da un'altra finestra di Chrome: chiudila e riprova.`);
          }
        }
      }
      if (!this.ctx) throw new Error(`Impossibile avviare Chrome o Edge. Installa Google Chrome oppure indica il percorso nelle impostazioni dell'estensione. Dettaglio: ${firstLine(err)}`);
      this.page = this.ctx.pages()[0] || (await this.ctx.newPage());
    }
    this.ctx.setDefaultTimeout(8000);
    if (this.cfg.allowed.length && this.cfg.mode === 'launch') await this.ctx.route('**/*', this.routeGuard);
    // 0.5.34 (ottava revisione, M3): a connection made again during a call (crash, lost connection) has the call's route
    // before Colibri uses it; the route of the older connection is removed
    if (this.cfg.allowed.length && this.cfg.mode !== 'launch' && this.guardDepth) await this.routeSync();
    await this.ctx.addInitScript(MUT_INIT);
    // pagine gia' aperte nel Chrome dell'utente: l'osservatore si aggiunge subito, senza ricaricarle
    if (this.page) await within(this.page.evaluate(MUT_INIT), 2000).catch(() => {});
    // 0.5.34: an older connection kept open by recover (user's Chrome, allowed domains) neither resets nor adopts tabs
    const ctx = this.ctx;
    ctx.on('close', () => { if (this.ctx === ctx) this.reset(); });
    ctx.on('page', (p) => {
      if (this.ctx !== ctx) return;
      this.hook(p);
      this.newPages.push(p);
      this.bornAt.set(p, Date.now());
      // schede aperte mentre Colibri agisce (popup, target=_blank): sono sue
      if (this.acting) this.owned.add(p);
    });
    for (const p of this.ctx.pages()) this.hook(p, { existing: this.cfg.mode !== 'launch' });
  }

  reset() {
    this.policy.newGeneration();
    this.idleRead = null;
    this.inUse.clear();
    this.recovering.clear();
    this.cardCache = new WeakMap();
    this.opened = null;
    this.cache.clear();
    this.actionWindow.clear();
    this.pendingReads.clear();
    this.ctx = null;
    this.page = null;
    this.browser = null;
    this.last = null;
    this.owned = new Set();
  }

  /**
   * Scheda che l'utente sta guardando nel suo Chrome: finestra con il focus, poi scheda visibile, poi la piu'
   * recente secondo Chrome (/json/list e' ordinato per ultima attivazione; serve quando la finestra e' coperta).
   */
  async activePage() {
    if (!this.ctx) return null;
    const pages = this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p) && !this.internal.has(p));
    if (pages.length <= 1) return pages[0] || null;
    const st = await Promise.all(
      pages.map((p) => within(p.evaluate(() => [document.visibilityState === 'visible', document.hasFocus()]), 1500).catch(() => [false, false]))
    );
    const score = st.map(([vis, foc]) => (foc ? 4 : 0) + (vis ? 2 : 0));
    const best = Math.max(...score);
    let cand = pages.filter((_, k) => score[k] === best);
    if (cand.length > 1) {
      const rank = await this.recency(cand);
      if (rank) cand = cand.slice().sort((a, b) => (rank.get(a) ?? 1e9) - (rank.get(b) ?? 1e9));
      else cand = [cand[cand.length - 1]];
    }
    return cand[0];
  }

  /** Posizione delle schede nell'elenco di Chrome (0 = attivata per ultima), o null se l'elenco non e' disponibile. */
  async recency(pages) {
    if (!this.httpBase) return null;
    let list;
    try {
      const r = await fetch(new URL('/json/list', this.httpBase), { signal: AbortSignal.timeout(1500) });
      if (!r.ok) return null;
      list = (await r.json()).filter((t) => t.type === 'page').map((t) => t.id);
    } catch {
      return null;
    }
    const rank = new Map();
    await Promise.all(
      pages.map(async (p) => {
        let s;
        try {
          s = await within(this.ctx.newCDPSession(p), 1500);
          const { targetInfo } = await within(s.send('Target.getTargetInfo'), 1500);
          const i = list.indexOf(targetInfo.targetId);
          if (i >= 0) rank.set(p, i);
        } catch {}
        if (s) s.detach().catch(() => {});
      })
    );
    return rank.size ? rank : null;
  }

  /** Passa alla scheda che l'utente ha davanti (passo tab:"active" o scheda di lavoro chiusa dall'utente). */
  async useActive() {
    const p = await this.activePage();
    if (!p) return null;
    this.hook(p, { existing: this.cfg.mode !== 'launch' });
    // during a call the tab the user is looking at becomes the working tab: it is checked like the starting tab.
    // 0.5.34 (S4): it becomes the working tab only once the check is in place
    if (this.cfg.allowed.length && this.guardDepth && this.cfg.mode !== 'launch' && !this.internal.has(p)) {
      this.callGuarded.add(p);
      await this.guardPage(p);
    }
    this.page = p;
    this.last = null;
    await within(p.evaluate(MUT_INIT), 2000).catch(() => {});
    return p;
  }

  /**
   * Scheda bloccata o non piu' collegata ("No frame with given id", renderer fermo): se ne apre una nuova
   * sulla stessa pagina; se nemmeno il browser risponde ci si ricollega (cdp) o lo si riavvia (launch).
   */
  async recover() {
    const old = this.page;
    let url = '';
    try {
      url = old && !old.isClosed() ? old.url() : '';
    } catch {}
    this.last = null;
    this.blankAfterRecover = null;
    // 0.5.34 (Codex, 21/12): the address actually reloaded in the reopened tab ('' when the tab stays empty), for the message
    this.recoveredTo = '';
    let p = null;
    if (this.ctx) {
      try {
        p = await within(this.ctx.newPage(), 8000);
        this.internal.add(p);
        this.owned.add(p);
        this.hook(p);
        this.page = p;
        // la scheda dell'utente (cdp) resta aperta; le altre si chiudono senza aspettarle
        if (old && old !== p && !old.isClosed() && (this.owned.has(old) || this.cfg.mode === 'launch')) within(old.close(), 3000).catch(() => {});
      } catch {
        p = null;
      }
    }
    if (!p) {
      try {
        if (this.cfg.mode !== 'launch') {
          // 0.5.34 (Codex, 21/12): with allowed domains the old connection is left open. Closing it would release the domain
          // hook of every tab still loading on it (a background read, the reopened tab): a later redirect of those tabs to an
          // excluded host would be sent. A new connection is made; the old one ends with the process or with the browser.
          if (this.browser && !this.cfg.allowed.length) await within(this.browser.close(), 3000);
        } else if (this.ctx) await within(this.ctx.close(), 5000);
      } catch {}
      this.reset();
      p = await this.ensure();
    }
    // 0.5.34: an address outside the allowed domains is not reopened (no request to an excluded host)
    if (/^https?:/.test(url) && this.allowedUrl(url)) {
      // 0.5.34 (Q7): with allowed domains the reopened tab carries the hook before its first request (a redirect of that
      // address to an excluded host is not followed); without the hook it is not reopened. In the user's Chrome the hook is
      // released when no call is running, as for the tabs of a call.
      // 0.5.34 (S1, T1): from before the hook is installed until the reload ends the tab is protected like a running call:
      // a call that ends meanwhile does not release its hook
      if (this.cfg.allowed.length) this.recovering.add(p);
      let g = null;
      try {
        g = this.cfg.allowed.length ? await this.guardPage(p).catch(() => null) : null;
        if (this.cfg.allowed.length && !g) { this.blankAfterRecover = p; return p; }
        // the message says "restored on the same page" only when the reload went through (ottava revisione)
        if (await within(p.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 }), 16000).then(() => true, () => false)) this.recoveredTo = url;
        await this.settle(p, 4000, 200).catch(() => {});
      } finally {
        this.recovering.delete(p);
        if (g && this.cfg.mode !== 'launch') { if (this.guardDepth) this.callGuarded.add(p); else await this.unguard(p); }
      }
    }
    return p;
  }

  /** 0.5.34 (S3): the tab reopened after a crash stays empty when the allowed-domains hook could not be installed on it. */
  blankText() {
    return this.cfg.readEnglish ? 'tab reopened empty: the allowed-domains check could not be installed on it, open the address again'
      : "scheda riaperta vuota: non è stato possibile installare il controllo dei domini consentiti, apri di nuovo l'indirizzo";
  }

  // 0.5.34: a navigation Colibri starts to an address (browse_open, goto steps, browse_task url): the document skips the
  // browser's HTTP cache for this navigation only when fresh:true, when the site's identity changed in this session (login,
  // logout, a cookie set or removed) or when cookies go with the request. The HTTP cache keeps one copy per address, whoever
  // it was for (same rule as the background reads, cache-policy.js bypassFor). Links clicked in the page follow the usual cache.
  async navTo(page, u, fresh = false) {
    const navPage = page;
    const bypass = await this.policy.bypassFor(u, !!fresh);
    const ownGuard = bypass && !this.guards.get(navPage);
    const guard = bypass ? await this.guardPage(navPage, { install: true }) : null;
    if (guard) guard.bypass = true;
    let out = null;
    try {
      out = await this.nav(page, u);
      return out;
    } finally {
      if (guard) guard.bypass = false;
      if (out?.page && out.page !== navPage) { const rg = this.guards.get(out.page); if (rg) rg.bypass = false; }
      // a hook installed here only for the bypass does not stay on the tab (it stays in Colibri's own browser with allowed domains)
      if (ownGuard && !this.guardDepth && (this.cfg.mode !== 'launch' || !this.cfg.allowed.length)) await this.unguard(navPage);
    }
  }

  /** goto che regge le navigazioni interrotte (pagine che si ricaricano da sole) e le schede scollegate. */
  async nav(page, url, timeout = 30000) {
    for (let k = 0; ; k++) {
      // 0.5.33: the status of the main document, kept for the error an empty 4xx/5xx body causes in Chrome
      // (ERR_HTTP_RESPONSE_CODE_FAILURE carries no status)
      let status = 0, retryAfter = '';
      const p0 = page;
      const navStart = Date.now();
      const onResp = (r) => {
        try { if (r.request().isNavigationRequest() && r.frame() === p0.mainFrame()) { status = r.status(); retryAfter = r.headers()['retry-after'] || ''; } } catch {}
      };
      p0.on('response', onResp);
      try {
        const resp = await within(page.goto(url, { waitUntil: 'domcontentloaded', timeout }), timeout + 5000, 'pagina non risponde');
        return { page, resp };
      } catch (e) {
        const m = String((e && e.message) || e);
        if (/ERR_BLOCKED_BY_CLIENT/.test(m)) {
          const b = this.blockedSince(p0, navStart);
          if (b) throw this.outsideError(url, b);
        }
        if (/ERR_HTTP_RESPONSE_CODE_FAILURE/.test(m) && (status === 403 || status === 429)) throw this.refusedError(status, url, retryAfter);
        if (/ERR_TOO_MANY_REDIRECTS/.test(m)) throw this.redirectError('browser', url, url, 20);
        if (/ERR_HTTP_RESPONSE_CODE_FAILURE/.test(m))
          throw new Error(status ? 'HTTP '+status+' at '+hostOf(url)+'. Check the URL against links on the source page.'
            : 'Navigation failed at '+hostOf(url)+' (HTTP status unavailable). Check the URL against source links.');
        if (k >= 1 || /download is starting/i.test(m)) throw e;
        if (BROKEN.test(m)) {
          if (page === this.page) {
            const og = this.guards.get(page);
            page = await this.recover();
            // 0.5.34 (S2): with allowed domains the reopened tab is navigated only with its hook (redirect hops checked)
            if (this.cfg.allowed.length) {
              if (this.guardDepth && this.cfg.mode !== 'launch') this.callGuarded.add(page);
              await this.guardPage(page);
            }
            // 0.5.34 (N12): the reopened tab keeps the HTTP-cache bypass of this navigation
            if (og?.bypass) { const ng = await this.guardPage(page, { install: true }).catch(() => null); if (ng) ng.bypass = true; }
          } else throw e;
        } else if (/ERR_ABORTED|interrupted by another navigation|frame was detached/i.test(m)) await sleep(600);
        else throw e;
      } finally {
        p0.off('response', onResp);
      }
    }
  }

  /** Scheda di sfondo per ricerche e letture indipendenti: al massimo 3 insieme, la pagina attiva non cambia. */
  async bgPage(origin) {
    if (this.bgBusy >= 3) await new Promise((r) => this.bgQueue.push(r));
    this.bgBusy++;
    let p = null;
    try {
      await this.ensure();
      const idle = this.idleRead;
      if (origin && idle) {
        this.idleRead = null;
        const q = idle.page;
        if (idle.origin === origin && !q.isClosed() && q.url() === 'about:blank' && q.context() === this.ctx) return q;
        this.inUse.delete(q);
        await q.close().catch(() => {});
      }
      p = await within(this.ctx.newPage(), 10000, 'il browser non risponde');
      this.behind = true;
      this.internal.add(p);
      this.owned.add(p);
      this.inUse.add(p);
      this.hook(p);
      // 0.5.34 (R1): with allowed domains the hook is on before the first request, also in the user's Chrome between calls
      // (there the context route exists only during a call, and only this hook sees the hops of a redirect)
      if (this.cfg.allowed.length) await this.guardPage(p);
      return p;
    } catch (e) {
      if (p) { this.inUse.delete(p); await p.close().catch(() => {}); }
      this.bgDone();
      throw e;
    }
  }

  // Without a window, a tab opened after the page in use leaves it behind, and on Linux Chrome then draws it once a second: every
  // click and every scroll would wait for that. With a window nothing is moved: it would come up over what the user is doing.
  async toFront() {
    if (!this.behind || this.cfg.mode !== 'launch' || !this.cfg.headless || !this.page || this.page.isClosed()) return;
    this.behind = false;
    await within(this.page.bringToFront(), 1000).catch(() => {});
  }

  // The browser owns HTTP freshness. Keep at most one *empty* renderer, only
  // in our own headless context. A failed cleanup always discards the tab.
  async releaseRead(p, url) {
    if (url && this.cfg.mode==='launch' && this.cfg.headless && this.cfg.reuseTab &&
        !this.idleRead && !this.readers.has(p) && !p.isClosed() && p.url()===url && p.frames().length===1) {
      try {
        const eligible = await within(p.evaluate(() =>
          !window.name && !sessionStorage.length && !window.opener &&
          !document.querySelector('input[type=password],iframe,embed,object') &&
          !!document.querySelector('link[rel~=stylesheet][href],script[src],img[src]')), 1000);
        if (eligible) {
          await p.goto('about:blank', {timeout:1500});
          const cdp=await within(p.context().newCDPSession(p),1000);
          try { await within(cdp.send('Page.resetNavigationHistory'),1000); }
          finally { await cdp.detach().catch(()=>{}); }
          if (!this.idleRead && this.ctx===p.context() && p.url()==='about:blank' && !p.isClosed()) {
            this.recycled.add(p);
            this.idleRead={page:p, origin:new URL(url).origin};
            this.bgDone();
            return;
          }
        }
      } catch {}
    }
    await this.bgClose(p);
  }

  async bgClose(p) {
    if (p) this.inUse.delete(p);
    if (p && !p.isClosed()) await within(p.close(), 3000).catch(() => {});
    // 0.5.32 (d7): a lab tab gave its slot back when it was opened
    if (p && this.freeSlot?.has(p)) { this.freeSlot.delete(p); return; }
    this.bgDone();
  }

  /** 0.5.32 (d7): a background tab that loads nothing from the network (the DOM lab) gives its slot back to page loads. */
  releaseSlot(p) {
    (this.freeSlot || (this.freeSlot = new WeakSet())).add(p);
    this.bgDone();
  }

  bgDone() {
    this.bgBusy = Math.max(0, this.bgBusy - 1);
    const next = this.bgQueue.shift();
    if (next) next();
  }

  // schede aperte da un clic: la prima utile diventa attiva, ma solo se l'ha aperta un clic (o tasto) del passo
  // in corso dalla scheda attiva. Le altre (pubblicita' durante un goto, popup di sfondo) restano in sfondo o,
  // se vuote o pubblicitarie e aperte da Colibri, si chiudono.
  async adoptNewPages(act = 'click', from = this.page, since = 0) {
    // 0.5.34 (Codex, 21/12): a tab Colibri is opening in place of one opened by the page is waited for
    // (nona revisione, N1) also those started while waiting: an orphan's branch registers the tab it opens before it ends
    for (const t0 = Date.now(); this.pendingOpen.size && Date.now() - t0 < 20000;)
      await within(Promise.allSettled([...this.pendingOpen]), Math.max(1, 20000 - (Date.now() - t0))).catch(() => {});
    const list = this.newPages.filter((p) => !p.isClosed() && !this.internal.has(p));
    this.newPages = [];
    const notes = [];
    let keep = null;
    const userAct = /^(click|press|pick)$/.test(act);
    const opener = async (p) => within(p.opener(), 1500).catch(() => null);
    const cands = [];
    for (const p of list) {
      if (!userAct || (this.bornAt.get(p) || 0) < since) continue;
      const o = await opener(p);
      // target=_blank e' noopener per default: opener nullo vale come aperta dalla scheda attiva
      if (o === from || o === null) cands.push(p);
    }
    for (const p of list) if (this.reroutes.has(p)) await within(this.reroutes.get(p), 20000).catch(() => {});
    for (const p of cands) {
      await p.waitForLoadState('domcontentloaded', { timeout: 8000 }).catch(() => {});
      // redirect di affiliazione o popup che parte vuoto: si lascia il tempo di arrivare alla pagina vera
      if (isJunkUrl(p.url())) await p.waitForURL((u) => !isJunkUrl(String(u)), { timeout: 4000, waitUntil: 'commit' }).catch(() => {});
    }
    let bg = 0;
    // 0.5.34: with allowed domains, a tab opened by the page that is outside them (or on the browser's error page after a
    // blocked navigation) is never adopted nor read; Colibri closes it when it opened during its action
    if (this.cfg.allowed.length) {
      for (const p of list) {
        if (p.isClosed() || (this.bornAt.get(p) || 0) < since) continue;
        const u = p.url();
        const outside = /^https?:/i.test(u) && !this.allowedUrl(u);
        const blocked = /^chrome-error:/.test(u) ? this.blockedSince(p, 0) || this.blockedSince(null, since || 0) : '';
        const unchecked = this.unchecked.has(p) || (/^chrome-error:/.test(u) && !blocked && !this.reroutes.has(p) && !this.substitutes.has(p));
        if (!outside && !blocked && !unchecked) continue;
        const h = hostOf(outside ? u : blocked) || '?';
        const mine = this.owned.has(p);
        if (unchecked && !outside && !blocked) notes.push(this.cfg.readEnglish ? `a tab opened by the page could not be checked against the allowed domains: its request was not sent, not used${mine ? ', closed' : ''}`
          : `una scheda aperta dalla pagina non si e' potuta controllare con i domini consentiti: la sua richiesta non e' partita, non usata${mine ? ', chiusa' : ''}`);
        else notes.push(this.cfg.readEnglish ? `a tab opened by the page went to ${h}, outside the allowed domains: not used${mine ? ', closed' : ''}`
          : `una scheda aperta dalla pagina e' andata su ${h}, fuori dai domini consentiti: non usata${mine ? ', chiusa' : ''}`);
        if (mine) await p.close().catch(() => {});
        const k = cands.indexOf(p);
        if (k >= 0) cands.splice(k, 1);
      }
    }
    for (const p of list) {
      if (p.isClosed()) continue;
      const junk = isJunkUrl(p.url()) && this.owned.has(p);
      if (cands.includes(p)) {
        if (junk) {
          notes.push(this.cfg.readEnglish ? `closed a useless tab (${hostOf(p.url()) || 'empty'})` : `chiusa scheda inutile (${hostOf(p.url()) || 'vuota'})`);
          await p.close().catch(() => {});
        } else keep = p;
      } else if (junk) await p.close().catch(() => {});
      else bg++;
    }
    if (keep) {
      this.page = keep;
      await keep.bringToFront().catch(() => {});
      notes.push(this.cfg.readEnglish ? `new tab opened, now active (${keep.url()})` : `aperta nuova scheda, ora attiva (${keep.url()})`);
    } else if (bg) notes.push(this.cfg.readEnglish ? `${bg} tab opened by the page in the background, not active (tab:"list" to see it)` : `${bg} scheda aperta dalla pagina in sfondo, non attiva (tab:"list" per vederla)`);
    return notes;
  }

  // schede di sfondo aperte da Colibri: via le vuote, le doppie, quelle pubblicitarie e oltre le 3 piu' recenti
  async tidyTabs() {
    if (!this.ctx) return '';
    const bg = this.ctx.pages().filter((p) => !p.isClosed() && p !== this.page && this.owned.has(p) && !this.inUse.has(p));
    const seen = new Set([this.page && this.page.url()]);
    let n = 0;
    for (const p of bg) {
      const u = p.url();
      if (isJunkUrl(u) || seen.has(u)) {
        await p.close().catch(() => {});
        n++;
      } else seen.add(u);
    }
    const rest = bg.filter((p) => !p.isClosed());
    for (const p of rest.slice(0, Math.max(0, rest.length - 3))) {
      await p.close().catch(() => {});
      n++;
    }
    return n ? `chiuse ${n} schede di sfondo (vuote, doppie, pubblicita' o oltre le 3 piu' recenti)` : '';
  }

  // existing: a tab that was already open in the user's Chrome (found when Colibri connects, or the tab the user is looking at):
  // never "opened by the page", so it gets no domain hook here (Q1: the call counter now goes up before ensure())
  hook(p, { existing = false } = {}) {
    if (this.hooked.has(p)) return;
    this.hooked.add(p);
    // 0.5.34: in Colibri's own browser every tab carries the domain hook; in the user's Chrome only while Colibri drives it.
    // The first request of a tab opened by the page is checked by the context route (routeGuard), before this hook exists;
    // a tab found outside the allowed domains here is reported (and closed in Colibri's own browser).
    if (this.cfg.allowed.length && !this.internal.has(p) && !existing && (this.cfg.mode === 'launch' || this.guardDepth)) {
      if (this.cfg.mode !== 'launch') this.callGuarded.add(p);
      this.guardPage(p).then(() => {
        const u = p.url();
        if (!p.isClosed() && /^https?:/.test(u) && !this.allowedUrl(u)) {
          this.events.push(this.cfg.readEnglish ? `a tab opened by the page went to ${hostOf(u)}, outside the allowed domains${this.cfg.mode === 'launch' ? ': closed' : ''}`
            : `una scheda aperta dalla pagina e' andata su ${hostOf(u)}, fuori dai domini consentiti${this.cfg.mode === 'launch' ? ': chiusa' : ''}`);
          if (this.cfg.mode === 'launch') p.close().catch(() => {});
        }
      }).catch(() => {});
    }
    // renderer morto (memoria, crash): ogni evaluate resterebbe appeso, la scheda va riaperta
    p.on('crash', () => this.crashed.add(p));
    const net = new Map();
    this.net.set(p, net);
    const SKIP = /^(websocket|eventsource|ping|media|manifest|other)$/;
    const TRACK = /google-analytics|googletagmanager|doubleclick|matomo|piwik|hotjar|clarity\.ms|facebook\.net|connect\.facebook|analytics|\/collect\?|newrelic|nr-data|sentry|bugsnag|datadog|cookiebot|iubenda|onetrust|recaptcha|gstatic/i;
    // net.last: ultimo inizio/fine di una richiesta rilevante (per la finestra di quiete dopo la risposta)
    net.last = 0;
    const end = (r) => {
      if (net.delete(r)) net.last = Date.now();
    };
    p.on('request', (r) => {
      if (r.isNavigationRequest() && r.resourceType() === 'document') {
        try {
          if (r.frame() === p.mainFrame()) {
            net.refused = 0;
            net.documentUrl = null;
            // 0.5.34: the private / no-store mark belongs to the document, not to the tab: a new main document starts unmarked
            // (the first hop only; a redirect keeps the mark of the hop before it)
            let first = true;
            try { first = !r.redirectedFrom(); } catch {}
            if (first) this.privatePages.delete(p);
          }
        } catch {}
      }
      if (!SKIP.test(r.resourceType()) && !TRACK.test(r.url())) net.set(r, (net.last = Date.now()));
      this.policy.onRequest(p, r);
    });
    // Record a refusal on the document or a data request. A failing
    // thumbnail alone does not establish a rate limit on pagination.
    p.on('response', r => {
      // Only a completed GET navigation can represent a reusable search
      // result. A POST receipt or pushState URL may have no GET equivalent.
      if (r.request().resourceType() === 'document' && r.status() === 200 && r.request().method() === 'GET') {
        try {
          if (r.frame() === p.mainFrame()) net.documentUrl = r.url();
        } catch {}
      }
      // 0.5.34: status of the main document, so that a 403/429 page is reported as the site's answer, not as a blocked browser
      try {
        if (r.request().isNavigationRequest() && r.frame() === p.mainFrame() && !(r.status() >= 300 && r.status() < 400)) {
          net.docStatus = r.status();
          net.retryAfter = r.headers()['retry-after'] || '';
        }
      } catch {}
      // 0.5.34: whether a copy of this page may be reused is decided by this.policy (main document, frames, xhr and fetch,
      // cookies and authorization); privatePages only keeps a page marked private or no-store out of the shortcuts below
      const cc = r.request().resourceType()==='document' ? r.headers()['cache-control'] || '' : '';
      if (/\b(private|no-store)\b/i.test(cc)) this.privatePages.add(p);
      try {
        if (r.request().resourceType() === 'document' && r.frame() === p.mainFrame() && !(r.status() >= 300 && r.status() < 400))
          this.docPrivacy.set(p, { priv: /\bprivate\b/i.test(cc), noStore: /\bno-store\b/i.test(cc) });
      } catch {}
      this.policy.onResponse(p, r);
      if ([403,429].includes(r.status()) && ['xhr','fetch','document'].includes(r.request().resourceType()))
        net.refused = r.status();
    });
    p.on('requestfinished', end);
    p.on('requestfailed', end);
    p.on('framenavigated', (f) => {
      if (f === p.mainFrame()) {
        if (this.opened?.page === p) this.opened = null;
        this.actionWindow.clear(p);
        this.cardCache.delete(p);
        this.interacted.delete(p);
        this.typed.delete(p);
        this.delayed.delete(p);
        net.clear();
        this.navAt.set(p, Date.now());
      }
    });
    p.on('dialog', async (d) => {
      const type = d.type();
      const msg = d.message().replace(/\s+/g, ' ').slice(0, 200);
      const accept = type === 'alert' || type === 'beforeunload' || this.dialogAccept;
      const answer = this.dialogText;
      this.dialogAccept = false;
      this.dialogText = undefined;
      const typed = accept && type === 'prompt' && answer !== undefined;
      try {
        if (typed) await d.accept(answer);
        else if (accept) await d.accept();
        else await d.dismiss();
      } catch {}
      this.events.push(
        `finestra ${type} "${msg}" -> ${accept ? 'accettata' : 'annullata'}` +
          (typed ? ` con il testo "${String(answer).slice(0, 60)}"` : '') +
          (accept && type === 'prompt' && !typed ? ' senza testo (per scriverlo: {"dialog":"accept","text":"...","confirm":true} poi ripeti l\'azione)' : '') +
          (!accept ? ` (per accettarla: passo {"dialog":"accept"${type === 'prompt' ? ',"text":"..."' : ''},"confirm":true} poi ripeti l'azione)` : '')
      );
    });
    p.on('download', (dl) => {
      const job = (async () => {
        const raw = dl.suggestedFilename() || 'download';
        const name = raw.replace(/[\\/:*?"<>|]/g, '_');
        fs.mkdirSync(this.cfg.downloadsDir, { recursive: true });
        const ext = path.extname(name);
        let target = path.join(this.cfg.downloadsDir, name);
        for (let i = 1; fs.existsSync(target); i++) target = path.join(this.cfg.downloadsDir, `${path.basename(name, ext)} (${i})${ext}`);
        await dl.saveAs(target);
        let extra = '';
        if (/\.pdf$/i.test(target)) {
          try {
            const r = pdfText(target);
            this.lastPdf = { file: target, ...r };
            if (r.text) extra = ` (PDF, ${r.pages} pag., ${r.text.length} caratteri: browse_read mode "pdf")`;
          } catch {}
        }
        this.events.push(`download salvato: ${target}${extra}`);
      })().catch((e) => this.events.push('download fallito: ' + firstLine(e)));
      this.pending.add(job);
      job.finally(() => this.pending.delete(job));
    });
  }

  framePrefix(f) {
    if (f === f.page().mainFrame()) return '';
    let id = this.frameIds.get(f);
    if (!id) {
      id = 'f' + ++this.frameN;
      this.frameIds.set(f, id);
    }
    return id;
  }

  // 0.5.34: a CDP Fetch hook on the documents of a page Colibri drives. With CB_ALLOWED_DOMAINS, a document request
  // (navigation, redirect hop, frame) to a host outside them is refused before it is sent; with bypass, the document skips
  // the browser's HTTP cache (Cache-Control: no-cache on the request) for fresh:true and for reads that carry an identity.
  // Subresources (images, scripts, styles, xhr) are not filtered: the perimeter is the documents.
  /** 0.5.34 (Codex, 21/12): the address a tab opened by the page wanted to load (its first request was not sent, see
   *  routeGuard), opened in a tab of Colibri's own that carries the hook before its first request. The tab counts as opened
   *  by the page (adopted after the action like a popup). */
  openInstead(o) {
    const job = (async () => {
      const p = await within(this.ctx.newPage(), 10000);
      this.owned.add(p);
      this.substitutes.add(p);
      if (this.cfg.mode !== 'launch') this.callGuarded.add(p);
      const g = await within(this.guardPage(p), 8000).catch(() => null);
      if (!g || !g.active) { this.unchecked.add(p); return; }
      await p.goto(o.url, { referer: o.referer, waitUntil: 'commit', timeout: 15000 }).catch(() => {});
    })().catch(() => {});
    this.pendingOpen.add(job);
    job.finally(() => this.pendingOpen.delete(job));
  }

  /** 0.5.34 (Codex, 21/12): CDP session on a tab of the context, for browser-wide target queries. */
  async targetSession() {
    // the browser's own session first (user's Chrome); else the first tab that answers, a crashed one skipped (nona revisione, N2)
    if (this.browser?.newBrowserCDPSession) {
      const cs = await within(this.browser.newBrowserCDPSession(), 3000).catch(() => null);
      if (cs) return cs;
    }
    for (const p of new Set([this.page, ...(this.ctx?.pages() || [])])) {
      if (!p || p.isClosed() || this.crashed.has(p)) continue;
      const cs = await within(this.ctx.newCDPSession(p), 3000).catch(() => null);
      if (cs) return cs;
    }
    return null;
  }

  /** 0.5.34 (Codex, 21/12): tabs opened by a page whose first request has not been sent yet (see routeGuard): an empty page
   *  target with an opener. */
  async orphanTargets() {
    let cs = null;
    try {
      cs = await this.targetSession();
      if (!cs) return [];
      const { targetInfos } = await within(cs.send('Target.getTargets'), 3000);
      return targetInfos.filter((t) => t.type === 'page' && t.url === '' && t.openerId);
    } catch { return []; } finally { if (cs) await within(cs.detach(), 2000).catch(() => {}); }
  }

  /** 0.5.34 (ottava revisione, M2): CDP target ids of the tabs Colibri drives (working tab, tabs of the call, its own tabs). */
  async ownTargetIds() {
    // only tabs of the current connection (a connection made again keeps the older tabs in callGuarded)
    const tabs = [...new Set([this.page, ...this.callGuarded, ...this.owned])].filter((q) => q && !q.isClosed() && q.context() === this.ctx);
    const ids = await Promise.all(tabs.map(async (q) => {
      if (this.targetIds.has(q)) return this.targetIds.get(q);
      let cs = null;
      try {
        cs = await within(this.ctx.newCDPSession(q), 3000);
        const id = (await within(cs.send('Target.getTargetInfo'), 3000)).targetInfo.targetId;
        this.targetIds.set(q, id);
        return id;
      } catch { return null; } finally { if (cs) await within(cs.detach(), 2000).catch(() => {}); }
    }));
    return new Set(ids.filter(Boolean));
  }

  async closeTargets(list) {
    if (!list.length) return;
    let cs = null;
    try {
      cs = await this.targetSession();
      for (const t of list) await within(cs.send('Target.closeTarget', { targetId: t.targetId }), 3000).catch(() => {});
    } catch {} finally { if (cs) await within(cs.detach(), 2000).catch(() => {}); }
  }

  /** 0.5.34 (Codex, 21/12): the caller acted on the tab and asks for its own address. */
  actedOn(url) {
    const t = this.page;
    return !!t && !t.isClosed() && this.matchesTab(url) && this.interacted.get(t) === t.url();
  }

  typedOn(url) {
    const t = this.page;
    return !!t && !t.isClosed() && this.matchesTab(url) && this.typed.get(t) === t.url();
  }

  /** 0.5.34 (Codex, 21/12): said when a read by url of the tab's own address after an action came from the address (fresh, or
   *  a page that may not be reused): text modes, records (fields) and the lab (js, outline) alike. */
  bypassNote(fresh) {
    return this.cfg.readEnglish ? '[read again from the address' + (fresh ? ' (fresh)' : ' (page not reusable)') + ': the filters and actions in the tab are not included; omit url to read the tab]'
      : '[riletta dall\'indirizzo' + (fresh ? ' (fresh)' : ' (pagina non riutilizzabile)') + ': filtri e azioni della scheda non inclusi; ometti url per leggere la scheda]';
  }

  /** 0.6.0: said when the open tab is at the address just read again and the same read gives something else there. */
  gapNote() {
    return this.cfg.readEnglish ? '[read again from the address: the open tab gives something that this answer does not have; omit url to read the tab]'
      : '[riletta dall\'indirizzo: la scheda aperta dà qualcosa che in questa risposta non c\'è; ometti url per leggere la scheda]';
  }

  /** The open tab is at this address (it may not answer for it: no-store, private, fresh). */
  atTab(url) {
    const t = this.page, bare = (u) => String(u).replace(/#(?![/!]).*$/, '');
    return !!t && !t.isClosed() && bare(t.url()) === bare(url);
  }

  /** How much longer (ms) a page read again from the address of the open tab may need to become what the tab is: the time the tab took from its load
   *  to its last change, less the time the page has had; 3 s at most, 1.2 s after an action in the tab (its last change is then the caller's).
   *  whole: that was all the time it took. Changes inside frames and shadow roots are not recorded: there the age of the tab counts. */
  async timeAsTab(page) {
    const [tab, now] = await Promise.all([this.page, page].map((p) => within(p.evaluate(() => {
      const load = performance.getEntriesByType('navigation')[0]?.loadEventEnd || 0;
      return { had: performance.now() - load, took: Math.max(0, (window.__cbMut || 0) - load),
        nested: !!document.querySelector('iframe,frame') || [...document.querySelectorAll('*')].some((e) => e.shadowRoot) };
    }), 3000).catch(() => null)));
    if (!tab || !now) return { ms: 1200, whole: false };
    const need = Math.max(0, (tab.nested ? tab.had : tab.took) + 500 - now.had), most = this.actedOn(this.page.url()) ? 1200 : 3000;
    return { ms: Math.min(need, most), whole: need <= most };
  }

  /** The text, table, cards, find and record reads of the address of the open tab. probe(page) = what the read takes from a page: compared, never
   *  returned. While the page waits it sends nothing (holdPage). true = the tab gives something that the page does not. */
  async asTab(page, u, fresh, probe) {
    if (!this.atTab(u) || this.page === page || page.isClosed() || !this.atTab(page.url())) return false;
    const lines = (x) => (typeof x === 'string' ? x.split('\n').map((l) => noRefs(l).replace(/\s+/g, ' ').trim()).filter(Boolean) : x && typeof x === 'object' ? Object.values(x).flatMap(lines) : []);
    const take = (p) => within(probe(p), 8000).then(lines, () => null);
    const t0 = Date.now(), time = await this.timeAsTab(page);
    let first = null;
    for (;;) {
      const tab = this.page, [want, got] = await Promise.all([take(tab), take(page)]);
      if (!want || tab !== this.page) return false;
      if (got) {
        const left = got.reduce((m, l) => m.set(l, (m.get(l) || 0) + 1), new Map());
        if (want.every((l) => { const n = left.get(l) || 0; left.set(l, n - 1); return n > 0; })) return false;
      }
      if (first === null) { first = want.join('\n'); await this.holdPage(page); }
      // a tab that never stands still (a clock) is not run after
      if (Date.now() - t0 >= Math.min(time.ms, want.join('\n') === first ? 3000 : 1200)) return !fresh || !time.whole;
      await new Promise((ok) => setTimeout(ok, 120));
    }
  }

  noteBlock(page, url) {
    const at = Date.now();
    this.blocks.push({ page, url, at });
    if (this.blocks.length > 50) this.blocks.shift();
    const g = page && this.guards.get(page);
    if (g) { if (g.blocked[g.blocked.length - 1] !== url) g.blocked.push(url); g.blockedAt = at; }
  }

  /** The last navigation of this tab stopped by the allowed domains since `since` (ms), or ''. */
  blockedSince(page, since) {
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      if (b.at < since) break;
      if (!b.page || b.page === page) return b.url;
    }
    return '';
  }

  async guardPage(p, { bypass = false, getOnly = false, install = bypass || getOnly } = {}) {
    if (!p || p.isClosed()) return null;
    let g = this.guards.get(p);
    if (!g) {
      if (!this.cfg.allowed.length && !install) return null;
      g = { bypass: false, blocked: [], client: null };
      this.guards.set(p, g);
      // 0.5.34 (R1): whoever finds the hook being installed waits until it is active (see the else branch below)
      let ready;
      g.ready = new Promise((ok, ko) => { ready = { ok, ko }; });
      g.ready.catch(() => {});
      try {
        const client = g.client = await p.context().newCDPSession(p);
        client.on('Fetch.requestPaused', ({ requestId, request, resourceType }) => {
          let out;
          if (resourceType !== 'Document') {
            // only in a page opened for a check (CHECK_TYPES): what it would send by a way that checkPage does not see (a worker) waits
            // unanswered and goes with the tab
            if (g.getOnly && !/^(GET|HEAD|OPTIONS)$/i.test(request.method)) { g.held = true; return; }
            out = client.send('Fetch.continueRequest', { requestId });
          } else if (g.quiet) {
            // and it stays where it is, with its frames
            if (request.method !== 'GET') g.stopped = true;
            out = client.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' });
          } else if (/^https?:/i.test(request.url) && !this.allowedUrl(request.url)) {
            this.noteBlock(p, request.url);
            out = client.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
          } else if (g.getOnly && request.method !== 'GET') {
            // a page that submits its own form while it is only being checked: the request is not sent, the page stays as it is
            g.stopped = true;
            out = client.send('Fetch.failRequest', { requestId, errorReason: 'Aborted' });
          } else if (g.bypass && request.method === 'GET') {
            const headers = Object.entries(request.headers || {}).filter(([k]) => !/^(cache-control|pragma)$/i.test(k)).map(([name, value]) => ({ name, value: String(value) }));
            headers.push({ name: 'Cache-Control', value: 'no-cache' }, { name: 'Pragma', value: 'no-cache' });
            out = client.send('Fetch.continueRequest', { requestId, headers });
          } else out = client.send('Fetch.continueRequest', { requestId });
          out.catch(() => {});
        });
        await client.send('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Request' }] });
        // 0.5.34 (Codex, 21/12): in the user's Chrome a registered service worker could answer the tab's navigations out of the
        // hook's sight: while the hook is on, the tab's requests skip service workers (released with the hook)
        // (the bypass is effective only with the Network domain enabled on this session; no body is kept). The hook counts
        // as active only once the bypass is on (ottava revisione): an error leaves the tab unchecked.
        if (this.cfg.allowed.length) {
          await client.send('Network.enable', { maxTotalBufferSize: 0, maxResourceBufferSize: 0 });
          await client.send('Network.setBypassServiceWorker', { bypass: true });
        }
        g.active = true;
        ready.ok();
      } catch (e) {
        ready.ko(e);
        if (this.guards.get(p) === g) this.guards.delete(p);
        if (this.cfg.allowed.length) throw e;
        return null;
      }
    } else if (g.ready) {
      // a tab hooked by the context listener (hook) and then by its reader: the reader starts only once the hook is active
      try { await g.ready; } catch (e) { if (this.cfg.allowed.length) throw e; return null; }
    }
    if (getOnly && !g.getOnly) await this.widen(g);
    g.bypass = !!bypass;
    g.getOnly = !!getOnly;
    g.stopped = g.held = false;
    return g;
  }

  /** 0.5.34: a page of the laboratory (loadReadPage watch or getOnly) has been copied and stays open to see whether a text appears: from now on
   *  it only reads and does not move, nor do its frames; what it loads with GET goes on. false = it cannot be kept so, and is closed. */
  async holdPage(p) {
    const g = this.guards.get(p);
    if (!g?.active || !this.readers.has(p)) return false;
    try {
      if (!g.getOnly) {
        g.getOnly = true;
        await within(this.widen(g), 3000);
        p.on('popup', (w) => { w.close().catch(() => {}); });
      }
      g.quiet = true;
      const hush = () => { window.__cbQuiet = true; };
      await p.addInitScript(hush);
      const done = await Promise.all(p.frames().map((f) => within(f.evaluate(hush), 3000).then(() => true, () => f.isDetached())));
      return done.every(Boolean);
    } catch { return false; }
  }

  /** What a page that only reads could send passes through its hook too (CHECK_TYPES). */
  widen(g) {
    return g.client.send('Fetch.enable', { patterns: CHECK_TYPES.map((resourceType) => ({ urlPattern: '*', resourceType, requestStage: 'Request' })) });
  }

  async unguard(p) {
    const g = p && this.guards.get(p);
    if (!g) return;
    // 0.5.34 (R1): a background tab of Colibri (a read, a group, a search) keeps its hook until it is closed. The context
    // listener hooks it before bgPage marks it, so a call that ends while the read runs must not release it.
    if (this.inUse.has(p) || this.recovering.has(p)) return;
    this.guards.delete(p);
    // bounded (ottava revisione): a tab that crashed, or one of a connection made again, may never answer; the end of the
    // call does not wait for those (nona revisione, N5), the release still runs
    const release = async () => {
      if (g.ready) await within(g.ready, 3000).catch(() => {});
      if (g.client) await within(g.client.send('Fetch.disable'), 2000).catch(() => {});
      if (g.client) await within(g.client.detach(), 2000).catch(() => {});
    };
    if (p.isClosed() || this.crashed.has(p) || p.context() !== this.ctx) release().catch(() => {});
    else await release();
  }

  /** In the user's own Chrome the hook lives only while Colibri drives the tab; in its own browser it stays. */
  /** 0.5.34: the context route follows guardDepth; install and release run one after the other, each looking at the depth
   *  when it runs, so a call that starts while another is being released always ends up with the route. */
  routeSync() {
    this.routeOp = (this.routeOp || Promise.resolve()).then(async () => {
      const want = this.guardDepth > 0 && this.cfg.allowed.length && this.cfg.mode !== 'launch' && this.ctx;
      if (want && this.routed !== this.ctx) {
        if (this.routed) { const r = this.routed; this.routed = null; await within(r.unroute('**/*', this.routeGuard), 3000).catch(() => {}); }
        if (await this.ctx.route('**/*', this.routeGuard).then(() => true, () => false)) this.routed = this.ctx;
      } else if (!want && this.routed) {
        const r = this.routed;
        this.routed = null;
        await within(r.unroute('**/*', this.routeGuard), 3000).catch(() => {});
      }
    }).catch(() => {});
    return this.routeOp;
  }

  async guardWhile(fn, { fresh = false } = {}) {
    if (!this.cfg.allowed.length && !fresh) return fn();
    // the depth goes up before any wait: a call being released at the same time sees it and leaves hook and route in place
    if (!this.guardDepth) this.callStart = Date.now();
    this.guardDepth = (this.guardDepth || 0) + 1;
    let p = null, g = null, before = 0;
    try {
      p = await this.ensure();
      // fresh: the hook is installed even without allowed domains; openTab turns the bypass on for its navigation only
      g = await this.guardPage(p, { bypass: fresh });
      if (g) g.bypass = false;
      before = g ? g.blocked.length : 0;
      // 0.5.34 (N11): in the user's Chrome the starting tab of every call is released when the outermost call ends, also when
      // two calls overlap (a list of tabs during an action)
      if (g && this.cfg.mode !== 'launch') this.callGuarded.add(p);
      await this.routeSync();
      const out = await fn();
      const gone = g ? g.blocked.slice(before) : [];
      if (gone.length && typeof out === 'string') {
        const hosts = [...new Set(gone.map(hostOf))].join(', ');
        return out + '\n' + (this.cfg.readEnglish ? `[navigation to ${hosts} blocked: outside the allowed domains (${this.cfg.allowed.join(', ')}); no request was sent there]`
          : `[navigazione verso ${hosts} bloccata: fuori dai domini consentiti (${this.cfg.allowed.join(', ')}); nessuna richiesta inviata]`);
      }
      return out;
    } finally {
      // nested calls (a task's "before" steps) keep the hook until the outer one ends; a call that starts during the release
      // takes over the tabs not yet released
      if (--this.guardDepth === 0 && (this.cfg.mode !== 'launch' || !this.cfg.allowed.length)) {
        const tabs = [...new Set([p, this.page, ...this.callGuarded])].filter(Boolean);
        this.callGuarded.clear();
        for (let k = 0; k < tabs.length; k++) {
          if (this.guardDepth) { for (const t of tabs.slice(k)) this.callGuarded.add(t); break; }
          await this.unguard(tabs[k]);
        }
        await this.routeSync();
      }
    }
  }

  outsideError(from, to, how = 'redirect') {
    const nav = how === 'navigation';
    const same = hostOf(from) === hostOf(to);
    const e = new Error(same ? (this.cfg.readEnglish
      ? `${hostOf(to)} is outside the allowed domains (${this.cfg.allowed.join(', ')}): not read, no request was sent to it`
      : `${hostOf(to)} e' fuori dai domini consentiti (${this.cfg.allowed.join(', ')}): non letto, nessuna richiesta inviata`) : this.cfg.readEnglish
      ? `${nav ? 'Navigation' : 'Redirect'} from ${hostOf(from)} to ${hostOf(to)} ${nav ? 'blocked' : 'not followed'}: ${hostOf(to)} is outside the allowed domains (${this.cfg.allowed.join(', ')}); no request was sent to it`
      : `${nav ? 'Navigazione' : 'Redirect'} da ${hostOf(from)} a ${hostOf(to)} ${nav ? 'bloccata' : 'non seguito'}: ${hostOf(to)} e' fuori dai domini consentiti (${this.cfg.allowed.join(', ')}); nessuna richiesta inviata`);
    e.outside = true;
    return e;
  }

  refusedText(status, url, retryAfter) {
    const host = hostOf(url);
    const ra = String(retryAfter || '').trim();
    const wait = ra ? (/^\d+$/.test(ra) ? ra + ' s' : ra) : '';
    if (this.cfg.readEnglish) return status === 429
      ? `HTTP 429 at ${host}: rate limit set by the site${wait ? '; Retry-After: ' + wait : ''}; Colibri did not retry. Wait before reading ${host} again.`
      : `HTTP ${status} at ${host}: the site refused access${wait ? ' (Retry-After: ' + wait + ')' : ''}; Colibri did not retry.`;
    return status === 429
      ? `HTTP 429 da ${host}: limite di richieste impostato dal sito${wait ? '; Retry-After: ' + wait : ''}; Colibri non ha riprovato. Attendi prima di rileggere ${host}.`
      : `HTTP ${status} da ${host}: accesso rifiutato dal sito${wait ? ' (Retry-After: ' + wait + ')' : ''}; Colibri non ha riprovato.`;
  }

  refusedError(status, url, retryAfter) {
    const e = new Error(this.refusedText(status, url, retryAfter));
    e.refused = status;
    return e;
  }

  // 0.5.34: a redirect loop or a chain longer than 10 hops stops the read (no second attempt in another mode)
  redirectError(kind, from, at, requests) {
    const en = this.cfg.readEnglish;
    // 0.5.34: the address of a loop is shown without query and fragment (they may carry tokens)
    at = bareUrl(at);
    const e = new Error(kind === 'loop'
      ? (en ? `Redirect loop at ${at} (stopped after ${requests} requests)` : `Ciclo di redirect su ${at} (fermato dopo ${requests} richieste)`)
      : kind === 'browser'
        ? (en ? `Redirect loop or too many redirects at ${hostOf(from)}: the browser stopped after 20 hops; the page was not read`
          : `Ciclo di redirect o troppi redirect su ${hostOf(from)}: il browser si è fermato dopo 20 passaggi; la pagina non è stata letta`)
        : (en ? `More than 10 redirects from ${from} (stopped)` : `Più di 10 redirect da ${from} (fermato)`));
    e.redirect = kind;
    return e;
  }

  allowedUrl(u) {
    if (!this.cfg.allowed.length) return true;
    try {
      const h = new URL(u).hostname.toLowerCase();
      return this.cfg.allowed.some((d) => h === d || h.endsWith('.' + d));
    } catch {
      return false;
    }
  }

  // ---------- lettura pagina ----------
  async collect(o = {}) {
    const page = await this.ensure();
    const main = page.mainFrame();
    const out = { en:this.cfg.readEnglish, items: [], regions: [], alerts: [], modal: '', captcha: false, login: false, total: 0, meta: null, ngroups: 0 };
    for (const f of page.frames()) {
      if (f.isDetached()) continue;
      const isMain = f === main;
      if (!isMain) {
        let box = null;
        try {
          const fe = await f.frameElement();
          box = await fe.boundingBox();
          await fe.dispose();
        } catch {}
        if (!box || box.width < 20 || box.height < 20) continue;
        if (/recaptcha|hcaptcha|turnstile|challenges\.cloudflare|arkoselabs|funcaptcha|captcha-delivery|geetest/i.test(f.url())) {
          if (box.height >= 40 && !/\/anchor\?.*size=invisible/.test(f.url())) out.captcha = true;
          continue;
        }
      }
      let r;
      for (let attempt = 0; attempt < 2 && !r; attempt++) {
        try {
          const arg = { prefix: this.framePrefix(f), start: this.idN, json: true, areas: !!o.areas, visualDoc:isMain && o.visualDoc, en:this.cfg.readEnglish };
          r = JSON.parse(isMain ? await evalIn(f, P.collectInPage, arg, 15000) : await evalIn(f, P.collectInPage, arg, 4000));
        } catch (e) {
          if (!isMain) break;
          if (attempt) throw e;
          await this.settle(page, 2000, 150);
        }
      }
      if (!r) continue;
      if (r.n > this.idN) this.idN = r.n;
      const off = out.regions.length;
      const goff = out.ngroups;
      out.ngroups += r.ngroups || 0;
      for (const it of r.items) {
        if (it.reg >= 0) it.reg += off;
        if (it.grp >= 0) it.grp += goff;
        it.frame = f;
        out.items.push(it);
      }
      out.regions.push(...r.regions);
      for (const a of r.alerts) if (!out.alerts.includes(a)) out.alerts.push(a);
      if (isMain) {
        out.meta = r.meta;
        out.swatches = r.swatches;
        out.progressCount = r.progressCount || 0;
        if (out.progressCount && !r.captcha && !r.login) this.markInteraction(page);
        out.mut = r.mut;
        out.revision = r.revision;
        out.originTime = r.originTime;
        out.url = page.url();
        out.nframes = page.frames().length;
      }
      if (r.modal && !out.modal) out.modal = r.modal;
      out.captcha ||= r.captcha;
      out.login ||= r.login;
      out.total += r.total;
    }
    if (out.modal) out.items = out.items.filter((i) => i.frame === main);
    // nome e ruolo di ogni ref visto: se il ref scade (elemento ricreato) si ritrova lo stesso controllo per nome
    if (this.refInfo.size > 6000) this.refInfo.clear();
    for (const i of out.items) if (i.name) this.refInfo.set(i.id, { name: i.name, role: i.role, ctx: i.ctx });
    out.alerts = out.alerts.slice(0, 6);
    const ch = await this.challenge(page);
    if (ch && !ch.err) {
      out.captcha = true;
      out.challenge = ch;
    }
    if (out.meta) {
      this.stats.vw = out.meta.vw || this.stats.vw;
      this.stats.vh = out.meta.vh || this.stats.vh;
    }
    return out;
  }

  /** Rilegge la pagina solo se e' cambiata (mutazioni DOM, URL, frame, scheda). */
  async freshSnap(snap, page) {
    if (snap && snap.mut && snap.url === page.url() && snap.nframes === page.frames().length && this.last && this.last.page === page) {
      try {
        const m = await page.mainFrame().evaluate(() => window.__cbMut || 0);
        if (m === snap.mut) return snap;
      } catch {}
    }
    return this.collect();
  }

  tabs() {
    return this.ctx ? this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p)).length : 1;
  }

  remember(snap) {
    this.last = { page: this.page, url: this.page.url(), modal: snap.modal, prev: snapKeys(snap) };
  }

  /**
   * Attende che la pagina sia stabile: documento caricato, DOM fermo da quietMs,
   * nessuna richiesta di rete in corso (escluse quelle aperte da >8 s), almeno minMs
   * trascorsi (per intercettare navigazioni ritardate dopo un clic), massimo maxMs.
   */
  async settle(page, maxMs = 2500, quietMs = 150, minMs = 0, previousHeight = 0, initial = false) {
    const t0 = Date.now();
    const net = this.net.get(page);
    const repeatedDetail = initial && this.recycled.has(page) && this.internal.has(page) &&
      !this.privatePages.has(page) && !net?.refused;
    let navWaits = 0;
    let pendingSince = 0;
    while (Date.now() - t0 < maxMs) {
      let st;
      try {
        st = await evalIn(page.mainFrame(), ({ spin, height, initial, repeatedDetail }) => {
          let s = 0;
          // indicatori di caricamento visibili (SPA che caricano i risultati dopo la risposta di rete)
          if (spin)
            for (const e of document.querySelectorAll('[aria-busy=true],[role=progressbar]:not([aria-valuenow]),.spinner,.loading,.loader,[class*="spinner" i],[class*="loading-indicator" i],[class*="skeleton" i]')) {
              const r = e.getBoundingClientRect();
              if (r.width < 6 || r.height < 6 || r.bottom < 0 || r.top > innerHeight) continue;
              // a picture that waits for its lazy load carries such a class too: it holds back no text
              if (e.localName === 'img' && r.width >= 100 && r.height >= 100 && (e.dataset.src || e.dataset.srcset || e.dataset.lazySrc || e.dataset.original)) continue;
              const cs = getComputedStyle(e);
              if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.1) continue;
              if (e.checkVisibility && !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
              s = 1;
              break;
            }
          // A short, script-driven loading screen may have no spinner or
          // pending request. Apply the existing bounded spinner wait only
          // when a visible line is entirely a loading status.
          if (!s && initial && spin && document.scripts.length && document.body &&
              document.body.childElementCount<20 && !document.querySelector('input,button,table,iframe,dialog[open]')) {
            const status=document.body.innerText.trim();
            if (status.length<160 && /^(?:loading|caricamento)(?:\.{1,3}|…)?[ \t]*$/im.test(status)) s=1;
          }
          const m = window.__cbMut ? performance.now() - window.__cbMut : 1e9;
          // Solo per la prima apertura di un documento già popolato. I passi,
          // le attese esplicite e le pagine ancora in costruzione restano invariati.
          // Repeated same-origin background reads only. A complete detail can
          // have other articles with cart buttons below it. Require a single
          // primary heading and a populated specification table in its scope.
          const primary = repeatedDetail && m>=200 && document.readyState==='complete' &&
            document.querySelectorAll('h1').length===1 && document.querySelector('h1').closest('article,[itemtype$="/Product"]');
          const detail = !!primary && primary.getClientRects().length>0 &&
            !document.querySelector('input,textarea,select,[contenteditable],[aria-live],.loading,[data-loading=true],#results,[id$="placeholder" i]') &&
            !Array.from(document.scripts).some(s=>!s.src && /\b(?:setTimeout|setInterval|fetch|XMLHttpRequest)\b/.test(s.textContent)) &&
            !!primary.querySelector('.availability,[itemprop=availability],.stock') &&
            !!primary.querySelector('table tr:nth-child(3) td') &&
            ![...primary.querySelectorAll('table td')].some(cell=>!cell.textContent.trim());
          const populated = initial && !s && m >= 80 && document.readyState === 'complete' &&
            document.fonts?.status !== 'loading' && (document.links.length >= 16 || detail) &&
            document.querySelector('h1,main,article') &&
            !document.querySelector('meta[http-equiv="refresh" i],iframe,[aria-busy=true],input[type=password],dialog[open]') &&
            !!document.querySelector('table tr:nth-child(3),article,main p,section p');
          const fixed = populated && !document.scripts.length &&
            !document.querySelector('form,input,button,select,textarea,[contenteditable],[onload],svg[onbegin],object,embed') &&
            !document.getAnimations().some(a => a.playState === 'running');
          // A timer can populate an empty result container long after network quiet.
          const slots = 'main:empty,[role=main]:empty,[id$="placeholder" i],#results,[data-loading=true]';
          const pending = initial && document.scripts.length && !populated && !s &&
            document.body && document.querySelector(slots) &&
            document.body.innerText.trim().length<260 &&
            !document.querySelector('input[type=password],dialog[open],iframe') &&
            [...document.querySelectorAll(slots)]
              .some(e=>!e.innerText.trim() && e.getClientRects().length && !e.closest('[hidden],[aria-hidden=true]'));
          return { pending:!!pending, m, r: document.readyState, s, populated: !!populated, fixed, detail, grew: height > 0 && document.documentElement.scrollHeight > height + 4 };
        }, { spin: maxMs >= 4000, height: previousHeight, initial, repeatedDetail }, 3000);
      } catch (e) {
        if (page.isClosed() || navWaits++ > 3) return;
        try {
          await page.waitForLoadState('domcontentloaded', { timeout: Math.max(1000, Math.min(maxMs, 15000) - (Date.now() - t0)) });
        } catch {}
        continue;
      }
      const now = Date.now();
      let busy = 0;
      if (net) for (const [req, t] of net) {
        if (now - t >= 8000) continue;
        // A worker loaded from a local blob can stay pending for the life of a
        // media player. Only discount it once the initial document is ready.
        if (initial && st.r === 'complete' && now - t >= 600 &&
            req.resourceType() === 'script' && req.url().startsWith('blob:')) continue;
        busy++;
      }
      // uno spinner sempre visibile (decorativo) non deve bloccare oltre 6 s
      const spinning = st.s && now - t0 < 6000;
      if (st.pending) {
        pendingSince ||= now;
        maxMs = Math.max(maxMs, 11500);
        this.delayed.set(page, 'Content pending. Retry on the current tab.');
        await sleep(160);
        continue;
      }
      if (pendingSince) {
        if (now-t0>=600) this.delayed.set(page, 'Content loaded after '+((now-t0)/1000).toFixed(1)+'s');
        else this.delayed.delete(page);
        pendingSince = 0;
      }
      // pagine che si ricaricano da sole subito dopo il caricamento (controlli anti-bot, redirect JS): si aspetta il documento nuovo
      const justNav = now - (this.navAt.get(page) || 0) < 350;
      // SPA: la risposta arriva e il DOM si aggiorna un attimo dopo (setState, rAF): dopo una richiesta innescata
      // durante l'attesa si aspetta una breve quiete di rete (NET_QUIET), oltre a quella del DOM
      const netQuiet = !net || !net.last || net.last < t0 - NET_QUIET || now - net.last >= NET_QUIET;
      const idleMs = st.detail ? 200 : st.fixed ? 80 : 150;
      if (st.populated && !(st.detail && net?.refused) && st.m >= idleMs && !busy && netQuiet && now - t0 >= idleMs && (!net?.last || now - net.last >= idleMs)) {
        this.navAt.delete(page);
        return true;
      }
      if ((st.grew || now - t0 >= minMs) && st.r !== 'loading' && st.m >= quietMs && busy === 0 && netQuiet && !spinning && !justNav) return true;
      await new Promise((r) => setTimeout(r, 40));
    }
    return false;
  }

  /** Iframe figli grandi e visibili (pannello del risultato di un editor, modulo incorporato), non annunci/consenso/verifiche. */
  async bigFrames(page) {
    const out = [];
    for (const f of page.mainFrame().childFrames()) {
      try {
        const u = f.url();
        if (/doubleclick|googlesyndication|adservice|amazon-adsystem|criteo|taboola|outbrain|recaptcha|hcaptcha|turnstile|challenges\.cloudflare|consent|cookie|cmp\b|privacy-center|youtube\.com\/embed|player\.vimeo/i.test(u + ' ' + f.name())) continue;
        const el = await f.frameElement();
        const b = await el.boundingBox();
        if (!b || b.width < 250 || b.height < 120) continue;
        out.push({ f, name: f.name() || hostOf(u) || 'iframe', url: u });
      } catch {}
    }
    return out.slice(0, 3);
  }

  async dismissCookies(page) {
    if (!this.cfg.rejectCookies) return '';
    for (const f of page.frames()) {
      try {
        const r = await evalIn(f, P.dismissCookiesInPage);
        if (r && r.startsWith('MANAGE:')) {
          // banner senza rifiuto: aperte le opzioni, si conferma senza consensi
          await this.settle(page, 1500, 150);
          const r2 = await evalIn(f, P.dismissCookiesInPage, 'save').catch(() => '');
          if (!r2) return '';
          await this.settle(page, 1500, 150);
          return `${r.slice(7)} → ${r2}, nessun consenso`;
        }
        if (r) {
          await this.settle(page, 1500, 150);
          // banner ancora aperto (il clic e' arrivato prima che la CMP fosse pronta): si riprova, con piu' attesa
          for (let k = 0; k < 2; k++) {
            if (f.isDetached()) break;
            const again = await evalIn(f, P.dismissCookiesInPage).catch(() => '');
            if (!again || again.startsWith('MANAGE:')) break;
            await this.settle(page, 2500, 300);
          }
          return r;
        }
      } catch {}
    }
    return '';
  }

  /**
   * Elenco a scorrimento infinito caricato fino in fondo (scroll:"all"): si scende in fondo finche' la pagina cresce,
   * come una persona; quando smette di crescere si prova un pulsante "Load more" / "Mostra altri" in vista.
   * Si ferma dopo due giri senza crescita, 60 giri o 90 s.
   */
  async scrollAll(page, deadline = Date.now() + 90000) {
    const t0 = Date.now();
    const size = () => page.evaluate(() => ({ h: document.documentElement.scrollHeight, n: document.getElementsByTagName('*').length })).catch(() => ({ h: 0, n: 0 }));
    // conteggio per tag.classe: alla fine si dice quanti elementi ripetuti (schede, citazioni, prodotti) ci sono
    const classes = (start) =>
      page
        .evaluate((st) => {
          const m = {};
          const all = {};
          const els = document.body ? document.body.getElementsByTagName('*') : [];
          for (let i = 0; i < Math.min(els.length, 40000); i++) {
            const e = els[i];
            const c = typeof e.className === 'string' && e.className.trim().split(/\s+/)[0];
            if (!c) continue;
            const k = e.tagName.toLowerCase() + '.' + c;
            m[k] = (m[k] || 0) + 1;
            if (st) (all[k] || (all[k] = [])).push(e);
          }
          if (!st) return m;
          const inc = Object.keys(m).filter((k) => m[k] - (st[k] || 0) >= 3 && m[k] >= 5);
          if (!inc.length) return null;
          // l'unita' ripetuta dell'elenco (scheda, citazione, prodotto) sta con le sue pari sotto lo stesso genitore;
          // le parti interne (stelle, tag, autore) sono poche per genitore
          const score = (k) => {
            const g = new Map();
            for (const e of all[k]) g.set(e.parentElement, (g.get(e.parentElement) || 0) + 1);
            return Math.max(...g.values());
          };
          const depth = (e) => { let d = 0; for (let a = e; a; a = a.parentElement) d++; return d; };
          const top = inc.map((k) => [k, score(k)]).sort((a, b) => b[1] - a[1] || depth(all[a[0]][0]) - depth(all[b[0]][0]));
          const sel = top[0][0];
          const elements = all[sel];
          const last = elements.at(-1).innerText?.replace(/\s+/g,' ').trim();
          return { sel, n: elements.length, last: last?.length <= 96 ? last : '' };
        }, start)
        .catch(() => null);
    const refusal = async () => {
      const status = this.net?.get(page)?.refused;
      if (status) return 'HTTP '+status;
      const ch = await this.challenge(page);
      if (ch?.block || ch?.err) return ch.kind || 'verification';
    };
    const cls0 = await classes(null);
    const start = await size();
    // 0.5.32 (d2): lines of text seen so far. A feed that drops its first items while adding new ones keeps the same height and
    // element count: a batch of new lines (10 or more: a ticker or a clock adds a few) is progress too, and lines that are gone
    // at the end say the page did not keep everything
    const lines = () => page.evaluate(() => (document.body ? document.body.innerText : '').split('\n').map((x) => x.trim()).filter((x) => x.length > 1).slice(0, 30000)).then((x) => (Array.isArray(x) ? x : [])).catch(() => []);
    const seen = new Set(await lines());
    // 0.5.32 (d5): with the DOM lab, list items the page removes while loading more are recorded (detached copies), so that a
    // later browse_read with js on this tab sees the whole list in its copy. Any later change to that list drops the records.
    if (this.cfg?.lab) await page.evaluate(() => {
      const R = window.__cbRemoved || (window.__cbRemoved = { list: [], size: 0, frozen: false });
      R.frozen = false;
      if (window.__cbRemovedObs) return;
      window.__cbRemovedObs = new MutationObserver((muts) => {
        for (const m of muts) {
          if (R.frozen) {
            if (R.list.some((r) => r.parent === m.target)) R.list = R.list.filter((r) => r.parent !== m.target);
            continue;
          }
          for (const node of m.removedNodes) {
            if (node.nodeType !== 1 || !m.target.isConnected || /^(script|style|template|link|meta|noscript)$/i.test(node.localName)) continue;
            const t = (node.textContent || '').trim();
            if (t.length < 2 || R.size + t.length > 3e6 || R.list.length >= 5000) continue;
            R.list.push({ parent: m.target, node: node.cloneNode(true) });
            R.size += t.length;
          }
        }
      });
      window.__cbRemovedObs.observe(document.body || document.documentElement, { childList: true, subtree: true });
      // only items like the ones the list still holds (same tag and class as 3 or more current children), not spinners or
      // placeholders, and not the text of an item still there; returns [parent, [copies…]] pairs, oldest first
      window.__cbRestoreSet = () => {
        const sig = (e) => e.localName + '|' + (e.getAttribute('class') || '');
        const norm = (e) => (e.textContent || '').replace(/\s+/g, ' ').trim();
        const byParent = new Map();
        for (const r of R.list) if (r.parent.isConnected) (byParent.get(r.parent) || byParent.set(r.parent, []).get(r.parent)).push(r.node);
        const out = [];
        for (const [p, nodes] of byParent) {
          const count = new Map();
          for (const k of p.children) count.set(sig(k), (count.get(sig(k)) || 0) + 1);
          const texts = new Set([...p.children].map(norm));
          const keep = [];
          for (const n of nodes) {
            if ((count.get(sig(n)) || 0) < 3) continue;
            const t = norm(n);
            if (texts.has(t)) continue;
            texts.add(t);
            keep.push(n);
          }
          if (keep.length) out.push([p, keep]);
        }
        return out;
      };
      window.__cbRestorable = () => window.__cbRestoreSet().reduce((a, x) => a + x[1].length, 0);
    }).catch(() => {});
    let last = start;
    let rounds = 0;
    let idle = 0;
    let slowest = 0;
    let more = 0;
    let cap = '';
    while (true) {
      if (rounds >= 60) { cap = '60 giri'; break; }
      // Margine per un ultimo giro, il riepilogo e la risposta MCP.
      if (Date.now() + 9000 >= deadline) { cap = 'limite di tempo'; break; }
      const blocked = await refusal();
      if (blocked) return { block: 'scroll stopped ('+blocked+'). Do not retry.' };
      rounds++;
      // 0.5.32 (d7): while the page is growing, the next round starts as soon as the page has changed and is quiet for 100 ms
      // (DOM revision polled every 100 ms, up to 2 s or 2× the slowest change seen; the idle round after it still waits
      // at least 1.2 s), instead of at least 500 ms + settle
      const rev = () => page.evaluate(() => window.__cbRevision ?? -1).catch(() => -1);
      const rev0 = idle ? -1 : await rev();
      const t1 = Date.now();
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)).catch(() => {});
      await page.mouse.wheel(0, 200).catch(() => {});
      let moved = false;
      if (rev0 >= 0) {
        const lim = t1 + (slowest ? Math.min(2000, Math.max(600, slowest * 2)) : 2000);
        while (Date.now() < lim) {
          await new Promise((r) => setTimeout(r, 100));
          if ((await rev()) !== rev0) { moved = true; break; }
        }
      }
      if (moved) {
        slowest = Math.max(slowest, Date.now() - t1);
        await this.settle(page, 1500, 100, 0, last.h);
      } else if (rev0 < 0) await this.settle(page, idle ? 3000 : 2000, 120, idle ? 1200 : 500, last.h);
      const now = await size();
      let fresh = 0;
      for (const l of await lines()) if (!seen.has(l) && seen.size < 200000) { seen.add(l); fresh++; }
      if (now.h > last.h + 4 || now.n > last.n + 3 || fresh >= 10) {
        last = now;
        idle = 0;
        continue;
      }
      // niente di nuovo: un pulsante "carica altri" in fondo alla pagina (solo lettura, come lo scorrimento)
      const btn = await page
        .evaluateHandle(() => {
          const RX = /^(load|show|view|see) more( results| items| products)?$|^(carica|mostra|visualizza|vedi) (altri|altro|di piu)( risultati| prodotti)?$|^altri risultati$|^more results$|^plus de resultats$|^mehr (laden|anzeigen)$|^cargar mas$|^ver mas$/;
          const fold = (x) => (x || '').replace(/\s+/g, ' ').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
          // solo "More"/"Altri": deve stare nella parte bassa della pagina (in alto e' il menu "More" del sito)
          const BARE = /^(more|altri|altro|mehr|plus|mas)( \+)?$|^\+ ?(more|altri)$/;
          const H = document.documentElement.scrollHeight;
          for (const b of document.querySelectorAll('button,a,[role=button]')) {
            const r = b.getBoundingClientRect();
            if (r.width < 2 || r.height < 2 || b.disabled || b.getAttribute('aria-disabled') === 'true') continue;
            if (b.tagName === 'A' && b.getAttribute('href') && !/^#|^javascript:/i.test(b.getAttribute('href'))) continue;
            const t = fold(b.innerText || b.textContent);
            if (RX.test(t) || (BARE.test(t) && r.top + scrollY > H * 0.4 && !b.closest('nav,header,[role=navigation],[role=menu],[role=menubar]'))) return b;
          }
          return null;
        })
        .catch(() => null);
      const el = btn && btn.asElement();
      if (el && (more >= 40 || Date.now() + 7500 >= deadline)) {
        cap = more >= 40 ? '40 clic' : 'limite di tempo';
        await btn.dispose().catch(() => {});
        break;
      }
      if (el) {
        const blocked = await refusal();
        if (blocked) {
          await btn.dispose().catch(() => {});
          return { block: 'scroll stopped ('+blocked+'). Do not retry.' };
        }
        more++;
        await el.click({ timeout: 3000 }).catch(() => {});
        await btn.dispose().catch(() => {});
        await this.settle(page, 3000, 120, 500, last.h);
        const now2 = await size();
        if (now2.h > last.h + 4 || now2.n > last.n + 3) {
          last = now2;
          idle = 0;
          continue;
        }
      }
      if (btn && !el) await btn.dispose().catch(() => {});
      if (++idle >= 2) {
        const blocked = await refusal();
        if (blocked) return { block: 'scroll stopped ('+blocked+'). Do not retry.' };
        break;
      }
    }
    const k = (h) => (h >= 10000 ? (h / 1000).toFixed(1) + 'k' : String(h));
    const s = ((Date.now() - t0) / 1000).toFixed(1);
    const present = new Set(await lines());
    const dropped = [...seen].filter((l) => !present.has(l)).length;
    const grew = last.h > start.h + 4 || last.n > start.n + 3 || dropped >= 10;
    const rep = grew && cls0 ? await classes(cls0) : null;
    const kept = this.cfg?.lab ? await page.evaluate(() => {
      const R = window.__cbRemoved;
      if (!R) return 0;
      R.frozen = true;
      return window.__cbRestorable ? window.__cbRestorable() : 0;
    }).catch(() => 0) : 0;
    const lost = dropped >= 10 ? (this.cfg?.readEnglish
      ? ` · the page removed ${dropped} earlier lines while loading more (it keeps only the latest items)` + (kept ? `: browse_read with js on this tab (no url) still sees them, ${kept} removed items are put back in its copy (marked data-cb-restored)` : this.cfg.lab ? ': to collect every item use browse_read with url, js and scroll:true (it reopens the page and reads while scrolling)' : ': read while scrolling, in parts')
      : ` · la pagina ha rimosso ${dropped} righe precedenti caricando le nuove (tiene solo gli ultimi elementi)` + (kept ? `: browse_read con js su questa scheda (senza url) li vede ancora, ${kept} elementi rimossi rimessi nella sua copia (data-cb-restored)` : this.cfg.lab ? ': per raccoglierli tutti usa browse_read con url, js e scroll:true (riapre la pagina e legge mentre scorre)' : ': leggi a pezzi mentre scorri')) : '';
    return {
      partial: !!cap,
      note:
        // 0.5.31: English for the model when the English messages are on
        (this.cfg?.readEnglish
          ? (cap ? `partial list: height ${k(last.h)} px` : grew ? `loaded to the end: height ${k(start.h)} -> ${k(last.h)} px` : `the page does not grow when scrolled (height ${k(last.h)} px)`) +
            ` in ${rounds} rounds, ${s} s` + (more ? `, ${more} clicks on "load more"` : '') +
            (rep ? `; ${rep.n} repeated elements "${rep.sel}" (read with selector:"${rep.sel.replace(/^[a-z0-9]+(?=\.)/, '')}")` : '') +
            (rep?.last ? ' · last: '+rep.last : '') + (cap ? ` · stopped (${cap}): repeat scroll:"all" to continue` : '') + lost
          : (cap ? `elenco parziale: altezza ${k(last.h)} px` : grew ? `caricato fino in fondo: altezza ${k(start.h)} -> ${k(last.h)} px` : `la pagina non cresce scorrendo (altezza ${k(last.h)} px)`) +
            ` in ${rounds} giri, ${s} s` + (more ? `, ${more} clic su "carica altri"` : '') +
            (rep ? `; ${rep.n} elementi ripetuti "${rep.sel}" (read con selector:"${rep.sel.replace(/^[a-z0-9]+(?=\.)/, '')}")` : '') +
            (rep?.last ? ' · last: '+rep.last : '') + (cap ? ` · stop (${cap}): ripeti scroll:"all" per continuare` : '') + lost),
    };
  }

  /** Popup promozionali che coprono la pagina appena aperta: nascosti, senza premere il loro pulsante (CB_CLOSE_POPUPS). */
  async dismissPopup(page) {
    if (!this.cfg.closePopups) return '';
    const closed = [];
    for (let k = 0; k < 2; k++) {
      const r = await evalIn(page.mainFrame(), P.dismissPopupInPage, null, 2500).catch(() => '');
      if (!r) break;
      closed.push(r);
      await this.settle(page, 1500, 150);
    }
    return closed.length ? `${this.cfg.readEnglish ? 'hidden' : 'nascosto'} popup ${closed.map((x) => '"' + x + '"').join(', ')}` : '';
  }

  // ---------- modelli URL per sito: i filtri impostati a mano diventano un URL riusabile ----------
  filtersFile() {
    return path.join(path.dirname(this.cfg.profileDir), 'site-filters.json');
  }

  loadFilters() {
    try {
      return JSON.parse(fs.readFileSync(this.filtersFile(), 'utf8'));
    } catch {
      return {};
    }
  }

  rememberFilters(from, to) {
    if (!this.trail || !this.trail.length) return '';
    let a, b;
    try {
      a = new URL(from);
      b = new URL(to);
    } catch {
      return '';
    }
    b.hash = '';
    // filtri e ordinamenti cambiano solo i parametri dello stesso elenco; una pagina di dettaglio non e' un modello
    if (a.host !== b.host || a.pathname !== b.pathname || !b.search || a.href.replace(/#.*$/, '') === b.href) return '';
    // mai salvare URL con credenziali, codici monouso o risposte di verifica
    const risky = (k) => /^(.*[_-])?(token|session|sessionid|sid|auth|key|apikey|code|password|pass|email|otp|signature|sig|nonce|state)$/i.test(k) || /captcha|response/i.test(k);
    if ([...b.searchParams.keys()].some(risky)) return '';
    const host = b.host;
    const m = this.loadFilters();
    const via = this.trail.join(' › ').slice(0, 100);
    m[host] = [{ url: b.href, via }, ...(m[host] || []).filter((x) => x.url !== b.href)].slice(0, 5);
    try {
      fs.mkdirSync(path.dirname(this.filtersFile()), { recursive: true });
      fs.writeFileSync(this.filtersFile(), JSON.stringify(m, null, 1));
    } catch {
      return '';
    }
    return `URL salvato come modello per ${host}`;
  }

  savedFilters(url) {
    let u;
    try {
      u = new URL(url);
    } catch {
      return '';
    }
    // solo sulle pagine senza parametri: chi apre gia' un URL con i filtri non ne ha bisogno
    if (u.search) return '';
    const list = (this.loadFilters()[u.host] || []).slice(0, 3);
    return list.length ? `modelli URL gia' usati qui (cambia i parametri e apri):\n` + list.map((x) => `${x.url} (${x.via})`).join('\n') : '';
  }

  // ---------- tool: open ----------
  async open(url, o = {}) {
    return this.guardWhile(() => this.openTab(url, o), { fresh: !!o.fresh });
  }

  async openTab(url, { rows, filter, search, fresh } = {}) {
    this.actionWindow.clear();
    this.opened = null;
    this.plan = null; // pagina nuova: un blocco interrotto non ha piu' senso
    let page = await this.ensure();
    const u = this.checkUrl(url, { strip: true });
    let resp = null;
    try {
      ({ page, resp } = await this.navTo(page, u, fresh));
    } catch (e) {
      // link a un file (PDF, CSV...): Chrome lo scarica invece di aprirlo
      if (!/download is starting/i.test(String(e && e.message))) throw e;
      await new Promise((r) => setTimeout(r, 300));
      if (this.pending.size) await Promise.race([Promise.all([...this.pending]), new Promise((r) => setTimeout(r, 30000))]);
      return ['il link scarica un file', ...this.events.splice(0)].join('\n');
    }
    await this.settle(page, 8000, 250, 300, 0, resp?.status() === 200 && !search);
    // 0.5.34: the page then left for an excluded host (script, meta refresh) and the browser shows its error page: say so,
    // never return that error page as the content
    if (/^chrome-error:/.test(page.url())) {
      const b = this.blockedSince(page, this.callStart || 0);
      if (b) throw this.outsideError(u, b, 'navigation');
    }
    const g = await this.humanGate(page);
    page = g.page;
    const ck = await this.dismissCookies(page);
    const pop = g.stuck ? '' : await this.dismissPopup(page);
    let sr = null;
    if (search && !g.stuck) {
      sr = await this.siteSearch(page, String(search));
      page = this.page;
      if (!sr.err && page.url() === u) { this.markInteraction(page); this.typed.set(page, u); }
    }
    let snap = await this.collect();
    // pagina ancora vuota (contenuto disegnato tardi, pagina che si ricarica da sola): un'altra breve attesa
    if (!snap.total && !g.stuck) {
      await this.settle(page, 5000, 300, 600);
      snap = await this.collect();
    }
    this.remember(snap);
    this.stats.observations++;
    let txt = renderView(snap, { url: page.url(), tabs: this.tabs(), max: this.cfg.maxItems, rows, filter });
    if (snap.progressCount && !snap.captcha && !snap.login)
      txt += '\n'+snap.progressCount+' progress bars. browse_read mode:"progress" waits on this tab.';
    if (filter && rows !== false) txt += await this.filterText(page, snap, filter);
    if (snap.meta && !sr && !g.stuck && !snap.captcha && !snap.login &&
        (/\binfinite[ -]?scroll|scorrimento infinito/i.test(snap.meta.title+' '+snap.meta.h1) ||
         /\/(?:infinite[-_]?)?scroll(?:ing)?\/?$/i.test(new URL(page.url()).pathname))) {
      txt += this.cfg.lab ? '\nInfinite list? browse_read {url, js, scroll:true} collects it in one call' : '\nInfinite list? browse_do steps:[{"scroll":"all"}]';
    }
    if (sr) txt = (sr.err || sr.note) + '\n' + txt;
    let status = !sr && resp ? resp.status() : 0;
    // pagina di controllo che si e' ricaricata da sola con successo (428 -> 200): nessun errore da segnalare
    if (status >= 400) {
      const now = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return (n && n.responseStatus) || 0; }).catch(() => 0);
      if (now && now < 400) status = 0;
    }
    if (status >= 400) txt = this.badStatus(status, page.url(), snap, resp?.headers()['retry-after']) + '\n' + txt;
    const finalUrl = page.url();
    const searched = !!sr && !sr.err && finalUrl !== u && finalUrl === this.net.get(page)?.documentUrl &&
      new URL(finalUrl).origin === new URL(u).origin;
    if (finalUrl === u || searched) {
      this.cache.delete(finalUrl);
      this.pendingReads.delete(finalUrl);
    }
    if (this.cfg.mode === 'launch' && !g.stuck && !snap.captcha && !snap.login && !snap.modal &&
        !this.privatePages.has(page) && snap.mut && Number.isInteger(snap.revision) && snap.originTime &&
        snap.url === finalUrl && (searched || (!search && status === 200 && finalUrl === u))) {
      // 0.5.34: the open tab answers a later read by URL only if its document may be reused (cache-policy.js)
      const verdict = await this.policy.verdict(page);
      if (verdict.ok) this.opened = { page, url: finalUrl, mut: snap.mut, revision: snap.revision, originTime: snap.originTime,
        at: Date.now(), searched, stamp: verdict.stamp };
    }
    if (this.delayed.has(page)) txt = this.delayed.get(page)+'\n'+txt;
    if (ck) txt = `cookie: rifiutati i non necessari (${ck})\n` + txt;
    if (pop) txt = pop + '\n' + txt;
    if (g.note) txt = g.note + '\n' + txt;
    const ev = this.events.splice(0);
    if (ev.length) txt = ev.join('\n') + '\n' + txt;
    const pdf = await page.evaluate(() => document.contentType === 'application/pdf').catch(() => false);
    if (pdf) txt = 'documento PDF: testo con browse_read mode "pdf"\n' + txt;
    if (/^https?:/.test(page.url()) && !this.allowedUrl(page.url())) txt = (this.cfg.readEnglish ? `WARNING: ${new URL(page.url()).hostname} is outside the allowed domains, actions are blocked\n` : `ATTENZIONE: ${new URL(page.url()).hostname} e' fuori dai domini consentiti, le azioni sono bloccate\n`) + txt;
    const tpl = status >= 400 || sr ? '' : this.savedFilters(page.url());
    if (tpl) txt += '\n' + tpl;
    return txt;
  }

  /** Cerca con il campo di ricerca del sito: l'URL dei risultati e' sempre valido (niente indirizzi indovinati). */
  async siteSearch(page, q) {
    const SEL = [
      'input[type=search]', 'input[role=searchbox]', 'input[role=combobox]', 'input[name=q]', 'input[name=query]', 'input[name=search]', 'input[name*=search i]', 'input[name*=keyword i]', 'input[name=libera]', 'input[name=k]', 'input[name=s]',
      'input[placeholder*=cerc i]', 'input[placeholder*=search i]', 'input[placeholder*=such i]', 'input[placeholder*=recherch i]', 'input[placeholder*=busc i]',
      'input[aria-label*=cerc i]', 'input[aria-label*=search i]', 'input[aria-label*=such i]', 'input[aria-label*=recherch i]',
    ].join(',');
    const visible = async () => {
      const l = page.locator(SEL);
      const n = Math.min(await l.count().catch(() => 0), 12);
      for (let i = 0; i < n; i++) {
        const x = l.nth(i);
        if (await x.isVisible().catch(() => false) && await x.isEditable().catch(() => false) &&
            (!this.cfg.confirmSensitive || await x.evaluate(searchField).catch(() => false))) return x;
      }
      return null;
    };
    let box = await visible();
    if (!box) {
      // campo nascosto dietro l'icona della lente
      const btn = page.locator('button[aria-label*=cerc i],button[aria-label*=search i],a[aria-label*=cerc i],a[aria-label*=search i],[role=button][aria-label*=search i],[role=button][aria-label*=cerc i],button[title*=cerc i],button[title*=search i]').first();
      if (await btn.isVisible().catch(() => false) &&
          (!this.cfg.confirmSensitive || await btn.evaluate(b => !b.form && !b.closest('form')).catch(() => false))) {
        await btn.click({ timeout: 3000 }).catch(() => {});
        await this.settle(page, 1500, 150);
        box = await visible();
      }
    }
    if (!box) return { err: this.cfg?.readEnglish ? 'no search field on the site: use browse_search with site' : 'nessun campo di ricerca sul sito: usa browse_search con site' };
    const before = page.url();
    await box.fill(q, { timeout: 5000 });
    // Filling can replace the field or change its owning form.
    if (this.cfg.confirmSensitive && !(await box.evaluate(searchField).catch(() => false)))
      return { err: 'Search field changed. Inspect the form before submitting.' };
    await box.press('Enter', { timeout: 5000 });
    await page.waitForURL((x) => String(x) !== before, { timeout: 8000, waitUntil: 'commit' }).catch(() => {});
    await this.settle(page, 8000, 300, 500);
    const after = page.url();
    if (after === before) return { note: `cercato "${q}" con il campo del sito (stesso URL: risultati nella pagina)` };
    const saved = this.rememberSearch(after, q);
    return { note: `cercato "${q}" con il campo del sito${saved ? '; ' + saved : ''}` };
  }

  /** URL dei risultati con {q} al posto del testo cercato: la prossima volta si apre direttamente. */
  rememberSearch(url, q) {
    let b;
    try {
      b = new URL(url);
    } catch {
      return '';
    }
    const fq = fold(q);
    const key = [...b.searchParams.keys()].find((k) => fold(b.searchParams.get(k)) === fq);
    if (!key) return '';
    if ([...b.searchParams.keys()].some((k) => /^(.*[_-])?(token|session|sessionid|sid|auth|apikey|password|otp|signature|sig|nonce)$/i.test(k))) return '';
    b.hash = '';
    b.searchParams.set(key, '{q}');
    const tpl = b.href.replace(/%7Bq%7D/i, '{q}');
    const m = this.loadFilters();
    m[b.host] = [{ url: tpl, via: 'ricerca del sito' }, ...(m[b.host] || []).filter((x) => x.url !== tpl)].slice(0, 5);
    try {
      fs.mkdirSync(path.dirname(this.filtersFile()), { recursive: true });
      fs.writeFileSync(this.filtersFile(), JSON.stringify(m, null, 1));
    } catch {
      return '';
    }
    return `modello di ricerca salvato: ${tpl}`;
  }

  /** Errore HTTP: si dice subito che l'URL non e' buono e come arrivare ai risultati veri. */
  badStatus(status, url, snap, retryAfter) {
    if (status === 403 || status === 429) return this.refusedText(status, url, retryAfter);
    let host = '';
    let origin = '';
    try {
      ({ host, origin } = new URL(url));
    } catch {}
    const what =
      status === 404 || status === 410 ? 'pagina inesistente (URL indovinato o scaduto)' : status === 400 ? "richiesta non valida (parametri dell'URL sbagliati)" : status === 403 || status === 429 ? 'accesso rifiutato dal sito' : 'errore del sito';
    if (status >= 500 || status === 403 || status === 429) return `HTTP ${status}: ${what}`;
    const tpl = (this.loadFilters()[host] || []).find((x) => x.url.includes('{q}'));
    const box = snap.items.find((i) => /^(text|combo)$/.test(i.role) && /cerc|search|such|recherch|busc|cosa/i.test(i.name || ''));
    const how = tpl ? `modello di ricerca di ${host}: ${tpl.url}` : `cerca dal sito: browse_open {url:"${origin}", search:"testo"}${box ? ` o il campo ${box.id}` : ''}`;
    return `HTTP ${status}: ${what}. ${how}`;
  }

  // ---------- tool: search ----------
  // in una scheda propria: la pagina attiva resta com'e' e piu' ricerche possono girare insieme
  async search({ query, max = 8, site }) {
    const q = String(query || '').trim();
    if (!q) throw new Error('serve "query"');
    const dom = String(site || '').trim().replace(/^https?:\/\//i, '').replace(/[/?#].*$/, '');
    const full = dom ? `${q} site:${dom}` : q;
    const urls = [];
    let denied = null;
    for (const s of this.cfg.searchUrls) {
      try {
        urls.push(this.checkUrl((s.includes('{q}') ? s : s + '{q}').replace('{q}', encodeURIComponent(full))));
      } catch (e) {
        denied = denied || e;
      }
    }
    if (!urls.length) throw denied;
    let page = await this.bgPage();
    let keep = false;
    const n = Math.min(Math.max(1, max), 20);
    const notes = [];
    let rows = [];
    let offSite = 0;
    try {
      for (const [k, u] of urls.entries()) {
        ({ page } = await this.nav(page, u));
        await this.settle(page, 6000, 200, 200);
        const host = new URL(u).hostname.replace(/^(www|html)\./, '');
        const last = k === urls.length - 1;
        const ch = await this.challenge(page);
        if (ch && ch.block && !last) {
          // un altro motore costa meno di una verifica da far risolvere all'utente
          notes.push(`${host} chiede una verifica ${ch.kind}: uso il motore successivo`);
          continue;
        }
        if (last) {
          const g = await this.humanGate(page);
          page = g.page;
          if (g.note) notes.push(g.note);
          if (g.stuck) keep = true;
        }
        rows = await page.evaluate(P.searchResultsInPage, { max: dom ? 60 : n }).catch(() => []);
        rows=rows.filter(r=>safeSource(r.url)===r.url);
        // con "site": solo i risultati di quel sito (un motore che ignora site: restituisce pagine qualsiasi)
        if (dom && rows.length) {
          const on = rows.filter((r) => {
            try {
              const h = new URL(r.url).hostname.toLowerCase();
              const d = dom.toLowerCase().replace(/^www\./, '');
              return h === d || h.endsWith('.' + d);
            } catch {
              return false;
            }
          });
          if (!on.length) {
            offSite += rows.length;
            rows = [];
            if (!last) {
              notes.push(`${host}: nessun risultato su ${dom}, uso il motore successivo`);
              continue;
            }
          } else rows = on.slice(0,n);
        }
        if (rows.length || last) {
          if (k) notes.push(`risultati da ${host}`);
          break;
        }
        notes.push(`${host}: nessun risultato leggibile, uso il motore successivo`);
      }
      if (!rows.length && !offSite) keep = true;
    } finally {
      if (keep && !page.isClosed()) {
        // niente risultati leggibili o verifica da completare: la pagina diventa quella attiva, da guardare con browse_view
        this.inUse.delete(page);
        this.bgDone();
        this.page = page;
        this.last = null;
        await within(page.bringToFront(), 3000).catch(() => {});
      } else await this.bgClose(page);
    }
    this.stats.observations++;
    const short = (s) => s.replace(/^https:\/\//, '');
    const head = (notes.length ? notes.join('; ') + '\n' : '') + `ricerca "${full}": ${rows.length} risultati`;
    if (!rows.length && offSite) return head + ` su ${dom} (${offSite} risultati di altri siti scartati): usa la ricerca del sito, browse_open {"url":"https://${dom}","search":"${q.replace(/"/g, '')}"}`;
    if (!rows.length) return head + ' (pagina aperta: browse_view per vederla)';
    return head + '\n' + rows.map((r, i) => `${i + 1}. ${r.title} | ${short(r.url)}${r.snip ? ' | ' + r.snip : ''}`).join('\n');
  }

  checkUrl(url, { strip = false } = {}) {
    let u;
    try {
      u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : 'https://' + url);
    } catch {
      throw new Error((this.cfg.readEnglish ? 'Invalid URL: ' : 'URL non valido: ') + url);
    }
    if (!/^https?:$/.test(u.protocol)) throw new Error(this.cfg.readEnglish ? `scheme ${u.protocol} not allowed (http/https only)` : `schema ${u.protocol} non consentito (solo http/https)`);
    if (!this.allowedUrl(u.href)) throw new Error(this.cfg.readEnglish ? `${u.hostname} is not among the allowed domains (${this.cfg.allowed.join(', ')}); no request was sent to it` : `${u.hostname} non e' tra i domini consentiti (${this.cfg.allowed.join(', ')}); nessuna richiesta inviata`);
    if (strip && this.cfg.stripTracking && u.search) {
      const gone = [];
      const keep = u.search
        .slice(1)
        .split('&')
        .filter((kv) => {
          let k = kv.split('=')[0];
          try {
            k = decodeURIComponent(k);
          } catch {}
          if (!TRACK_PARAM.test(k)) return true;
          if (!gone.includes(k)) gone.push(k);
          return false;
        });
      if (gone.length) {
        u.search = keep.length ? '?' + keep.join('&') : '';
        this.events.push(`tolti i parametri di tracciamento: ${gone.join(', ')}`);
      }
    }
    return u.href;
  }

  // ---------- tool: view ----------
  async view(opts = {}) {
    let page = await this.ensure();
    const g = await this.humanGate(page);
    page = g.page;
    const areas = opts.scope === 'areas';
    const recent = this.actionWindow.get(page);
    let snap = await this.collect({ areas, visualDoc: recent?.visualDoc });
    // popup promozionale comparso dopo l'apertura (newsletter dopo qualche secondo): chiuso, poi si rilegge
    let pop = '';
    if (snap.modal && !areas) {
      pop = await this.dismissPopup(page);
      if (pop) snap = await this.collect({ areas });
    }
    this.stats.observations++;
    if (areas) {
      const list = snap.items.filter((i) => i.role === 'area' || i.hid);
      this.remember(snap);
      const head = `aree cliccabili senza nome: ${list.length} (nome ~file = immagine, LxA @x,y = centro 0-1)`;
      return [g.note, head, ...list.map((i) => lineOf(i, true)), list.length ? 'usa il ref con click/hover/upload' : 'nessuna: prova browse_screenshot'].filter(Boolean).join('\n');
    }
    if (!opts.filter && !opts.offset) this.remember(snap);
    let txt = renderView(snap, { url: page.url(), tabs: this.tabs(), max: this.cfg.maxItems, ...opts });
    if (snap.swatches?.length && recent && !snap.login && !snap.captcha && !snap.modal) {
      txt+='\nNew background: '+snap.swatches.join(' | ');
      recent.visualDoc=null;
    }
    if (opts.filter) txt += await this.filterText(page, snap, opts.filter);
    if (pop) txt = pop + '\n' + txt;
    const ev = this.events.splice(0);
    if (ev.length) txt = ev.join('\n') + '\n' + txt;
    const errBlock = /^chrome-error:/.test(page.url()) ? this.blockedSince(page, 0) : '';
    if (errBlock) txt = (this.cfg.readEnglish ? `[this tab shows the browser error page: navigation to ${hostOf(errBlock)} blocked, outside the allowed domains; open an allowed URL]\n` : `[la scheda mostra la pagina di errore del browser: navigazione verso ${hostOf(errBlock)} bloccata, fuori dai domini consentiti; apri un URL consentito]\n`) + txt;
    if (/^https?:/.test(page.url()) && !this.allowedUrl(page.url())) txt = (this.cfg.readEnglish ? `WARNING: ${hostOf(page.url())} is outside the allowed domains, actions are blocked\n` : `ATTENZIONE: ${hostOf(page.url())} e' fuori dai domini consentiti, le azioni sono bloccate\n`) + txt;
    return g.note ? g.note + '\n' + txt : txt;
  }

  // Se il campo dichiara la lista associata, non confondere opzioni omonime di altri widget.
  async optionList(el) {
    if (!el) return null;
    const ids = await el.evaluate((e) => {
      const refs = e.getAttribute('aria-controls') || e.getAttribute('aria-owns') || '';
      return refs.split(/\s+/).filter((id) => {
        const node = id && document.getElementById(id);
        return node && (node.matches('[role=listbox],[role=menu],ul,ol') || node.querySelector('[role=option]'));
      }).map((id) => '#' + CSS.escape(id));
    }).catch(() => []);
    if (!ids.length) return null;
    const frame = await el.ownerFrame();
    return frame && frame.locator(ids.join(',')).locator(PICK_SEL);
  }

  /** select su un menu disegnato: apre il menu, sceglie l'opzione (testo uguale, numero, mese, poi "contiene") e la clicca.
   * Se il menu ha una casella di ricerca e l'opzione non si vede, scrive il testo e riprova. */
  async comboSelect(page, el, x) {
    const visibleOpts = async () => {
      // opzioni visibili dentro il widget, altrimenti quelle aperte nella pagina (elenco staccato dal widget)
      let hs = await el.$$('[role=option]:visible').catch(() => []);
      if (!hs.length) {
        const list = await this.optionList(el);
        hs = list ? await list.elementHandles() : await page.$$(PICK_SEL).catch(() => []);
      }
      hs = hs.slice(0, 400);
      const texts = await Promise.all(hs.map((h) => h.innerText().then((t) => t.replace(/\s+/g, ' ').trim(), () => '')));
      return { hs, texts };
    };
    const editable = await el.evaluate((e) => /^(INPUT|TEXTAREA)$/.test(e.tagName) || e.isContentEditable).catch(() => false);
    let o = await visibleOpts();
    if (!o.texts.length) {
      await el.click({ timeout: 4000 });
      for (let k = 0; k < 10 && !o.texts.length; k++) {
        await page.waitForTimeout(150);
        o = await visibleOpts();
      }
    }
    let i = matchOptionText(o.texts, x);
    if (i < 0) {
      // menu con ricerca (Choices.js con casella, react-select): si scrive il testo
      const typing = editable || (await page.evaluate(() => { const a = document.activeElement; return !!a && /^(INPUT|TEXTAREA)$/.test(a.tagName); }).catch(() => false));
      if (typing) {
        await page.keyboard.type(x, { delay: 12 });
        for (let k = 0; k < 12 && i < 0; k++) {
          await page.waitForTimeout(200);
          o = await visibleOpts();
          i = matchOptionText(o.texts, x);
        }
      }
    }
    if (i < 0) {
      await page.keyboard.press('Escape').catch(() => {});
      const near = nearOptions(o.texts, x);
      const shown = (near.length ? near : o.texts.filter(Boolean).slice(0, 6)).map((t) => `"${t.slice(0, 30)}"`).join(', ');
      return { err: o.texts.length ? `opzione non trovata: ${x} (${near.length ? 'simili' : 'nel menu'}: ${shown}${!near.length && o.texts.length > 6 ? ` e altre ${o.texts.length - 6}` : ''})` : `il menu non mostra opzioni dopo il clic` };
    }
    await o.hs[i].click({ timeout: 4000 });
    return {};
  }

  /** Il filtro non trova elementi interattivi: le stesse parole nel testo della pagina (celle di tabella, etichette). */
  async filterText(page, snap, filter) {
    const alts = filterAlts(filter);
    if (!alts.length) return '';
    const en = this.cfg?.readEnglish;
    // 0.5.34: the number of page text lines with the words is always counted; the lines are shown only when no interactive
    // element matched (otherwise one line says how many there are and how to read them)
    // lines that are only the name of an interactive element (already listed above) are not page text
    const names = snap.items.map((i) => String(i.name || '').replace(/\s+/g, ' ').trim().toLowerCase()).filter(Boolean);
    let total = 0;
    for (const f of page.frames()) {
      total += await evalIn(f, ({ qs, names }) => { const own = new Set(names); return (document.body?.innerText || '').split('\n')
        .filter((l) => { const x = l.replace(/\s+/g, ' ').trim().toLowerCase(); return x && !own.has(x) && qs.some((q) => x.includes(q)); }).length; },
        { qs: alts.map((a) => a.toLowerCase()), names }, 3000).catch(() => 0);
    }
    if (snap.items.some((i) => matchesFilter(`${i.name} ${i.role} ${i.value || ''} ${i.ctx || ''}`, alts))) {
      if (!total) return '';
      return en ? `\n[${total} lines of page text contain "${filter}": browse_read mode:"find" query:"${alts.join('|')}" to read them]`
        : `\n[${total} righe del testo della pagina contengono "${filter}": browse_read mode:"find" query:"${alts.join('|')}" per leggerle]`;
    }
    const hits = [];
    for (const f of page.frames()) {
      try {
        const r = await evalIn(f, P.findTextInPage, { query: alts.join('|'), max: 15 }, 4000);
        hits.push(...r.hits);
      } catch {}
      if (hits.length >= 15) break;
    }
    if (!hits.length) return '';
    total = Math.max(total, hits.length);
    const shown = Math.min(15, hits.length);
    const more = total > shown ? (en ? `\n[${shown} of ${total} matching lines shown: browse_read mode:"find" or js for all]` : `\n[mostrate ${shown} di ${total} righe: browse_read mode:"find" per le altre]`) : '';
    return (en ? `\npage text with "${filter}" (not interactive, ${total} lines):\n` : `\ntesto della pagina con "${filter}" (non interattivo, ${total} righe):\n`) + hits.slice(0, 15).join('\n') + more;
  }


  // ---------- CAPTCHA e verifiche anti-bot ----------
  /** Verifica in corso nella pagina: null se nessuna, { err } se la pagina non e' leggibile (es. in navigazione). */
  async challenge(page) {
    let ch;
    try {
      ch = await page.mainFrame().evaluate(P.challengeInPage);
    } catch {
      return { err: true };
    }
    // Cloudflare gia' superato (cookie cf_clearance) e pagina con contenuto vero: resti dello script, non un muro
    if (ch && ch.block && /Cloudflare|anti-bot|Turnstile/.test(ch.kind)) {
      try {
        const cks = await page.context().cookies(page.url());
        if (cks.some((c) => c.name === 'cf_clearance')) {
          const rich = await page.mainFrame().evaluate(() => {
            const t = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').length;
            return t > 1500 && document.links.length > 10;
          });
          if (rich) return null;
        }
      } catch {}
    }
    return ch;
  }

  /**
   * Se la pagina e' bloccata da una verifica (o, con el, se il modulo di el contiene un CAPTCHA non risolto)
   * Colibri non la aggira: si mette in pausa, mostra una barra all'utente e riprende da solo quando la verifica
   * e' superata. Senza finestra (headless) riapre Chrome visibile sulla stessa pagina.
   * Ritorna { page, note, stuck }.
   */
  async humanGate(page, el = undefined) {
    const inline = el !== undefined;
    let ch = await this.challenge(page);
    if (!ch || ch.err) return { page, note: '' };
    if (ch.hard) {
      if (inline) return { page, note: '' };
      // 0.5.34: a 403 or 429 page is the site's answer (status and Retry-After), not a sign that the browser is detected
      const net = this.net.get(page);
      if (net && (net.docStatus === 403 || net.docStatus === 429)) return { page, stuck: true, note: this.refusedText(net.docStatus, page.url(), net.retryAfter) };
      // un blocco non si supera aspettando: si dice subito cosa fare
      const en = this.cfg.readEnglish;
      const how =
        this.cfg.mode === 'launch'
          ? (en ? 'retry in real Chrome mode (CB_MODE=cdp: your normal Chrome, not marked as automated)' : "riprova in modalita' Chrome reale (CB_MODE=cdp: il tuo Chrome normale, non segnato come automatizzato)")
          : (en ? 'the block concerns the connection or the profile: use another source (browse_search) or retry later' : 'il blocco riguarda la connessione o il profilo: usa un\'altra fonte (browse_search) o riprova piu\' tardi');
      return { page, stuck: true, note: en ? `the site ${hostOf(page.url())} blocked the browser (not a verification to solve): ${how}` : `il sito ${hostOf(page.url())} ha bloccato il browser (non e' una verifica da risolvere): ${how}` };
    }
    if (inline) {
      if (ch.block || ch.solved) return { page, note: '' };
      const inForm = await (el ? el.evaluate(P.captchaFormInPage) : page.mainFrame().evaluate(P.captchaFormInPage, null)).catch(() => false);
      if (!inForm) return { page, note: '' };
    } else if (!ch.block) return { page, note: '' };
    const sec = this.cfg.humanWait;
    // Chrome avviato da Playwright e' segnalato come automatizzato: alcuni siti ripropongono la verifica all'infinito
    const hint =
      !inline && this.cfg.mode === 'launch'
        ? '. Se la verifica si ripete in loop il sito blocca il Chrome automatizzato: usa la modalita\' Chrome reale (CB_MODE=cdp; Colibri avvia il tuo Chrome normale e non lo chiude)'
        : '';
    const ask0 = `chiedi all'utente di completarla nella finestra di Chrome, poi browse_view`;
    const ask = ask0 + hint;
    if (!sec) return { page, stuck: true, note: `verifica ${ch.kind} in corso: ${ask}` };
    const t0 = Date.now();
    const pre = [];
    const done = (c) => !c || (!c.err && (inline ? !c.block && c.solved : !c.block));
    const poll = async (until, banner) => {
      // l'attesa dell'utente non conta nel tempo massimo della chiamata (vedi index.js)
      this.humanActive = (this.humanActive || 0) + 1;
      try {
        return await pollInner(until, banner);
      } finally {
        this.humanActive--;
      }
    };
    const pollInner = async (until, banner) => {
      let c = ch;
      if (banner) await page.bringToFront().catch(() => {});
      while (!done(c) && Date.now() < until) {
        if (page.isClosed()) {
          if (!this.ctx) return { err: true, closed: true };
          page = await this.ensure();
        }
        if (banner) await page.mainFrame().evaluate(P.humanBannerInPage, { show: true, kind: ch.kind }).catch(() => {});
        await new Promise((r) => setTimeout(r, 700));
        c = await this.challenge(page);
        if (c && !c.err && c.kind) ch = c;
      }
      if (banner) await page.mainFrame().evaluate(P.humanBannerInPage, { show: false }).catch(() => {});
      return c;
    };
    let c;
    if (this.cfg.headless) {
      // molte verifiche (Cloudflare "Just a moment", Turnstile gestito) si superano da sole in pochi secondi
      c = await poll(t0 + Math.min(8, sec) * 1000, false);
      if (!done(c)) {
        if (inline || this.cfg.mode !== 'launch' || !this.cfg.humanShow)
          return { page, stuck: true, note: `verifica ${ch.kind} in corso ma il browser e' senza finestra (CB_HEADLESS): ${inline ? 'serve una finestra visibile' : ask}` };
        const url = page.url();
        await this.close();
        this.cfg.headless = false;
        page = await this.ensure();
        // 0.5.34 (S9): the visible window navigates only once the allowed-domains hook is installed
        if (this.cfg.allowed.length) await this.guardPage(page);
        await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await this.settle(page, 8000, 250, 300);
        pre.push('aperta una finestra visibile di Chrome per la verifica');
        ch = (await this.challenge(page)) || ch;
        c = await poll(t0 + sec * 1000, true);
      }
    } else c = await poll(t0 + sec * 1000, true);
    const s = Math.round((Date.now() - t0) / 1000);
    if (c && c.closed) return { page, stuck: true, note: 'finestra chiusa durante la verifica' };
    if (!done(c)) return { page, stuck: true, note: [...pre, `verifica ${ch.kind} ancora da completare dopo ${s} s: ${ask0} (riprende ad aspettare)${hint}`].join('; ') };
    await this.settle(page, 8000, 250, 200);
    return { page, note: [...pre, `verifica ${ch.kind} superata dopo ${s} s`].join('; ') };
  }

  // ---------- tool: do ----------
  resolve(snap, target, opts = {}) {
    // 0.5.30: reads with url do not open a tab; say so instead of "no element"
    if (!snap.items.length && (!this.page || this.page.isClosed() || this.page.url() === 'about:blank'))
      return { err: this.cfg.readEnglish ? 'No page open in the active tab (browse_read with url does not open one). Use browse_open first.'
        : 'nessuna pagina aperta nella scheda attiva (browse_read con url non la apre): usa prima browse_open' };
    if (typeof target === 'string' && /^(f\d+)?e\d+$/.test(target.trim())) {
      const id = target.trim();
      const it = snap.items.find((i) => i.id === id);
      if (it) return { it };
      // ref scaduto: la pagina ha ricreato l'elemento (finestra aperta, lista ridisegnata); stesso nome e ruolo
      const old = this.refInfo.get(id);
      if (old) {
        let same = snap.items.filter((i) => i.role === old.role && i.name === old.name);
        if (!same.length) same = snap.items.filter((i) => i.role === old.role && fold(i.name) === fold(old.name));
        if (same.length > 1 && old.ctx) same = same.filter((i) => i.ctx === old.ctx);
        if (same.length === 1) return { it: same[0], note: `${id} scaduto → ${same[0].id} "${same[0].name}"` };
      }
      return { err: `${target} non trovato: ref scaduto (pagina cambiata) o elemento non visibile ora` };
    }
    const qy = typeof target === 'string' ? { name: target } : target || {};
    if (!qy.name) return { err: 'target mancante: usa un ref (es. "e12") o un testo' };
    // confronto senza accenti, asterischi e punteggiatura
    const n = fold(qy.name);
    const row = qy.row ? fold(qy.row) : '';
    // ruoli scritti alla maniera ARIA/Playwright ("button", "radio", "textbox"): si accettano insieme a quelli di Colibri
    const want = qy.role ? ROLE_ALIAS[String(qy.role).toLowerCase()] || [String(qy.role)] : null;
    const cands = snap.items.filter((i) => (!want || want.includes(i.role)) && (!row || fold(i.ctx).includes(row)));
    const isLow = (i) => !!(snap.regions[i.reg] && snap.regions[i.reg].low);
    // priorita': esatto nel contenuto principale, esatto ovunque, parziale nel principale, parziale ovunque
    // anche il titolo dell'elemento (attributo title), ma il testo visibile viene prima
    const exact = cands.filter((i) => fold(i.name) === n);
    if (!exact.length) exact.push(...cands.filter((i) => i.tt && fold(i.tt) === n));
    const part = cands.filter((i) => fold(i.name).includes(n));
    let m = [];
    for (const tier of [exact.filter((i) => !isLow(i)), exact, part.filter((i) => !isLow(i)), part]) {
      if (tier.length) {
        m = tier;
        break;
      }
    }
    if (m.length > 1 && qy.n) m = [m[qy.n - 1]].filter(Boolean);
    if (!m.length && cands.length) {
      // ultima possibilita': somiglianza (refusi, sinonimi, altre lingue) con confidenza, come una domanda "choice"
      const r = choice(cands.map((i) => ({ key: i.id, logit: 7 * similarity(qy.name, i.name) - (isLow(i) ? 0.8 : 0), data: i })));
      // azioni che scrivono (fill/type): una corrispondenza per somiglianza non basta, si rischia di compilare un campo diverso
      // (es. "sql_query" -> "Aggiungi ai preferiti questa query SQL"). Si agisce solo con confidenza molto alta.
      const strictOk = !opts.write || r.confidence >= 0.97;
      if (strictOk && decide(r, PRESETS.balanced) === 'act') return { it: r.data, note: `"${qy.name}" → ${r.data.id} "${r.data.name}" per somiglianza (${Math.round(r.confidence * 100)}%)` };
      const alt = r.probs.filter((x) => x.key).slice(0, 3).map((x) => `${x.key} "${x.data.name}" ${Math.round(x.p * 100)}%`).join(' · ');
      return { err: this.cfg.readEnglish ? `No element "${qy.name}". Closest: ${alt}` : `nessun elemento "${qy.name}"${row ? ' nella riga "' + qy.row + '"' : ''}; piu' simili: ${alt}` };
    }
    if (!m.length) return { err: this.cfg.readEnglish ? `No matching element "${qy.name}"` : `nessun elemento "${qy.name}"${qy.role ? ' con ruolo ' + qy.role : ''}${row ? ' nella riga "' + qy.row + '"' : ''}` };
    // scrittura (fill/type) su un nome condiviso da campo e pulsante ("Cerca"): si scrive nel campo
    if (m.length > 1 && opts.write) {
      const ed = m.filter((i) => /^(text|area|combo|num|date|edit|pwd)$/.test(i.role));
      if (ed.length === 1) m = ed;
    }
    // stesso link ripetuto (immagine e titolo di un prodotto): stessa destinazione, si usa il primo
    if (m.length > 1 && m.every((i) => i.role === 'link' && i.href && i.href === m[0].href)) return { it: m[0] };
    if (m.length > 1) return { err: `"${qy.name}" ${this.cfg.readEnglish ? 'ambiguous' : 'ambiguo'} (${m.length}): ${m.slice(0, 5).map((i) => lineOf(i, true)).join(' | ')}` };
    return { it: m[0] };
  }

  async handle(it) {
    const h = await it.frame.evaluateHandle((id) => (window.__cb && window.__cb.byId.get(id)) || null, it.id);
    const el = h.asElement();
    if (!el) {
      await h.dispose();
      return null;
    }
    return el;
  }

  // elenco schede senza toccare le pagine: risponde anche se una scheda e' bloccata
  async tabList() {
    if (!this.ctx) await this.ensure();
    const cur = this.page;
    const pages = this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p));
    const url = (p) => {
      try {
        return p.url();
      } catch {
        return '?';
      }
    };
    return 'schede: ' + pages.map((p, k) => `${k + 1}${p === cur ? '*' : ''} ${url(p)}`).join(' | ');
  }

  /**
   * Passi di un blocco interrotto (errore, azione !c bloccata, verifica anti-bot): con resume:true si
   * riprendono senza che il modello li riscriva. given = passi nuovi che sostituiscono quello fermo
   * (corretto, o lo stesso con confirm:true); senza, il passo fermo si ripete cosi' com'era.
   * Valgono solo nella stessa scheda, per PLAN_TTL_MS, e una volta sola.
   */
  takePlan(given = []) {
    const p = this.plan;
    this.plan = null;
    if (!p) throw new Error('nessun blocco interrotto da riprendere: invia i passi');
    if (Date.now() - p.at > PLAN_TTL_MS) throw new Error(`il blocco interrotto e' scaduto (${Math.round(PLAN_TTL_MS / 60000)} min): invia di nuovo i passi`);
    if (p.page !== this.page || p.page.isClosed()) throw new Error('la scheda e\' cambiata dal blocco interrotto: invia di nuovo i passi');
    const head = given.length ? given : p.failed ? [p.failed] : [];
    return { steps: [...head, ...p.rest], saved: p.rest.length };
  }

  /** Quanti passi riprenderebbe resume:true (per il tempo massimo della chiamata), senza consumarli. */
  planSteps() {
    return this.plan ? [this.plan.failed, ...this.plan.rest].filter(Boolean) : [];
  }

  async run(steps, opts = {}) {
    return this.guardWhile(() => this.runSteps(steps, opts));
  }

  async runSteps(steps, { view = 'diff', resumed = 0, outcome = {}, deadline = Date.now() + 90000 } = {}) {
    const en = this.cfg.readEnglish;
    outcome.stopped = false;
    this.opened = null;
    this.cardCache.delete(this.page);
    if (steps.length && steps.every((s) => s && s.tab === 'list' && Object.keys(s).length === 1)) return `ok ${steps.length}/${steps.length} · ${await this.tabList()}`;
    this.plan = null;
    let page = await this.ensure();
    await this.toFront();
    // 0.5.33: steps on a tab with no page answered "ok" (an empty tab scrolled, height 800 px): say that no page is open,
    // unless the first step opens one
    const firstAct = steps.length && steps[0] ? ACTIONS.find((a) => steps[0][a] !== undefined) || '' : '';
    if (!resumed && page.url() === 'about:blank' && !['goto', 'back', 'tab'].includes(firstAct))
      throw new Error(en ? 'No page open in the tab: browse_read {url} reads a copy and does not open the page here. Use browse_open {url} first, or start the steps with {"goto":"<url>"}.'
        : 'Nessuna pagina aperta nella scheda: browse_read {url} legge una copia e non apre la pagina qui. Usa prima browse_open {url}, oppure inizia i passi con {"goto":"<url>"}.');
    const notes = [];
    if (resumed) notes.push(en ? `Resumed ${resumed} saved steps` : `ripresa: ${resumed} ${resumed > 1 ? 'passi salvati' : 'passo salvato'} in coda`);
    // passi scritti in forma non standard e riscritti da lib/steps.js: si mostra la forma giusta, una volta
    const fx = steps.map((s, i) => (s && s.fixed ? `${i + 1} ${s.fixed}` : '')).filter(Boolean);
    if (fx.length) notes.push(`passi riscritti (forma giusta: {"click":"e18"}, {"fill":"e5","text":"..."}): ${fx.slice(0, 3).join(' · ')}${fx.length > 3 ? ` · +${fx.length - 3}` : ''}`);
    let done = 0;
    let warns = 0;
    let t0s = 0;
    let stop = '';
    // passo da cui il blocco si e' fermato (failed = passo da rifare, rest = quelli mai eseguiti)
    let halt = null;
    const callPage = page;
    const g0 = await this.humanGate(page);
    page = g0.page;
    if (g0.note) notes.push(g0.note);
    // 0.5.34: a first step that leaves the page (goto, back, tab) is not stopped by the block on the page it leaves
    if (g0.stuck && !['goto', 'back', 'tab'].includes(firstAct)) {
      outcome.stopped = true;
      this.plan = { failed: null, rest: steps.slice(), page, at: Date.now() };
      return `ok 0/${steps.length} · ${en?'stopped':'fermo'}: ${g0.note}` + planHint(steps.length, false,en);
    }
    let snap = await this.collect();
    if (!this.last || this.last.page !== page) this.remember(snap);
    const touched = new Map();
    let lastFillId = null;
    if (snap.login || snap.captcha || snap.modal) this.actionWindow.clear();
    let beforeChange, visualWait;
    const startUrl = page.url();
    // segno del documento: se alla fine e' lo stesso, l'URL cambiato e' solo un aggiornamento della pagina (history API,
    // filtri scritti nell'indirizzo mentre si compila) e non un cambio di pagina: si risponde con il diff, non con la pagina intera
    const preserve = !!this.actionWindow.get(page)?.visualDoc && steps.every(s=>s.wait!==undefined || s.waitFor!==undefined || s.read || s.find);
    const startDoc = await page.mainFrame().evaluate(keep => {
      if (!keep) window.__cbAdded = [];
      return (window.__cbDoc = window.__cbDoc || Math.random().toString(36).slice(2));
    },preserve).catch(() => null);
    const startModal = this.last.modal;
    // iframe grandi all'inizio: se uno cambia documento durante i passi (modulo inviato dentro l'iframe), il suo testo
    // nuovo va nel diff (gli osservatori del testo aggiunto vivono solo nel documento principale)
    const frames0 = new Map((await this.bigFrames(page).catch(() => [])).map((x) => [x.f, x.url]));
    let readText = '';
    let groups = [];
    this.trail = [];

    for (let i = 0; i < steps.length; i++) {
      const st = steps[i] || {};
      const act = ACTIONS.find((a) => st[a] !== undefined);
      const tag = (en?'step ':'passo ')+(i+1);
      if (!act) {
        stop = `${tag}: azione non riconosciuta (${Object.keys(st).join(',') || 'vuoto'})`;
        halt = { i, failed: true };
        break;
      }
      // 0.5.31: models often "click body" to focus before scrolling or typing keys; nothing needs that click, and failing
      // on it stopped every later step. Skip it with a note instead (a click on the page body could hit a link).
      if (act === 'click' && typeof st.click === 'string' && /^\s*(?:body|html|document|page|window)\s*$/i.test(st.click) && !st.row && !st.within) {
        notes.push(`${tag}: ${en ? 'click on "' + st.click.trim() + '" skipped (scrolling and keys need no click)' : 'clic su "' + st.click.trim() + '" saltato (scorrere e premere tasti non richiedono clic)'}`);
        done++;
        continue;
      }
      if (!['goto', 'back', 'tab', 'wait', 'find', 'read'].includes(act) && page.url() !== 'about:blank' && !this.allowedUrl(page.url())) {
        // fuori dai domini consentiti: niente da riprendere
        stop = en ? `${tag}: BLOCKED, the page ${new URL(page.url()).hostname} is outside the allowed domains` : `${tag}: BLOCCATO, la pagina ${new URL(page.url()).hostname} e' fuori dai domini consentiti`;
        break;
      }
      try {
        const nx = steps[i + 1];
        this.nextAct = nx ? ACTIONS.find((a) => nx[a] !== undefined) || '' : '';
        t0s = Date.now();
        // pick senza campo usa quello scritto subito prima (fill/type), non uno di qualche passo fa
        if (!['fill', 'type', 'pick', 'wait'].includes(act)) this.lastFill = null;
        const baseline = beforeChange;
        const observe=['click','press','select','check'].includes(act);
        if (!['wait','waitFor','read','find'].includes(act)) this.actionWindow.clear();
        const eligible=observe && !snap.login && !snap.modal && !snap.captcha && this.cfg.mode==='launch';
        const immediate=observe && nx?.wait==='change';
        const track=eligible && (!nx || nx.wait!==undefined || (nx.waitFor!==undefined && !nx.role && nx.exact===undefined));
        const snapshot=immediate || track
          ? await evalIn(page.mainFrame(),controlChangeInPage,{limited:!immediate}).catch(error=>{
              if (immediate) throw error;
              return null;
            }) : null;
        beforeChange=immediate ? snapshot : null;
        const trailingIdle = nx?.wait==='idle' && i+2===steps.length;
        const r = act==='wait' && st.wait==='change'
          ? await this.waitChange(page,st,baseline)
          : await this.step(act, st, snap, page, deadline, trailingIdle);
        if (visualWait) await visualWait;
        visualWait=r?.visualWait;
        if (r?.partial) {
          stop = `${tag}: ${r.note}`;
          halt = { i, failed: true };
          break;
        }
        if (r && r.block) {
          stop = `${tag}: ${en?'BLOCKED':'BLOCCATO'} ${r.block}`;
          halt = { i, failed: true };
          break;
        }
        if (eligible && snapshot && page.url()===startUrl && snapshot.doc===snap.originTime)
          this.actionWindow.remember(page,snapshot,['click','press'].includes(act)?startDoc:null);
        if (act==='waitFor') this.actionWindow.consume(page);
        if (r && r.note) notes.push(`${tag}: ${r.note}`);
        if (r && r.warn) warns++;
        if (!this.nextAct && r?.groups) groups = r.groups;
        if (r && r.note && (act === 'read' || act === 'find')) readText += '\n' + r.note;
        if (r && r.id && (act === 'fill' || act === 'check')) touched.set(r.id, act);
        // la scelta da un elenco cambia il valore scritto prima ("Napoli" -> "NAPOLI - NA"): il campo si mostra nel diff
        if (act === 'pick' && lastFillId) touched.delete(lastFillId);
        lastFillId = r && r.id && (act === 'fill' || act === 'type') ? r.id : act === 'wait' ? lastFillId : null;
        if (act === 'select' && this.trail.length && st.option !== undefined) this.trail[this.trail.length - 1] += '=' + [].concat(st.option).join('/');
        if (act === 'pick') this.trail.push(String(st.pick).slice(0, 30));
        done++;
        this.stats.actions++;
        // 0.5.31: a step that lands on the browser's error page (failed navigation) stops the batch, so later steps
        // do not report on the error page (e.g. "the page does not grow when scrolled")
        const landed = this.page && !this.page.isClosed() ? this.page.url() : '';
        const blockedUrl = /^chrome-error:/.test(landed) ? this.blockedSince(this.page, this.callStart || t0s) : '';
        if (blockedUrl && this.page !== callPage && callPage && !callPage.isClosed() && this.owned.has(this.page) && (this.bornAt.get(this.page) || 0) >= (this.callStart || t0s)) {
          // 0.5.34: a tab opened by the page during this call that left for an excluded host is closed (going back would let
          // the page repeat the jump); the tab it came from becomes active again
          const h = hostOf(blockedUrl);
          await this.page.close().catch(() => {});
          this.page = callPage;
          await callPage.bringToFront().catch(() => {});
          stop = en ? `${tag}: the tab opened by the page went to ${h}, outside the allowed domains (no request sent): closed, back to ${callPage.url()}` + (i < steps.length - 1 ? '; later steps not run' : '')
            : `${tag}: la scheda aperta dalla pagina e' andata su ${h}, fuori dai domini consentiti (nessuna richiesta inviata): chiusa, di nuovo su ${callPage.url()}` + (i < steps.length - 1 ? '; passi successivi non eseguiti' : '');
          halt = { i, failed: false };
          break;
        }
        if (blockedUrl && this.cfg.mode !== 'launch') {
          // 0.5.34: in the user's Chrome a navigation stopped by the allowed domains is not undone by going back: the page
          // before could repeat it by script after the call, when the check is no longer active. The tab keeps the error page.
          const h = hostOf(blockedUrl);
          stop = en ? `${tag}: navigation to ${h} blocked: outside the allowed domains (${this.cfg.allowed.join(', ')}), no request sent; the tab shows the browser error page (open an allowed URL to continue)` + (i < steps.length - 1 ? '; later steps not run' : '')
            : `${tag}: navigazione verso ${h} bloccata: fuori dai domini consentiti (${this.cfg.allowed.join(', ')}), nessuna richiesta inviata; la scheda mostra la pagina di errore del browser (apri un URL consentito per continuare)` + (i < steps.length - 1 ? '; passi successivi non eseguiti' : '');
          halt = { i, failed: false };
          break;
        }
        if (/^chrome-error:/.test(landed)) {
          // 0.5.32: go back to the page the step started from, so the next call works on it (Haiku often clicked a
          // menu link that does not load and then needed one more call to reopen the page)
          let back = '';
          try { await this.page.goBack({ waitUntil: 'domcontentloaded', timeout: 10000 }); back = this.page.url(); } catch {}
          const ok = back && !/^chrome-error:/.test(back);
          const why = blockedUrl ? (en ? ` (${hostOf(blockedUrl)} is outside the allowed domains, no request sent)` : ` (${hostOf(blockedUrl)} e' fuori dai domini consentiti, nessuna richiesta inviata)`) : '';
          stop = en ? `${tag}: the navigation failed (browser error page)${why}; ` + (ok ? `went back to ${back}, the page before the click` : 'go back with {"back":true} or open a URL') + (i < steps.length - 1 ? '; later steps not run' : '')
            : `${tag}: navigazione fallita (pagina di errore del browser)${why}; ` + (ok ? `tornato a ${back}, la pagina prima del clic` : 'torna indietro con {"back":true} o apri un URL') + (i < steps.length - 1 ? '; passi successivi non eseguiti' : '');
          halt = { i, failed: false };
          break;
        }
      } catch (e) {
        stop = `${tag} (${act}): ${en?'error':'errore'}: ${en?toEnglish(firstLine(e)):firstLine(e)}`;
        halt = { i, failed: true };
        if (BROKEN.test(String((e && e.message) || e))) {
          const rp = await this.recover().catch(() => null);
          stop += rp && this.blankAfterRecover === rp ? ' (' + this.blankText() + ')'
            : en ? ' (tab reopened. Retry the step)' : ' (scheda bloccata: riaperta sulla stessa pagina, ripeti il passo)';
        }
        break;
      }
      if (this.newPages.length || this.pendingOpen.size) for (const n of await this.adoptNewPages(act, page, t0s)) notes.push(`${tag}: ${n}`);
      page = this.page;
      if (i < steps.length - 1) {
        if (/^(click|press|goto|back|tab|waitFor)$/.test(act)) {
          const g = await this.humanGate(page);
          page = g.page;
          if (g.note) notes.push(`${tag}: ${g.note}`);
          if (g.stuck) {
            stop = en ? `Stopped after step ${i+1}: verification required` : `fermo dopo il passo ${i + 1}: verifica da completare`;
            halt = { i, failed: false };
            break;
          }
        }
        snap = await this.freshSnap(snap, page);
      }
    }

    this.nextAct = '';
    if (this.pending.size) await Promise.race([Promise.all([...this.pending]), new Promise((r) => setTimeout(r, 15000))]);

    // 0.5.34: a tab opened by the page during this call, made active, that then left for an excluded host (the browser shows
    // its error page): it is closed and the tab it came from becomes active again
    if (this.cfg.allowed.length && this.page !== callPage && callPage && !callPage.isClosed() && this.page && !this.page.isClosed() &&
        this.owned.has(this.page) && (this.bornAt.get(this.page) || 0) >= (this.callStart || 0) && /^chrome-error:/.test(this.page.url())) {
      const b = this.blockedSince(this.page, this.callStart || 0);
      if (b) {
        await this.page.close().catch(() => {});
        this.page = callPage;
        await callPage.bringToFront().catch(() => {});
        notes.push(en ? `the tab opened by the page then went to ${hostOf(b)}, outside the allowed domains: closed, back to ${callPage.url()}`
          : `la scheda aperta dalla pagina e' poi andata su ${hostOf(b)}, fuori dai domini consentiti: chiusa, di nuovo su ${callPage.url()}`);
      }
    }
    page = this.page;
    outcome.stopped = !!stop;
    if (halt) {
      const rest = steps.slice(halt.i + 1);
      // la scheda di riferimento e' quella attiva ora (dopo un eventuale recover o una scheda nuova adottata)
      if (rest.length) this.plan = { failed: halt.failed ? steps[halt.i] : null, rest, page, at: Date.now() };
      stop += planHint(rest.length, halt.failed,en);
    }
    if (!stop) {
      const g = await this.humanGate(page);
      page = g.page;
      if (g.note) notes.push(g.note);
      if (g.stuck) outcome.stopped = true;
    }
    const tidy = await this.tidyTabs().catch(() => '');
    if (tidy) notes.push(tidy);
    if (!stop) {
      const saved = this.rememberFilters(startUrl, page.url());
      if (saved) notes.push(saved);
    }
    const recent=this.actionWindow.get(page);
    const visualDoc = page.url()===startUrl && steps.some(s=>s.click!==undefined || s.press!==undefined) ? startDoc : recent?.visualDoc;
    const after = await this.collect({visualDoc});
    if (after.swatches?.length && recent) recent.visualDoc=null;
    if (stop || after.login || after.captcha || after.modal) this.actionWindow.clear();
    if (after.swatches?.length && !after.captcha && !after.login) notes.push('New background: '+after.swatches.join(' | '));
    this.stats.observations++;
    const head = [`ok ${done}/${steps.length}` + (warns ? ` · ⚠ ${warns} ${en?'rejected':warns > 1 ? 'valori non accettati' : 'valore non accettato'}` : '') + (stop ? ' · ' + stop : '')];
    head.push(...notes, ...this.events.splice(0));

    let body = '';
    // vista "none": niente elenco, ma il testo comparso con un clic o un tasto nella stessa pagina (riquadro del
    // risultato) e' la risposta all'azione e costa poco: una riga
    // (se i passi finiscono gia' con una lettura, il testo e' gia' nella risposta)
    if (view === 'none' && !stop && page.url() === startUrl && steps.some((x) => x && typeof x === 'object' && (x.click !== undefined || x.press !== undefined)) && !steps.some((x) => x && typeof x === 'object' && (x.read !== undefined || x.find !== undefined))) {
      let fresh = [];
      try {
        fresh = await page.mainFrame().evaluate(P.addedTextInPage, 3);
      } catch {}
      const known = new Set(after.items.map((i) => i.name));
      fresh = fresh.filter((t) => t && !known.has(t) && !after.alerts.some((a) => a.includes(t) || t.includes(a)) && !/\bcookies?\b/i.test(t));
      if (fresh.length) head.push((en?'New text: ':'testo nuovo: ') + fresh.map((t) => t.slice(0, 160)).join(' | ').slice(0, 400));
    }
    // 0.5.30: with view:"none" a navigation used to pass unnoticed (the model then reused refs of the old page)
    if (view === 'none' && page.url() !== startUrl) head.push((en ? 'Page changed → ' : 'pagina cambiata → ') + page.url());
    if (view !== 'none') {
      const sameDoc = !!startDoc && page.url() !== startUrl && (await page.mainFrame().evaluate(() => window.__cbDoc).catch(() => null)) === startDoc;
      const navigated = (page.url() !== startUrl && !sameDoc) || !this.last || this.last.page !== page;
      const modalChanged = after.modal !== startModal;
      const cover = view === 'diff' ? readCover(readText, groups) : null;
      // iframe grandi passati a un'altra pagina (invio nel pannello del risultato): il loro testo va nella risposta
      // con qualsiasi vista, non solo nel diff
      const frameFresh = [];
      if (!navigated) {
        for (const x of await this.bigFrames(page).catch(() => [])) {
          if (frames0.get(x.f) === x.url) continue;
          const t = await evalIn(x.f, P.readTextInPage, { offset: 0, maxChars: 400 }, 3000).catch(() => null);
          const tx = t && !t.err ? String(t.text || '').replace(/\s*\n\s*/g, ' | ').trim() : '';
          if (tx) frameFresh.push(`iframe ${x.name} (${(x.url || '').replace(/^https?:\/\//, '').slice(0, 60)}): ${tx.slice(0, 300)}`);
        }
      }
      if (view === 'diff' && !navigated && !modalChanged) {
        let fresh = [];
        try {
          fresh = await page.mainFrame().evaluate(P.addedTextInPage, 4);
        } catch {}
        fresh.push(...frameFresh);
        frameFresh.length = 0;
        const known = new Set([...after.alerts, ...after.items.map((i) => i.name)]);
        // testo del banner dei cookie: i suoi pulsanti sono gia' nella riga "! banner cookie aperto", il testo informativo no
        const ckOpen = after.alerts.some((a) => a.startsWith('banner cookie') || a.startsWith('cookie banner:'));
        fresh = fresh.filter((t) => !known.has(t) && !after.alerts.some((a) => a.includes(t) || t.includes(a)) && !(cover && cover.has(t)) && !(ckOpen && /\bcookies?\b/i.test(t)));
        body = renderDiff(this.last.prev, after, { url: page.url(), tabs: this.tabs(), touched, fresh, skip: cover?.skip, grouped: cover?.grouped }) || '';
      }
      // l'esito e' gia' nella lettura finale: della pagina nuova bastano intestazione e conteggi
      if (!body && cover) body = (navigated ? (en ? 'page changed\n' : 'pagina cambiata\n') : '') + renderView(after, { url: page.url(), tabs: this.tabs(), rows: false, fullUrl: navigated });
      // fermo senza effetti visibili: l'errore elenca gia' i candidati (o il blocco dice cosa fare), della pagina bastano i conteggi
      if (!body && stop && !navigated && !modalChanged) body = renderView(after, { url: page.url(), tabs: this.tabs(), rows: !/ambiguo|simili:|BLOCCATO|ambiguous|closest:|BLOCKED/i.test(stop), maxChars: 1500 });
      if (!body) {
        body = (navigated ? (en ? 'page changed\n' : 'pagina cambiata\n') : '') + renderView(after, { url: page.url(), tabs: this.tabs(), max: this.cfg.maxItems, fullUrl: navigated });
        // pagina di esito con pochi elementi (dati ricevuti, conferma): il suo testo e' la risposta, si mostra subito
        if (navigated && after.items.length <= 6) {
          const t = await evalIn(page.mainFrame(), P.readTextInPage, { offset: 0, maxChars: 400 }, 3000).catch(() => null);
          const tx = t && !t.err ? String(t.text || '').replace(/^\[solo contenuto[^\]]*\]\s*/, '').replace(/\s*\n\s*/g, ' | ').trim() : '';
          // 0.5.30: say when the preview is cut, so the model reads the rest instead of trusting the excerpt
          const cut = t && t.total > 400 ? (en ? ` … (${t.total - 400} more chars: browse_read for the full page)` : ` … (altri ${t.total - 400} caratteri: browse_read per la pagina intera)`) : '';
          if (tx) body += `\n${en ? 'text' : 'testo'}: ${tx.slice(0, 400)}` + cut;
        }
      }
      if (frameFresh.length) body += '\n' + frameFresh.map((t) => '» ' + t).join('\n');
    }
    // 0.7.0: buttons that were not there before the steps (same document), for a script that replaces the view: names only, as the
    // page writes them, without brackets and control characters. Not the ones that need the user's approval, nor one that only
    // changed its name; the ones of the single entries ("Details R3", "Details R4", "Details R5") come last
    if (this.last && this.last.page === page && !after.modal && startDoc && (await page.mainFrame().evaluate(() => window.__cbDoc).catch(() => null)) === startDoc) {
      const prev = this.last.prev;
      const count = new Map();
      const word = new Map();
      const ends = (x) => { const w = x.split(/\s+/); return w.length > 1 ? ['<' + w[0], '>' + w[w.length - 1]] : []; };
      const btns = after.items.filter((i) => i.role === 'btn' && i.name);
      for (const i of btns) count.set(i.name, (count.get(i.name) || 0) + 1);
      for (const x of count.keys()) for (const w of ends(x)) word.set(w, (word.get(w) || 0) + 1);
      const each = (x) => ends(x).some((w) => word.get(w) > 2);
      const names = [...new Set(btns.filter((i) => !i.s && count.get(i.name) < 3 && !prev.keys.has(i.id) && !prev.btns.has(i.name) && !after.regions[i.reg]?.low).map((i) => i.name))];
      outcome.newButtons = [...names.filter((x) => !each(x)), ...names.filter(each)].map((x) => x.replace(/[\[\]\p{C}]/gu, '').trim()).filter(Boolean);
    }
    // with view:"none" nothing else would tell that the page now offers, say, "Show all"
    if (view === 'none' && !stop && !outcome.script && outcome.newButtons?.length) head.push(this.newButtonsNote(outcome.newButtons));
    this.remember(after);
    return head.join('\n') + (body ? '\n---\n' + body : '');
  }

  newButtonsNote(list) {
    const names = list.slice(0, 3).map((x) => JSON.stringify(x.slice(0, 40))).join(', ') + (list.length > 3 ? ` +${list.length - 3}` : '');
    return this.cfg.readEnglish ? `[appeared after the steps, not pressed: ${names}]` : `[comparsi dopo i passi, non premuti: ${names}]`;
  }

  /** Campi della pagina con i valori attuali (read fields senza query, describe senza target). */
  async formFields() {
    const snap = await this.collect();
    const rows = snap.items.filter((i) => /^(text|area|sel|combo|num|date|edit|chk|sw|rad|file|pwd|range)$/.test(i.role)).map((i) => lineOf(i));
    return rows.length ? (this.cfg.readEnglish?'Fields':'campi')+` (${rows.length}):\n` + rows.join('\n') : this.cfg.readEnglish?'No fields on page':'nessun campo nella pagina';
  }

  needConfirm(it, act, st) {
    if (!this.cfg.confirmSensitive || st.confirm === true) return '';
    if ((act === 'click' || act === 'check') && it && it.s === 'c') return this.cfg.readEnglish ? `!c ${it.id} "${it.name}": ask the user before retrying only this step with confirm:true` : `!c ${it.id} "${it.name}": chiedi conferma all'utente, poi ripeti solo questo passo con "confirm": true`;
    return '';
  }

  markInteraction(page) {
    if (this.cfg.mode !== 'launch' || page !== this.page || page.isClosed()) return;
    const url = page.url();
    if (!/^https?:/.test(url)) return;
    this.interacted.set(page, url);
    this.cache.delete(url);
    this.pendingReads.delete(url);
    this.cardCache.delete(page);
  }

  matchesTab(url) {
    if (this.cfg.mode !== 'launch' || !this.page || this.page.isClosed()) return false;
    try { return this.checkUrl(url) === this.page.url(); } catch { return false; }
  }

  // 0.5.34: a read by URL (text, table, cards, fields, find, laboratory, records, follow) may use the open tab instead of the
  // document only when the tab's document may be reused under the cache policy (public, anonymous, within its lifetime, same
  // identity). An action in the tab does not change this (Codex, 21/12): after an action a no-store or private page is read
  // again from its address, and fresh:true always is; the tab, with its filters, is read by omitting url.
  async tabServes(url, fresh) {
    if (fresh || !this.matchesTab(url)) return false;
    const p = this.page;
    if (this.privatePages.has(p)) return false;
    const v = await this.policy.verdict(p);
    return v.ok && await this.policy.valid(v.stamp, url);
  }

  async controlHint(page) {
    const text=await evalIn(page.mainFrame(),controlChangeInPage,{hint:true},1000).catch(()=>null);
    return text ? '. Visible: '+text : '';
  }

  async waitChange(page,step,baseline) {
    const frame = page.mainFrame();
    const pending=this.actionWindow.consume(page);
    const before = baseline || pending || await evalIn(frame,controlChangeInPage,{});
    const timeout = Math.min(15000,Math.max(100,step.timeout ?? 5000));
    const note = await evalIn(frame,controlChangeInPage,{before,timeout},timeout+2000);
    if (!note) throw new Error('No new enabled control or status within '+timeout+' ms'+await this.controlHint(page));
    if (note.startsWith('Document changed')) return {partial:true,note};
    return {note};
  }

  async step(act, st, snap, page, deadline, trailingIdle=false) {
    const changes = ['select','check','click','fill','type','press','pick','scroll'].includes(act);
    const before = changes && page.url();
    const result = await this.performStep(act, st, snap, page, deadline, trailingIdle);
    if (before && !result?.block && !result?.partial) {
      // A filter can update history.pushState without loading a new document.
      if (before === page.url() || (await page.evaluate(() => performance.timeOrigin).catch(()=>null)) === snap.originTime)
        this.markInteraction(page);
      if (['fill','type','select','check','pick'].includes(act) && /^https?:/.test(page.url())) this.typed.set(page, page.url());
    }
    return result;
  }

  async performStep(act, st, snap, page, deadline, trailingIdle) {
    const noteOut = [];
    const target = async (t, o = {}) => {
      // 0.5.32 (d5): a CSS selector ("#ts-15f5a1", ".card button.more") that matches an element on the page targets that element
      if (typeof t === 'string' && !/^(f\d+)?e\d+$/.test(t.trim()) && /^[#.[]|^[a-z][\w-]*[#.[:>]/i.test(t.trim())) {
        const id = await page.mainFrame().evaluate((sel) => {
          let e = null;
          try { e = document.querySelector(sel); } catch { return null; }
          if (!e || !window.__cb) return null;
          for (const [k, v] of window.__cb.byId) if (v === e || e.contains(v) || v.contains(e)) return k;
          return null;
        }, t.trim()).catch(() => null);
        if (id && snap.items.some((i) => i.id === id)) t = id;
      }
      let r = this.resolve(snap, t, o);
      let el = !r.err && (await this.handle(r.it));
      // ref non trovato o elemento sparito nel frattempo: si rilegge la pagina e si riprova (anche per nome)
      if (r.err || !el) {
        snap = await this.collect();
        const r2 = this.resolve(snap, t, o);
        if (!r2.err) {
          r = r2;
          el = await this.handle(r.it);
        }
      }
      if (r.err) throw new Error(r.err);
      if (r.note) noteOut.push(r.note);
      if (this.trail && r.it.name) this.trail.push(r.it.name.slice(0, 30));
      if (!el) throw new Error(`${r.it.id} non piu' presente: ref scaduto`);
      // stato vero dell'elemento, non quello dell'ultima lettura: un menu che dipende dalla scelta precedente
      // (marca -> anno -> modello) si attiva qualche istante dopo; si aspetta come farebbe una persona
      if (['click', 'select', 'fill', 'type', 'check', 'pick'].includes(act) && !st.force) {
        const original = r.it;
        const live = async () => {
          const state = await el.evaluate((e) => !e.isConnected ? null : !(e.disabled || e.getAttribute('aria-disabled') === 'true' || !!(e.closest && e.closest('fieldset[disabled]'))));
          if (state !== null) return state;
          // Un framework ha sostituito il nodo. Accetta solo un successore univoco nella stessa cornice.
          snap = await this.collect();
          const same = snap.items.filter((x) => x.frame === original.frame && x.role === original.role &&
            original.name && x.name === original.name && (!original.ctx || x.ctx === original.ctx));
          if (same.length !== 1) return false;
          const next = await this.handle(same[0]);
          if (!next) return false;
          el = next;
          r = { it: same[0] };
          return false;
        };
        let on = await live();
        // pulsanti disattivati (invio finche' il modulo non e' valido): errore subito, come prima; si aspetta solo per
        // menu e campi, che di solito si attivano dopo la scelta precedente
        if (!on && ['click', 'check'].includes(act) && !/^(combo|sel|text|num|date|area|edit)$/.test(r.it.role)) throw new Error(`${r.it.id} "${r.it.name}" e' disattivato`);
        if (!on) {
          const t0 = Date.now();
          const prev = this.disabledTimeout;
          const repeated = prev && prev.page === page && prev.id === original.id && prev.mut === snap.mut &&
            prev.url === page.url() && Date.now() - prev.at < 10000;
          const waitMs = repeated ? 600 : 8000;
          while (!on && Date.now() - t0 < waitMs) {
            await sleep(150);
            on = await live();
          }
          if (!on) {
            if (!repeated) this.disabledTimeout = { id: original.id, page, url: page.url(), mut: snap.mut, at: Date.now() };
            throw new Error(`${r.it.id} "${r.it.name}" e' disattivato ${repeated ? '(stato invariato dopo la prima attesa)' : "e non si e' attivato entro 8 s"}: verifica la scelta precedente con browse_read mode:"fields", usa pick o select per confermarla`);
          }
          this.disabledTimeout = null;
          noteOut.push(`${r.it.id} attivo dopo ${((Date.now() - t0) / 1000).toFixed(1)} s`);
        }
        if (r.it.flags.includes('off')) r = { ...r, it: { ...r.it, flags: r.it.flags.filter((f) => f !== 'off') } };
      }
      return { it: r.it, el };
    };
    const after = async (ms = 1500, min = 0) => this.settle(page, ms, 120, min);
    const res = await this.stepInner(act, st, snap, page, target, after, deadline, trailingIdle);
    if (noteOut.length) return { ...(res || {}), note: [...noteOut, res && res.note].filter(Boolean).join('; ') };
    return res;
  }

  /** Target a coordinate relative (0..1, come la domanda "box" di Jev): test di colpo e controlli di sicurezza. */
  async pointTarget(t, snap, page, st) {
    const vp = await page.evaluate(() => ({ w: innerWidth, h: innerHeight }));
    const x = Math.round(Math.min(1, Math.max(0, t.x)) * (vp.w - 1));
    const y = Math.round(Math.min(1, Math.max(0, t.y)) * (vp.h - 1));
    const hit = await page.mainFrame().evaluate(P.hitTestInPage, { x, y });
    const it = hit.id ? snap.items.find((i) => i.id === hit.id) : null;
    const what = it ? `${it.id} "${it.name}"` : `<${hit.tag}>${hit.text ? ' "' + hit.text + '"' : ''}`;
    const s = it ? it.s : hit.s;
    if (it && it.flags.includes('off')) throw new Error(`${what} e' disattivato`);
    if (s === 'x') return { block: `!x ${what}: campo riservato` };
    if (s === 'c' && this.cfg.confirmSensitive && st.confirm !== true) return { block: `!c clic a (${t.x}, ${t.y}) su ${what}: chiedi conferma all'utente, poi ripeti con "confirm": true` };
    return { x, y, what };
  }

  async stepInner(act, st, snap, page, target, after, deadline, trailingIdle) {
    // 0.5.34: while Colibri drives the user's Chrome (attach, cdp) with allowed domains, the tab a step works on carries the
    // domain hook too (a tab chosen with the tab step, a popup adopted during the call)
    // 0.5.34 (S5): it also waits for a hook still being installed, and a failure stops the step (no unchecked navigation)
    if (this.guardDepth && this.cfg.allowed.length && page && !page.isClosed()) {
      if (this.cfg.mode !== 'launch') this.callGuarded.add(page);
      await this.guardPage(page);
    }
    const pt = (t) => t && typeof t === 'object' && typeof t.x === 'number' && typeof t.y === 'number';
    if ((act === 'click' || act === 'hover') && pt(st[act])) {
      const r = await this.pointTarget(st[act], snap, page, st);
      if (r.block) return r;
      if (act === 'click') await page.mouse.click(r.x, r.y);
      else await page.mouse.move(r.x, r.y);
      if (!(await after(act === 'click' ? 10000 : 800, act === 'click' ? 300 : 0))) return { note: 'pagina ancora in caricamento dopo 10 s' };
      return { note: `${act === 'click' ? 'clic' : 'puntatore'} a (${st[act].x}, ${st[act].y}) su ${r.what}` };
    }

    switch (act) {
      case 'click': {
        const { it, el } = await target(st.click);
        const why = this.needConfirm(it, 'click', st);
        if (why) return { block: why };
        if (it.flags.includes('off')) throw new Error(`${it.id} "${it.name}" e' disattivato`);
        const g = await this.humanGate(page, el);
        if (g.stuck) return { block: g.note };
        if (st.force) await el.evaluate((e) => { if (typeof e.focus === 'function') e.focus(); e.click(); });
        else {
          const sig = () => page.evaluate(() => location.href + '|' + document.querySelectorAll('*').length + '|' + (document.body ? document.body.innerText.length : 0)).catch(() => '');
          const before = await sig();
          // casella o radio nascosta sotto un'etichetta disegnata (dimensione zero o trasparente): si clicca l'etichetta, come una persona
          let clickEl = el;
          if (/^(rad|chk|sw)$/.test(it.role)) {
            const lab = await el
              .evaluateHandle((x) => {
                const r = x.getBoundingClientRect();
                const cs = getComputedStyle(x);
                if (r.width > 2 && r.height > 2 && cs.visibility !== 'hidden' && cs.opacity !== '0') return null;
                const ok = (l) => l && l.getBoundingClientRect().width > 0;
                return (x.labels && [...x.labels].find(ok)) || (ok(x.closest('label')) ? x.closest('label') : null);
              })
              .catch(() => null);
            if (lab && lab.asElement()) clickEl = lab.asElement();
          }
          try {
            await clickEl.click({ timeout: 5000 });
          } catch (e) {
            const coverOf = () =>
              el
                .evaluate((x) => {
                  const r = x.getBoundingClientRect();
                  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                  if (!top || top === x || x.contains(top) || top.contains(x)) return r.width && r.height ? '' : 'invisibile';
                  let d = top.closest('dialog,[role=dialog],[role=alertdialog],[aria-modal=true],[class*=modal i],[class*=popup i],[class*=overlay i],[class*=backdrop i]');
                  // velo senza classi riconoscibili: antenato fisso che copre buona parte della finestra
                  if (!d)
                    for (let a = top, k = 0; a && a !== document.body && k < 8; a = a.parentElement, k++) {
                      const s = getComputedStyle(a);
                      const q = a.getBoundingClientRect();
                      if ((s.position === 'fixed' || s.position === 'absolute') && q.width * q.height > 0.25 * innerWidth * innerHeight) {
                        d = a;
                        break;
                      }
                    }
                  const lab = (n) => (n.getAttribute('aria-label') || (n.querySelector('h1,h2,h3,[class*=title i]') || {}).innerText || n.id || n.className || n.tagName).toString().replace(/\s+/g, ' ').trim().slice(0, 50);
                  return d ? 'modale "' + lab(d) + '"' : '<' + top.tagName.toLowerCase() + (top.id ? '#' + top.id : '') + '>';
                })
                .catch(() => '');
            // pubblicita' a tutto schermo sopra la pagina (Google "rewarded"/"vignette", "Advertisement"): un link
            // si apre lo stesso col suo indirizzo, come farebbe chi copia il link; i pulsanti restano bloccati
            const adOpen = async (cv) => {
              const ad = /#goog_rewarded|#google_vignette/.test(page.url()) || /advertis|annuncio|pubblicit|anzeige|publicit|\bads?\b|sponsor/i.test(cv || '');
              if (!ad || it.role !== 'link') return null;
              const href = await el.evaluate((x) => (x.href && /^https?:/.test(x.href) && !/^javascript:/i.test(x.getAttribute('href') || '') ? x.href : '')).catch(() => '');
              if (!href) return null;
              await page.goto(href, { waitUntil: 'domcontentloaded', timeout: 30000 });
              await after(10000, 300);
              return { note: [g.note, `${it.id} coperto da una pubblicita' a tutto schermo: aperto il link direttamente`].filter(Boolean).join('; ') };
            };
            const m = String(e && e.message).match(/(<[^>\n]{1,90}>)[^\n]*intercepts pointer events/);
            if (m) {
              const cv = await coverOf();
              const viaHref = await adOpen(cv && cv !== 'invisibile' ? cv : m[1]);
              if (viaHref) return viaHref;
              throw new Error(`${it.id} coperto da ${cv && cv !== 'invisibile' ? cv : m[1]}: chiudilo (Chiudi/×/Esc) oppure ripeti con "force": true`);
            }
            if (!/timeout|exceeded/i.test(String(e && e.message))) throw e;
            // il clic puo' essere arrivato (pagina lenta a rispondere): se la pagina e' cambiata e' riuscito
            await after(4000, 300);
            const now = await sig();
            if (now && before && now !== before) {
              if (!(await after(10000, 300))) return { note: `${it.id} clic in ritardo: pagina cambiata, ancora in caricamento` };
              return { note: [g.note, `${it.id} clic lento ma riuscito (la pagina e' cambiata)`].filter(Boolean).join('; ') };
            }
            const cover = await coverOf();
            if (cover === 'invisibile') throw new Error(`${it.id} "${it.name}" non e' visibile ora (dimensione zero): apri prima la sezione che lo contiene`);
            const viaHref = cover ? await adOpen(cover) : null;
            if (viaHref) return viaHref;
            if (cover) throw new Error(`${it.id} coperto da ${cover}: chiudilo (Chiudi/×/Esc) oppure ripeti con "force": true`);
            throw new Error(`${it.id} "${it.name}" non risponde al clic entro 5 s e la pagina non e' cambiata: ripeti con "force": true o usa browse_view`);
          }
        }
        if (!(await after(10000, 300))) return { note: [g.note, 'pagina ancora in caricamento dopo 10 s (usa waitFor o browse_view)'].filter(Boolean).join('; ') };
        // A sparse controls-only page can add its result after the normal quiet
        // period. End on the first mutation. Never delay a queued explicit wait.
        if ((!this.nextAct || trailingIdle) && snap.items.length <= 6 && !snap.login && !snap.captcha && !snap.modal) {
          const pending=el.evaluate(button => {
            if (window !== window.top || !button.isConnected ||
                !button.matches('button,input[type=button],[role=button]') ||
                button.closest('form') || window.__cbAdded?.length ||
                document.body.childElementCount > 16 || document.body.innerText.trim().length > 80 ||
                document.querySelector('input[type=password],iframe,dialog[open],[aria-modal=true]')) return;
            return new Promise(resolve => {
              const observer = new MutationObserver(finish);
              const timer = setTimeout(finish, 900);
              function finish() { clearTimeout(timer); observer.disconnect(); resolve(); }
              observer.observe(document.body, {subtree:true,childList:true,characterData:true,attributes:true});
            });
          }).catch(() => {});
          // Share the observation interval with a final idle wait.
          if (trailingIdle) return {visualWait:pending,note:g.note};
          await pending;
        }
        return g.note ? { note: g.note } : undefined;
      }
      case 'fill':
      case 'type': {
        // type senza ref: scrive nell'elemento che ha gia' il focus ("type": true) oppure dopo un clic a coordinate ({x,y})
        if (act === 'type' && (st.type === true || st.type === 'focus' || pt(st.type))) {
          if (pt(st.type)) {
            const r = await this.pointTarget(st.type, snap, page, st);
            if (r.block) return r;
            await page.mouse.click(r.x, r.y);
          }
          const pw = await page.evaluate(() => {
            const a = document.activeElement;
            return !!a && a.tagName === 'INPUT' && /^(password)$/i.test(a.type || '');
          });
          if (pw) return { block: '!x campo riservato (password): lo compila l\'utente nella finestra del browser' };
          await page.keyboard.type(String(st.text ?? ''), { delay: 12 });
          await after(2500);
          return { note: 'testo digitato nell\'elemento attivo' };
        }
        const { it, el } = await target(st[act], { write: true });
        if (it.s === 'x') return { block: `!x ${it.id} "${it.name}": campo riservato (password, carta, OTP, IBAN), lo compila l'utente nella finestra del browser` };
        if (it.role === 'sel') throw new Error(`${it.id} e' un menu: usa "select"`);
        this.lastFill = { el, page };
        if (/^(chk|rad|sw)$/.test(it.role)) throw new Error(`${it.id} e' una casella: usa "check"`);
        const text = String(st.text ?? '');
        const ev0 = this.events.length;
        let viaScript = false;
        let viaKeys = false;
        if (act === 'fill') {
          try {
            if (it.flags.includes('ro')) throw new Error('readonly');
            await el.fill(text, { timeout: 5000 });
            // widget che leggono il testo solo dai tasti (calendari bootstrap, maschere): un tasto innocuo fa partire keyup
            if (it.role === 'text') await el.press('End', { timeout: 2000 }).catch(() => {});
          } catch (e) {
            if (it.role === 'date') throw new Error(`data non accettata: per i campi data nativi usa il formato AAAA-MM-GG (${firstLine(e)})`);
            // editor di codice (CodeMirror, Monaco, Ace: phpMyAdmin, Adminer...): l'input vero e' una textarea di 1px coperta dal
            // testo renderizzato, quindi non "visibile" per Playwright. Si da' il focus via script e si inserisce da tastiera.
            if (/not visible|timeout|intercepts pointer|outside of the viewport/i.test(String(e && e.message)) && /^(area|edit|text)$/.test(it.role)) {
              await el.evaluate((x) => x.focus());
              await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
              await page.keyboard.insertText(text);
              viaKeys = true;
            } else if (!/readonly|not editable|editable/i.test(String(e && e.message))) throw e;
            else {
            // campi in sola lettura gestiti da widget (es. datepicker): valore impostato via script con eventi
            await el.evaluate((x, v) => {
              const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(x), 'value');
              if (set && set.set) set.set.call(x, v);
              else x.value = v;
              x.dispatchEvent(new Event('input', { bubbles: true }));
              x.dispatchEvent(new Event('change', { bubbles: true }));
              x.dispatchEvent(new Event('blur', { bubbles: true }));
            }, text);
            viaScript = true;
            }
          }
        } else {
          // elemento coperto da un overlay (es. editor di codice): il clic fallisce, si da' il focus via script
          try {
            await el.click({ timeout: 5000 });
          } catch (e) {
            if (!/timeout|intercepts pointer|not visible|outside of the viewport/i.test(String(e && e.message))) throw e;
            await el.evaluate((x) => x.focus());
          }
          // campi che aprono una finestra (motori di ricerca voli, selettori di luogo): il focus passa a un altro campo
          // dopo un attimo e i tasti premuti subito andrebbero persi. Si attende che il cursore sia in un campo
          // modificabile (subito, per un campo normale) e si scrive li'.
          const frame = (await el.ownerFrame().catch(() => null)) || page.mainFrame();
          // firma di cio' che ha il cursore e delle finestre aperte: finche' cambia, il focus sta ancora spostandosi.
          // I campi normali sono stabili subito (nessun ritardo); un campo a finestra richiede 2-3 letture uguali.
          const sig = () =>
            frame
              .evaluate(() => {
                const a = document.activeElement;
                const ed = !!a && ((/^(input|textarea)$/i.test(a.tagName) && !a.readOnly && !a.disabled) || a.isContentEditable);
                const dlg = document.querySelectorAll('[role=dialog],dialog,[aria-modal=true]').length;
                return `${ed ? 1 : 0}|${a ? a.tagName + '#' + a.id + '|' + (a.getAttribute('aria-label') || a.name || '') : ''}|${dlg}`;
              })
              .catch(() => 'x');
          const popup = it.role === 'combo' || /^(menu|clk|area)$/.test(it.role);
          let last = '';
          let same = 0;
          for (let k = 0; k < 12; k++) {
            const s = await sig();
            same = s === last ? same + 1 : 0;
            last = s;
            if (s.startsWith('1') && (!popup || same >= 2)) break;
            await page.waitForTimeout(60);
          }
          await frame
            .evaluate(() => {
              const a = document.activeElement;
              if (a && typeof a.select === 'function') a.select();
            })
            .catch(() => {});
          await page.keyboard.type(text, { delay: 12 });
          // verifica: se il focus si e' spostato durante la digitazione manca qualche carattere; si riscrive tutto in un colpo
          const got = await frame.evaluate(() => (document.activeElement && 'value' in document.activeElement ? document.activeElement.value : null)).catch(() => null);
          if (got !== null && got !== text) {
            await frame.evaluate(() => document.activeElement && typeof document.activeElement.select === 'function' && document.activeElement.select()).catch(() => {});
            await page.keyboard.insertText(text);
          }
        }
        await after(act === 'type' ? 2500 : 1500);
        // il portale valida all'uscita dal campo (change/blur): si esce come farebbe l'utente, poi si rilegge
        if (act === 'fill' && it.role !== 'combo' && !viaScript && !/^(pick|press|type|hover|wait|waitFor)$/.test(this.nextAct || '')) {
          await el
            .evaluate((e) => {
              // campi con suggerimenti: uscire chiuderebbe l'elenco da scegliere
              if (e !== document.activeElement || e.getAttribute('aria-autocomplete') || e.getAttribute('list') || e.hasAttribute('aria-controls') || e.hasAttribute('aria-expanded') || e.type === 'search') return;
              e.blur();
            })
            .catch(() => {});
          await after(1200);
        }
        const v = await el.evaluate((e) => ('value' in e ? e.value : e.innerText || '')).catch(() => null);
        const box = this.events.slice(ev0).filter((x) => /^finestra (alert|confirm|prompt)/.test(x));
        const said = box.length ? ` · il sito ha risposto ${box.map((x) => x.replace(/^finestra \w+ /, '').replace(/ -> .*$/, '')).join(' ')}` : '';
        // l'editor di codice tiene il testo nel proprio modello, non nella textarea: il valore letto non e' confrontabile
        if (!viaKeys && act === 'fill' && (await el.evaluate((e) => !!(e.closest && e.closest('.CodeMirror,.cm-editor,.monaco-editor,.ace_editor'))).catch(() => false))) viaKeys = true;
        if (viaKeys) return { id: it.id, note: `${it.id} "${it.name}" e' un editor coperto: testo inserito da tastiera, non verificabile dal campo (controlla con browse_view)` };
        if (v !== null && act === 'fill' && v.trim() !== text.trim())
          return { id: it.id, warn: true, note: `⚠ ${it.id} "${it.name}" valore ora "${String(v).slice(0, 60)}" (richiesto "${text.slice(0, 40)}"): il campo non l'ha accettato${said}` };
        if (said) return { id: it.id, warn: true, note: `⚠ ${it.id} "${it.name}"${said}` };
        if (viaScript) return { id: it.id, note: `${it.id} e' in sola lettura: valore impostato via script, verifica che il portale lo accetti` };
        return { id: it.id };
      }
      case 'select': {
        const { it, el } = await target(st.select);
        if (it.s === 'x') return { block: `!x ${it.id} "${it.name}": campo riservato, lo compila l'utente` };
        const opt = st.option ?? st.value ?? st.text;
        if (opt === undefined || opt === '') throw new Error(`manca "option": es. {"select":"${it.name}","option":"testo dell'opzione"}`);
        if (it.role === 'combo') {
          // menu disegnato (Choices.js, listbox personalizzate): si apre con un clic e si clicca l'opzione, come una persona
          const x = String(Array.isArray(opt) ? opt[0] : opt);
          const r = await this.comboSelect(page, el, x);
          if (r.err) throw new Error(`${it.id} "${it.name}": ${r.err}`);
          await after(1500);
          return { id: it.id };
        }
        if (it.role !== 'sel') throw new Error(`${it.id} non e' un <select>: per menu personalizzati usa "click" e poi "pick"`);
        let want = (Array.isArray(opt) ? opt : [opt]).map((x) => String(x ?? ''));
        const isMulti = await el.evaluate((s) => !!s.multiple).catch(() => false);
        // menu multiplo con un elenco in una sola stringa ("Item 1, Item 2"): se nessuna opzione si chiama cosi', sono piu' opzioni
        if (isMulti && want.length === 1) {
          const whole = await el.evaluate((s, x) => {
            const n = (v) => (v || '').replace(/\s+/g, ' ').trim().toLowerCase();
            return [...s.options].some((o) => n(o.label || o.text) === n(x) || o.value === x);
          }, want[0]);
          const parts = whole ? [] : splitList(want[0]);
          if (parts.length > 1) want = parts;
        }
        if (isMulti) {
          // clic veri sulle opzioni (il primo senza tasti, gli altri con Ctrl/Cmd), come farebbe una persona: alcune pagine
          // reagiscono solo al clic sull'opzione e non all'evento change. Se non riesce, si imposta il valore come prima.
          const idx = await el.evaluate((s, w) => {
            const n = (x) => (x || '').replace(/\s+/g, ' ').trim().toLowerCase();
            const o = [...s.options];
            return w.map((x) => {
              let k = o.findIndex((p) => n(p.label || p.text) === n(x) || p.value === x);
              if (k < 0) k = o.findIndex((p) => n(p.label || p.text).includes(n(x)));
              return k;
            });
          }, want);
          if (!idx.includes(-1) && idx.length) {
            const opts = await el.$$('option');
            let clicked = true;
            for (let k = 0; k < idx.length && clicked; k++) {
              await opts[idx[k]].click({ timeout: 2500, modifiers: k ? ['ControlOrMeta'] : [] }).catch(() => (clicked = false));
            }
            const got = clicked && (await el.evaluate((s, w) => w.every((i) => s.options[i].selected) && [...s.options].filter((o) => o.selected).length === w.length, idx).catch(() => false));
            if (got) {
              await after(1500);
              return { id: it.id };
            }
          }
        }
        // opzione cercata nella pagina: testo o valore uguale, poi numero uguale ("1" = "01"), poi nome del mese in un menu
        // di numeri ("Gennaio" = "01") o il contrario, infine "contiene". Le corrispondenze sicure si scelgono subito
        // (niente attesa di 3 s per un'opzione che non arrivera'); con "contiene" si prova prima la scelta esatta
        const m = await el.evaluate(optionMatch, want).catch(() => ({ vals: want.map(() => null), loose: true }));
        if (!m.vals.includes(null) && !m.loose) await el.selectOption(m.vals.map((value) => ({ value })), { timeout: 3000 });
        else {
          try {
            await el.selectOption(want, { timeout: m.vals.includes(null) ? 3000 : 1500 });
          } catch {
            const miss = want.filter((_, k) => m.vals[k] === null);
            if (miss.length) {
              const near = miss.flatMap((x) => (m.near && m.near[x]) || []);
              throw new Error(`opzione non trovata: ${miss.join(', ')}${near.length ? ` (simili: ${near.map((t) => `"${t.slice(0, 40)}"`).join(', ')})` : ` (browse_read describe ${it.id} per l'elenco)`}`);
            }
            await el.selectOption(m.vals.map((value) => ({ value })), { timeout: 3000 });
          }
        }
        await after(1500);
        const now = await el.evaluate((s) => [...s.selectedOptions].map((o) => (o.label || o.text).trim())).catch(() => null);
        if (now && !now.length) return { id: it.id, note: `${it.id} risulta senza selezione: il componente ha annullato la scelta` };
        return { id: it.id };
      }
      case 'check': {
        const { it, el } = await target(st.check);
        const want = st.on !== false;
        if (!/^(chk|rad|sw)$/.test(it.role)) throw new Error(`${it.id} non e' una casella`);
        if (want) {
          const why = this.needConfirm(it, 'check', st);
          if (why) return { block: why };
        }
        try {
          await el.setChecked(want, { timeout: 3000 });
        } catch (e) {
          const lab = await el.evaluateHandle((x) => (x.labels && x.labels[0]) || null);
          const le = lab.asElement();
          if (!le) throw e;
          const cur = await el.evaluate((x) => !!x.checked);
          if (cur !== want) await le.click({ timeout: 3000 });
        }
        await after(800);
        const now = await el.evaluate((x) => (typeof x.checked === 'boolean' ? x.checked : x.getAttribute('aria-checked') === 'true'));
        if (now !== want) return { id: it.id, note: `${it.id} e' ancora ${now ? 'selezionato' : 'non selezionato'}` };
        return { id: it.id };
      }
      case 'press': {
        // Ctrl+A/C/V/X/Z scritti dai modelli: su macOS il tasto giusto e' Cmd (Ctrl+A li' sposta solo il cursore)
        const key = String(st.press).replace(/^(control|ctrl)\+([acvxz])$/i, (_, __, k) => 'ControlOrMeta+' + k.toLowerCase());
        let it = null;
        let el = null;
        let guard = null;
        if (st.target !== undefined) ({ it, el } = await target(st.target));
        const enter = /(?:^|\+)(?:Enter|NumpadEnter|[\r\n])$/.test(key);
        const activate = enter || /(?:^|\+)(?:Space| )$/.test(key);
        let g = { note: '' };
        if (enter) {
          g = await this.humanGate(page, el);
          if (g.stuck) return { block: g.note };
        }
        if (activate && this.cfg.confirmSensitive && st.confirm !== true) {
          // A focused control may belong to a nested frame. Inspect and guard
          // its own document, even when the caller supplied no reference.
          let current = el;
          try {
            if (!current) current = await focusedControl(page);
            const frame = await current.ownerFrame();
            if (!frame) throw new Error('No owner frame');
            if (!it) {
              const id = await current.evaluate(a => window.__cb?.byEl?.get(a));
              if (id) it = snap.items.find(i => i.id === id && i.frame === frame);
            }
            const block = this.needConfirm(it, 'click', st);
            if (block) return { block };
            // Widgets still receive their key. Suppress only the submission.
            if (await current.evaluate(needsSubmitGuard) && !(await current.evaluate(searchField))) {
              if (!await current.evaluate(submitGuard)) throw new Error('Cannot guard this form');
              guard = frame;
            }
          } catch {
            return { block: '!c Cannot verify the focused control. Inspect the form before retrying.' };
          } finally {
            if (!el && current) await current.dispose().catch(() => {});
          }
        }
        const u0 = page.url();
        try {
          if (el) await el.press(key, { timeout: 5000 });
          else await page.keyboard.press(key);
          await after(6000, 300);
        } finally {
          if (guard) {
            const hits = await guard.evaluate(submitGuard, false).catch(() => -1);
            if (hits > 0) g.note = [g.note, this.cfg.readEnglish
              ? 'Form submission suppressed (!c). Ask the user before submitting with confirm:true.'
              : 'Tasto premuto, invio del modulo soppresso (!c): chiedi conferma prima di usare il pulsante con "confirm": true'].filter(Boolean).join(' · ');
            else if (hits < 0 && page.url() !== u0) g.note = [g.note, 'dopo Invio la pagina e\' cambiata'].filter(Boolean).join(' · ');
          }
        }
        const nn = g.note;
        return nn ? { note: nn } : undefined;
      }
      case 'pick': {
        const text = String(st.pick);
        const field = st.target !== undefined ? (await target(st.target, { write: true })).el :
          this.lastFill?.page === page ? this.lastFill.el : null;
        let loc;
        // suggerimenti noti (ruoli, librerie) oppure, se mancano, una lista qualsiasi sotto il campo attivo con una classe
        // da suggerimenti (div.suggestions > div): l'elemento scelto viene marcato e cliccato
        const generic = page.locator('[data-cb-pick]');
        const look = async (ms) => {
          const t0 = Date.now();
          do {
            const list = await this.optionList(field);
            loc = (list || page.locator(PICK_SEL)).filter({ hasText: text }).filter({ visible: true });
            if (await loc.first().isVisible().catch(() => false)) return loc;
            if (!list && (await page.evaluate(P.nearSuggestInPage, text).catch(() => false))) return generic;
            await page.waitForTimeout(200);
          } while (Date.now() - t0 < ms);
          return null;
        };
        let found = await look(st.target !== undefined ? 400 : 1200);
        if (!found) {
          // nessuna lista aperta. Campo: target, quello col focus o quello appena compilato
          let fel = null;
          if (st.target !== undefined) fel = field;
          else {
            const h = await page.evaluateHandle(() => { const a = document.activeElement; return a && (/^(INPUT|TEXTAREA)$/.test(a.tagName) || a.isContentEditable) ? a : null; }).catch(() => null);
            fel = (h && h.asElement()) || null;
            if (!fel && this.lastFill && this.lastFill.page === page && (await this.lastFill.el.evaluate((e) => e.isConnected).catch(() => false))) fel = this.lastFill.el;
          }
          if (fel) {
            const nn = (x) => (x || '').replace(/\s+/g, ' ').trim().toLowerCase();
            const cur = nn(await fel.evaluate((e) => ('value' in e ? e.value : e.innerText || '')).catch(() => ''));
            await fel.focus().catch(() => {});
            if (cur && nn(text).startsWith(cur)) {
              // il campo ha gia' l'inizio del testo (compilato con fill, che non preme tasti): molti autocompletamenti
              // partono solo dai tasti, quindi si digita un carattere e lo si cancella
              await fel.press('End', { timeout: 2000 }).catch(() => {});
              await page.keyboard.type(' ', { delay: 20 });
              await page.keyboard.press('Backspace');
            } else {
              // si scrive la parte che si cerca ("NAPOLI - NA" -> "NAPOLI", "Milano (MI)" -> "Milano"), come farebbe una persona
              const typed = text.split(/\s+[-–(|,]\s*|,\s*/)[0].trim() || text;
              await fel.fill('', { timeout: 3000 }).catch(() => {});
              await page.keyboard.type(typed, { delay: 12 });
            }
            found = await look(4000);
          }
        }
        if (!found) throw new Error(`nessun suggerimento visibile con "${text}"${st.target === undefined ? ': indica il campo con "target"' : ''}`);
        loc = found;
        if (found === generic) {
          await generic.first().click({ timeout: 4000 });
          await page.evaluate(() => { for (const o of document.querySelectorAll('[data-cb-pick]')) o.removeAttribute('data-cb-pick'); }).catch(() => {});
          await after(2500, 150);
          return;
        }
        const norm = (s) => s.replace(/\s+/g, ' ').trim().toLowerCase();
        const texts = (await loc.allInnerTexts().catch(() => [])).slice(0, 30);
        const idx = Math.max(0, texts.findIndex((t) => norm(t) === norm(text)));
        await loc.nth(idx).click({ timeout: 4000 });
        await after(2500, 150);
        return;
      }
      case 'hover': {
        const { el } = await target(st.hover);
        await el.hover({ timeout: 4000 });
        await after(800);
        return;
      }
      case 'scroll': {
        const s = st.scroll;
        if (typeof s === 'number' || (s && typeof s === 'object' && s.name === undefined && (typeof s.y === 'number' || typeof s.x === 'number') && (Math.abs(s.y || 0) > 1 || Math.abs(s.x || 0) > 1))) {
          // pixel: scroll:300 (giu'), scroll:-300 (su), scroll:{x,y}
          const dx = typeof s === 'number' ? 0 : Number(s.x) || 0;
          const dy = typeof s === 'number' ? s : Number(s.y) || 0;
          await page.mouse.wheel(dx, dy);
        } else if (s === 'down' || s === 'up') await page.mouse.wheel(0, (s === 'down' ? 1 : -1) * Math.round(this.stats.vh * 0.85));
        else if (s === 'top' || s === 'bottom') await page.evaluate((b) => window.scrollTo(0, b ? document.documentElement.scrollHeight : 0), s === 'bottom');
        else if (isScrollAll(s)) return this.scrollAll(page, deadline);
        else {
          const { el } = await target(s);
          await el.scrollIntoViewIfNeeded({ timeout: 3000 });
        }
        await after(800);
        return;
      }
      case 'wait': {
        if (st.wait === 'change') return this.waitChange(page,st);
        if (st.wait === 'idle') {
          const t0 = Date.now();
          const ok = await this.settle(page, 15000, 500, 300);
          const s = ((Date.now() - t0) / 1000).toFixed(1);
          return { note: this.cfg.readEnglish ? (ok ? `page stable after ${s} s` : 'page still loading after 15 s') : ok ? `pagina stabile dopo ${s} s` : 'pagina ancora in caricamento dopo 15 s' };
        }
        await page.waitForTimeout(Math.min(Math.max(0, Number(st.wait) || 0), 10000));
        return;
      }
      case 'waitFor': {
        const t = String(st.waitFor);
        const ms = Math.min(Math.max(Number(st.timeout) || 15000, 300), 15000);
        if (st.role) {
          if (!t.trim() || !/^[a-z]+$/.test(st.role)) throw new Error('Expected an accessible role and name');
          const loc = page.getByRole(st.role, { name:t, exact:true, disabled:false }).filter({visible:true}).first();
          await loc.waitFor({state:'visible', timeout:ms}).catch(async e=>{
            if (e.name!=='TimeoutError') throw e;
            throw new Error('No enabled '+st.role+' '+JSON.stringify(t)+' within '+ms+' ms'+await this.controlHint(page)+'. For unknown targets use wait:"change" after click.');
          });
          return {note:'ready '+st.role+' '+JSON.stringify(t)};
        }
        // il testo compare spesso prima in elementi nascosti (menu chiusi, modelli): si attende la prima copia VISIBILE
        const postAction = st.exact===undefined && this.actionWindow.get(page)?.before;
        const pattern = postAction ? waitPattern(t.trim()) : t;
        const oldLink = postAction?.navOverflow || postAction?.nav?.some(label=>pattern instanceof RegExp
          ? pattern.test(label) : label.toLowerCase().includes(pattern.toLowerCase()));
        const target = page.getByText(pattern, {exact:!!st.exact});
        // Ignore site navigation for implicit post-action waits. An explicit
        // text or role request still targets the entire page.
        const match = oldLink ? target.and(page.locator(
          ':not(:is(nav,aside,[role=navigation],[role=menu]) a, :is(nav,aside,[role=navigation],[role=menu]) a *)'
        )) : target;
        const visible = match.filter({visible:true}).first();
        // 0.5.32: stop waiting when the page has stopped changing for 3 s with nothing loading (the text will not come,
        // e.g. "129 of 129" when the page ends with "All 129 entries loaded"), and say what the page shows instead
        let quietStop = false, settled = false;
        const quiet = (async () => {
          const t0 = Date.now(); let last = t0, sig = '';
          while (!settled && Date.now() - t0 < ms - 600) {
            await new Promise((r) => setTimeout(r, 500));
            const now = await page.evaluate(() => {
              const re = /(?<![\w-])(loading|please wait|caricamento|chargement|cargando|wird geladen)(?![\w-])/i;
              const b = document.body;
              return (b ? b.innerText.length : 0) + '/' + document.getElementsByTagName('*').length + '/' + (b && re.test(b.innerText.slice(0, 20000)) ? 'L' : '');
            }).catch(() => 'x');
            if (now !== sig || now.endsWith('L')) { sig = now; last = Date.now(); continue; }
            if (Date.now() - last >= 3000 && Date.now() - t0 >= 4000) { quietStop = true; return; }
          }
        })();
        await Promise.race([visible.waitFor({ state: 'visible', timeout: ms }), quiet.then(() => { if (quietStop) throw new Error('quiet'); return new Promise(() => {}); })])
          .finally(() => { settled = true; })
          .catch(async () => {
            const n = await match.count().catch(() => 0);
            const s = ms >= 1000 && ms % 1000 === 0 ? `${ms / 1000} s` : `${ms} ms`;
            if (quietStop) {
              const shows = await page.evaluate(() => [...document.querySelectorAll('p,span,div,li,strong,small,em,h1,h2,h3,output,[role=status]')]
                .filter((e) => e.childElementCount === 0 && e.textContent.trim().length > 2 && e.textContent.length < 80 && e.getClientRects().length &&
                  /\b(loaded|complete|completed|finished|done|ready|no more|end of|results?|entries|items|of \d)/i.test(e.textContent))
                .slice(0, 3).map((e) => e.textContent.replace(/\s+/g, ' ').trim())).catch(() => []);
              throw new Error((this.cfg.readEnglish ? `${JSON.stringify(t)} did not appear and the page stopped changing` : `testo "${t}" non apparso e la pagina ha smesso di cambiare`) +
                (shows.length ? (this.cfg.readEnglish ? '; the page shows: ' : '; la pagina mostra: ') + shows.map((x) => JSON.stringify(x)).join(', ') : '') + await this.controlHint(page));
            }
            throw new Error((this.cfg.readEnglish ? `${JSON.stringify(t)} not visible within ${s}` : n ? `testo "${t}" presente (${n}) ma non visibile entro ${s}` : `testo "${t}" non apparso entro ${s}`)+await this.controlHint(page)+
              (postAction ? '. For unknown targets use wait:"change" after click.' : ''));
          });
        // la riga vista va nella risposta: un messaggio di esito puo' sparire prima della fine dei passi
        const seen = await visible.innerText({ timeout: 1000 }).then((x) => x.replace(/\s+/g, ' ').trim(), () => '');
        await after(800);
        if (seen && seen.length <= 160) return { note: (this.cfg.readEnglish?'Seen ':'visto ')+JSON.stringify(seen) };
        return;
      }
      case 'goto': {
        const u = this.checkUrl(String(st.goto), { strip: true });
        ({ page } = await this.navTo(page, u));
        await after(8000, 300);
        const ck = await this.dismissCookies(page);
        const pop = await this.dismissPopup(page);
        const nn = [ck && `cookie rifiutati (${ck})`, pop].filter(Boolean).join('; ');
        if (nn) return { note: nn };
        return;
      }
      case 'back':
        await page.goBack({ waitUntil: 'domcontentloaded', timeout: 15000 });
        await after(4000, 200);
        return;
      case 'tab': {
        const pages = this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p));
        if (st.tab === 'close') {
          if (pages.length < 2) throw new Error("e' l'unica scheda aperta");
          await within(page.close(), 5000).catch(() => {});
          this.page = this.ctx.pages().filter((p) => !p.isClosed() && !this.inUse.has(p)).pop();
        } else if (st.tab === 'active') {
          const p = await this.useActive();
          if (!p) throw new Error('nessuna scheda aperta');
          let u = '';
          try {
            u = p.url();
          } catch {}
          return { note: `scheda attiva dell'utente: ${u}` };
        } else if (st.tab === 'list') {
          const url = (p) => {
            try {
              return p.url();
            } catch {
              return '?';
            }
          };
          return { note: 'schede: ' + pages.map((p, k) => `${k + 1}${p === page ? '*' : ''} ${url(p)}`).join(' | ') };
        } else {
          const p = pages[Number(st.tab) - 1];
          if (!p) throw new Error(`scheda ${st.tab} inesistente (aperte: ${pages.length})`);
          this.page = p;
        }
        await within(this.page.bringToFront(), 3000).catch(() => {});
        return;
      }
      case 'upload': {
        const { it, el } = await target(st.upload);
        if (this.cfg.confirmSensitive && st.confirm !== true) return { block: `!c caricamento di ${[].concat(st.file).join(', ')} su ${it.id} "${it.name}": chiedi conferma all'utente, poi ripeti con "confirm": true` };
        const files = [].concat(st.file || []).map((f) => String(f).replace(/^~(?=$|[\\/])/, os.homedir()));
        if (!files.length) throw new Error('indica "file": percorso o elenco di percorsi');
        for (const f of files) if (!fs.existsSync(f) || !fs.statSync(f).isFile()) throw new Error('file non trovato: ' + f);
        let how = '';
        if (it.role === 'file') await el.setInputFiles(files, { timeout: 5000 });
        else {
          // area "trascina qui": prima l'input file dentro l'area, poi il file chooser del clic, poi un input vicino
          const near = await el.evaluateHandle((e) => e.querySelector('input[type=file]'));
          const inp = near.asElement();
          if (inp) {
            await inp.setInputFiles(files, { timeout: 5000 });
            how = " (input file dell'area)";
          } else {
            await near.dispose();
            try {
              const [fc] = await Promise.all([page.waitForEvent('filechooser', { timeout: 6000 }), el.click({ timeout: 5000 })]);
              await fc.setFiles(files);
              how = ' (finestra di scelta file)';
            } catch (e) {
              const h = await el.evaluateHandle((e) => {
                for (let a = e.parentElement, k = 0; a && k < 3 && a !== document.body; a = a.parentElement, k++) {
                  const c = a.querySelectorAll('input[type=file]');
                  if (c.length) return c.length === 1 ? c[0] : null;
                }
                const all = document.querySelectorAll('input[type=file]');
                return all.length === 1 ? all[0] : null;
              });
              const only = h.asElement();
              if (!only) throw new Error(`${it.id} non apre la scelta dei file e non ha un campo file vicino: indica il campo (browse_view scope:"areas")`);
              await only.setInputFiles(files, { timeout: 5000 });
              how = ' (campo file vicino)';
            }
          }
        }
        await after(1500);
        return { note: `caricati ${files.length} file${how}` };
      }
      case 'find': {
        const t = await this.read({ mode: 'find', query: String(st.find), links:st.links, offset:st.offset, max:st.max || (st.links ? 6 : 10) });
        this.stats.observations--;
        return { note: (this.cfg?.readEnglish ? `text with "${st.find}":\n` : `testo con "${st.find}":\n`) + t };
      }
      case 'read': {
        const ref = typeof st.target === 'string' ? st.target : undefined;
        if (st.read === 'describe') {
          if (!ref) return { note: await this.formFields() };
          const t = await this.read({ mode: 'describe', ref, offset: st.offset, max: st.max });
          this.stats.observations--;
          return { note: `${ref}:\n${t}` };
        }
        if (st.read === 'progress' || st.read === 'style') {
          const note = await this.read({mode:st.read,selector:st.selector,timeout:st.timeout});
          this.stats.observations--;
          return {note};
        }
        const mode = ['table', 'cards', 'fields'].includes(st.read) ? st.read : 'text';
        const groups = [];
        const t = await this.read({ mode, ref, summary:st.summary, section: st.section, column: st.column, offset: st.offset, selector: typeof st.selector === 'string' ? st.selector : undefined, max: st.max, links: st.links, query: st.query, sort: st.sort, filter: st.filter, maxPrice: st.maxPrice }, groups);
        this.stats.observations--;
        return { groups, note: mode === 'cards' ? t : `${this.cfg.readEnglish ? mode : { table: 'tabella', text: 'testo', fields: 'campi' }[mode]}:\n${t}` };
      }
      case 'dialog': {
        if (st.dialog === 'accept') {
          if (this.cfg.confirmSensitive && st.confirm !== true) return { block: "accettare la prossima finestra di conferma richiede \"confirm\": true (chiedi all'utente)" };
          this.dialogAccept = true;
          this.dialogText = typeof st.text === 'string' ? st.text : undefined;
          return { note: `la prossima finestra di conferma verra' accettata${this.dialogText !== undefined ? ` (prompt: "${this.dialogText.slice(0, 60)}")` : ''}` };
        }
        this.dialogAccept = false;
        this.dialogText = undefined;
        return;
      }
    }
  }

  /** Testo di un PDF: query = file locale o URL; senza query il PDF aperto nella scheda o l'ultimo scaricato. */
  async readPdf({ query, offset = 0, max }) {
    let src = null;
    const fromBuf = async (buf, label) => {
      const tmp = path.join(os.tmpdir(), `colibri-${process.pid}-${Date.now()}.pdf`);
      fs.writeFileSync(tmp, buf);
      try {
        return { label, ...pdfText(tmp) };
      } finally {
        fs.rmSync(tmp, { force: true });
      }
    };
    // 0.5.34: redirects are followed one hop at a time; every hop is checked against the allowed domains before it is
    // requested, at most 10 hops, no address twice; 403 and 429 are reported as the site's answer, without a second request
    const fetchPdf = async (u) => {
      if (/^https?:/i.test(u) && !this.allowedUrl(u)) throw this.outsideError(u, u, 'navigation');
      const seen = new Set([u]);
      let cur = u;
      for (;;) {
        const res = await this.ctx.request.get(cur, { timeout: 30000, maxRedirects: 0 });
        const st = res.status(), loc = res.headers().location;
        if (st >= 300 && st < 400 && loc) {
          let next;
          // 0.5.34 (S10): the hop is shown without query and fragment
          try { next = new URL(loc, cur).href; } catch { throw new Error(`PDF non scaricabile: redirect non valido da ${bareUrl(cur)}`); }
          if (!/^https?:/i.test(next)) throw new Error(`PDF non scaricabile: redirect non valido da ${bareUrl(cur)}`);
          if (!this.allowedUrl(next)) throw this.outsideError(cur, next);
          if (seen.has(next)) throw this.redirectError('loop', u, next, seen.size);
          if (seen.size > 10) throw this.redirectError('many', u, u, seen.size);
          seen.add(next);
          cur = next;
          continue;
        }
        if (st === 403 || st === 429) throw this.refusedError(st, cur, res.headers()['retry-after']);
        if (!res.ok()) throw new Error(`PDF non scaricabile: HTTP ${st}`);
        return fromBuf(await res.body(), cur);
      }
    };
    const q = (query || '').trim().replace(/^~(?=$|[\\/])/, os.homedir());
    if (q && /^https?:/i.test(q)) {
      await this.ensure();
      src = await fetchPdf(this.checkUrl(q));
    } else if (q) {
      // solo PDF nella cartella dei download: il testo delle pagine non deve poter far leggere file dell'utente
      const full = path.resolve(path.isAbsolute(q) ? q : path.join(this.cfg.downloadsDir, q));
      const rel = path.relative(path.resolve(this.cfg.downloadsDir), full);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`solo PDF nella cartella download (${this.cfg.downloadsDir})`);
      if (!fs.existsSync(full)) throw new Error('file non trovato: ' + full);
      src = { label: full, ...pdfText(full) };
    } else {
      const page = this.page && !this.page.isClosed() ? this.page : null;
      const isPdf = page && (await page.evaluate(() => document.contentType === 'application/pdf').catch(() => false));
      if (isPdf) src = await fetchPdf(page.url());
      else if (this.lastPdf) src = { label: this.lastPdf.file, ...this.lastPdf };
      else throw new Error('nessun PDF: indica "query" con il percorso o l\'URL');
    }
    if (!src.text) return `${src.label}: ${src.pages} pag., nessun testo estraibile (PDF scansionato o con caratteri incorporati senza mappa)`;
    const lim = max || 4000;
    const part = src.text.slice(offset, offset + lim);
    const more = src.text.length - offset - part.length;
    return `${src.label} (${src.pages} pag.)\n${part}` + (more > 0 ? `\n… altri ${more} caratteri (offset:${offset + part.length})` : '');
  }

  // ---------- tool: read ----------
  async read(o = {}, groups) {
    this.stats.reads++;
    if (this.cfg.lab && (o.js !== undefined || o.mode === 'outline')) return readWithCode(this, o);
    if (this.cfg.lab && o.follow !== undefined) throw new Error('follow needs js: the code to run on each linked page, e.g. {"url":"…","follow":"a.product","js":"return {name:text(\'h1\'),price:text(\'.price\')}"}');
    // several pages without js: the ordinary read of each one, three at a time, one section per address
    if (this.cfg.lab && Array.isArray(o.urls) && o.urls.length && o.urls.length <= 30 && o.fields === undefined && o.next === undefined && o.pages === undefined && (o.selector === undefined || (o.mode && o.mode !== 'text')) &&
        ['text', 'find', 'table', 'cards', 'fields'].includes(o.mode || 'text') && o.urls.every((u) => typeof u === 'string' && u.trim())) {
      const { urls, ...rest } = o, out = [], each = Math.max(400, Math.floor((o.max || 9000) / urls.length));
      for (let i = 0; i < urls.length; i += 3)
        out.push(...await Promise.all(urls.slice(i, i + 3).map((url) => this.read({ ...rest, url, max: each }, groups).catch((e) => 'Error: ' + String(e?.message || e).split('\n')[0]))));
      return out.map((t, i) => '## ' + urls[i] + '\n' + t).join('\n\n');
    }
    // urls + selector keeps the 0.5.25 text group read; without selector, fields or js there is nothing to return
    if (this.cfg.lab && o.fields === undefined && ((o.urls !== undefined && o.selector === undefined) || o.next !== undefined || o.pages !== undefined))
      throw new Error('urls, next and pages need js (JavaScript that returns JSON), e.g. {"urls":[...],"js":"return $$(\'.item\').map(e=>text(e))"}');
    if ((o.fields!==undefined && (typeof o.fields==='object' || o.mode!=='fields')) || o.next!==undefined || o.pages!==undefined) {
      if (!this.cfg.records) throw new Error('Structured reading disabled');
      return readRecords(this,o);
    }
    // 0.5.30: without the experimental batch reader, urls is the JSON rows path: say how to use it
    if (o.urls!==undefined && !this.cfg.readBatch && this.cfg.records)
      throw new Error('urls reads 1–30 static pages as JSON rows: add fields, e.g. {"urls":[...],"fields":{"id":"h2","value":"dd"}} (one row per page without selector)');
    if (o.urls!==undefined) return readLinkedPages(this,o);
    if (o.mode==='find' && typeof o.query==='string' && /[\r\n]/.test(o.query))
      o={...o,query:o.query.split(/[\r\n]+/).map(x=>x.trim()).filter(Boolean).join('|')};
    // describe senza ref ma con un selettore: e' una lettura del testo di quegli elementi
    if (o.mode === 'describe' && !o.ref && o.selector) o = { ...o, mode: 'text' };
    // 0.5.31: describe with the url of another page shows its structure (laboratory) or reads its text
    // 0.5.34 (Codex, 21/12): with fresh:true the tab's own url is treated the same way (the document is loaded again from its
    // address); without fresh, describe with the tab's url describes the tab, like progress and style
    if (o.mode === 'describe' && !o.ref && o.url && (!this.matchesTab(o.url) || o.fresh)) {
      if (this.cfg.lab) return readWithCode(this, { url: o.url, mode: 'outline', fresh: o.fresh });
      o = { ...o, mode: 'text' };
    }
    const { mode = 'text', ref, selector, query, offset = 0, max, links, sort, filter, maxPrice, url } = o;
    if (mode==='table' && selector?.trim()==='@*' && !o.summary && !ref && !filterAlts(filter).length) {
      const inventory = await this.read({...o, selector:'@0', filter:undefined, summary:false, column:undefined}, groups);
      return 'Table index. For exact cell values use selector:"@*" with filter:"key1|key2".\n'+inventory;
    }
    if (o.summary && (mode!=='table' || offset || filter || o.column!=null || selector?.trim()==='@*' || selector?.trim()==='@0'))
      throw new Error('summary requires a single unfiltered table without offset');
    if (o.section != null && (!['text','table'].includes(mode) || selector || ref || typeof o.section !== 'string' || !o.section.trim()))
      throw new Error('section requires text or table mode and a heading, #id or @N, without selector/ref');
    if (o.column != null && (mode !== 'table' || !filter || !Number.isSafeInteger(o.column) || o.column < 1 || selector === '@0'))
      throw new Error('column requires table mode, filter and a 1-based column number');
    if (mode === 'progress' || mode === 'style') {
      if (url && !this.matchesTab(url)) throw new Error('Use browse_open first. This mode reads the active tab.');
      if (ref || !this.page || this.page.isClosed() || this.page.url()==='about:blank')
        throw new Error('Requires an open tab and optional CSS selector, no ref');
      if (mode === 'style' && !selector?.trim()) throw new Error('style requires a CSS selector');
      const current = this.page;
      const expected = current.url();
      this.stats.observations++;
      const timeout = Math.min(15000,Math.max(0,o.timeout ?? 15000));
      const result = mode==='progress'
        ? await evalIn(current.mainFrame(),P.progressInPage,{selector,timeout},timeout+3000)
        : await evalIn(current.mainFrame(),P.styleInPage,selector,3000);
      if (current!==this.page || current.isClosed() || current.url()!==expected) throw new Error('Page changed during read');
      return mode==='progress' && o.timeout>timeout ? '[timeout capped at 15000 ms] '+result : result;
    }
    // describe of the tab's own url (without fresh, see above) describes the tab: its controls and refs belong to the tab
    if (url && mode === 'describe' && this.matchesTab(url)) {
      const current=this.page;
      const expected=current.url();
      const text=await this.read({...o,url:undefined},groups);
      if (this.page!==current || current.isClosed() || current.url()!==expected) throw new Error('Page changed during read');
      return text;
    }
    if (url && mode !== 'pdf') {
      const current = this.page;
      const acted = this.actedOn(url);
      const served = acted && await this.tabServes(url, o.fresh);
      if (served && !ref && ['text','table','cards','fields','find'].includes(mode) && (mode !== 'fields' || query)) {
        const expected = current.url();
        // A reusable document: the live tab, with the filters the caller applied, without crossing a navigation.
        const text = await this.read({...o, url:undefined, links:links ?? (mode === 'cards')}, groups);
        if (this.page !== current || current.isClosed() || current.url() !== expected ||
            this.interacted.get(current) !== expected) throw new Error('Page changed during read. Check browse_view.');
        return '[current tab]\n' + text;
      }
      const text = await this.readUrl(o);
      // 0.5.34 (Codex, 21/12): after an action in the tab, a fresh read or a page that may not be reused comes from the address
      if (acted && !served) return this.bypassNote(o.fresh) + '\n' + text;
      return text;
    }
    if (mode !== 'pdf' && this.cfg.mode === 'launch' &&
        (!this.ctx || (this.page && !this.page.isClosed() && this.page.url() === 'about:blank')))
      throw new Error(this.cfg.readEnglish ? 'No page open. Repeat url or use browse_open.' : 'nessuna pagina aperta: ripeti con url oppure usa browse_open. Una lettura con url non cambia la scheda attiva');
    const page = await this.ensure();
    this.stats.observations++;
    let frame = page.mainFrame();
    let allowSuggestions = false;
    if (ref) {
      const snap = await this.collect();
      const it = snap.items.find((i) => i.id === ref);
      allowSuggestions = !!it && !it.s;
      if (it) frame = it.frame;
      else {
        const m = /^(f\d+)/.exec(ref);
        if (m) {
          const f = page.frames().find((x) => this.frameIds.get(x) === m[1]);
          if (f) frame = f;
        }
      }
    }
    if (mode === 'pdf') return this.readPdf({ query, offset, max });
    if (mode !== 'describe') {
      // risultati caricati dopo un clic (SPA): si attende la fine delle richieste (e degli spinner solo se la rete
      // e' occupata: uno spinner decorativo sempre visibile non deve rallentare ogni lettura), non i testi
      const net = this.net.get(page);
      const now = Date.now();
      const busy = net && [...net.values()].some((t) => now - t < 8000);
      if (busy) await this.settle(page, 8000, 0);
      await this.settle(page, 600, 120);
    }
    if (mode === 'cards') {
      const cover = !!groups && !!(offset || max || filter || maxPrice != null);
      const options = { en:this.cfg.readEnglish,offset, max, sort, filter, maxPrice };
      // Solo dati grezzi della scheda corrente, mai risultati già ordinati o filtrati.
      const track = !ref && !groups && page.frames().length === 1 && this.cfg.mode === 'launch';
      const entry = this.cardCache.get(page);
      if (o.fresh) this.cardCache.delete(page);
      if (track && !o.fresh && entry && entry.selector === selector && entry.links === !!links &&
          entry.data.state.url === page.url() && Date.now() - entry.at < 2000 && !this.net.get(page)?.size) {
        const valid = await evalIn(frame, x =>
          window.__cbRevision === x.revision && performance.timeOrigin === x.time &&
          location.href === x.url && innerWidth === x.width && innerHeight === x.height &&
          scrollX === x.x && scrollY === x.y && document.readyState === 'complete' &&
          !document.getAnimations().some(a => a.playState === 'running'), entry.data.state, 500).catch(() => false);
        if (valid) return cardsOut(entry.data, options);
      }
      if (!ref) await this.collect();
      const once = async () => {
        await evalIn(frame, P.priceHelperInPage, undefined, 3000).catch(() => {});
        return evalIn(frame, P.readCardsInPage, { records:this.cfg.records, en:this.cfg.readEnglish, ref, selector, links: !!links, cover, track }, 15000);
      };
      let r = await once();
      if (r.err && !selector) {
        // elenchi caricati dopo (pagine di categoria che si ricaricano o completano la griglia): si riprova una volta
        await this.settle(page, 5000, 300);
        if (!ref) await this.collect();
        r = await once();
        if (r.err) {
          const ch = await this.challenge(page);
          if (ch && ch.block) throw new Error(`${r.err} (la pagina mostra ${ch.hard ? 'un blocco del sito' : 'una verifica ' + ch.kind}: browse_view)`);
        }
      }
      if (r.err) throw new Error(r.err);
      if (cover) for (const item of r.items) if (item.group) groups.push(item.group);
      if (track && r.state) this.cardCache.set(page, { data: r, selector, links: !!links, at: Date.now() });
      return cardsOut(r, options);
    }
    if (mode === 'fields') {
      if (!query) return this.formFields();
      await evalIn(frame, P.priceHelperInPage, undefined, 3000).catch(() => {});
      const d = await evalIn(frame, P.specPairsInPage, undefined, 10000);
      const u = page.url();
      // Live fields can reflect a selected variant or a private form.
      return this.fieldsOut(d, query, u);
    }
    if (mode === 'find') {
      if (!query) throw new Error('serve "query"');
      const hits = [];
      const limit = links ? Math.min(6,max || 6) : max || 20;
      let matched = 0;
      for (const f of page.frames()) {
        try {
          const r = await evalIn(f, P.findTextInPage, {
            query, links, max:limit + 1 - hits.length, skip:Math.max(0, offset - matched)
          }, 4000);
          matched += r.matched;
          hits.push(...r.hits);
        } catch {}
        if (hits.length > limit) break;
      }
      if (matched) return findPage(hits, limit, offset);
      // frase intera assente: righe con le singole parole (cornice principale)
      const body = await evalIn(page.mainFrame(), P.bodyTextInPage, undefined, 4000).catch(()=>'');
      return wordLines(body.split('\n'), query, limit, this.cfg.readEnglish, offset);
    }
    if (mode === 'describe') {
      // senza ref: i campi del modulo con i valori (come read fields senza query); con un selettore: il testo trovato
      if (!ref && !selector) return this.formFields();
      const r = await frame.evaluate(P.describeInPage, { id: ref, offset, max, allowSuggestions });
      if (r.err) throw new Error(r.err);
      const o = [`${r.tag}${r.type ? '[' + r.type + ']' : ''}`];
      if (r.text) o.push('testo: ' + r.text);
      if (r.suggestions) {
        const { rows, total } = r.suggestions;
        const end = offset + rows.length;
        o.push('value=' + JSON.stringify(r.value));
        o.push('suggestions (' + (rows.length ? (offset + 1) + '-' + end + '/' : '') + total + '): ' + JSON.stringify(rows));
        if (end < total) o.push('More suggestions · offset:' + end);
      } else if (r.value !== undefined) o.push('valore: ' + r.value);
      if (r.selected) o.push('selezionato: ' + r.selected.join(', '));
      if (r.options) {
        const count = r.optionCount > r.options.length ? `${r.options.length} di ${r.optionCount}` : r.options.length;
        o.push(`opzioni (${count}): ${optionList(r.options)}`);
      }
      if (r.href) o.push('href: ' + r.href);
      if (r.box) o.push(`box (0-1): left ${r.box.l} top ${r.box.t} right ${r.box.r} bottom ${r.box.b}${r.box.in ? '' : ' (fuori dalla vista)'}`);
      return o.join('\n');
    }
    const window = windowFor({...o, en:this.cfg.readEnglish});
    const r = await frame.evaluate(mode === 'table' ? P.readTableInPage : P.readTextInPage, {...window.args, records:this.cfg.records});
    if (r.err) throw new Error(r.err);
    if (mode === 'table' || r.lines) return window.format(r);
    const cut = r.cut > 200 && !offset && this.cfg.readEnglish ? '[main text only, selector:"body" for all]\n' : r.cut > 200 && !offset ? `[solo contenuto principale: esclusi ${r.cut} caratteri di menu e link; selector:"body" per tutto]\n` : '';
    // pagina intera: anche il testo degli iframe grandi (pannello del risultato, modulo incorporato), che prima restava fuori
    let inner = '';
    if (!o.section && !r.matchedTitle && !ref && (!selector || /^\s*(body|html|:root)\s*$/i.test(selector)) && !offset && frame === page.mainFrame()) {
      for (const x of await this.bigFrames(page)) {
        const t = await evalIn(x.f, P.readTextInPage, { offset: 0, maxChars: 1500 }, 3000).catch(() => null);
        const tx = t && !t.err ? String(t.text || '').trim() : '';
        if (tx.length >= 20 && !r.text.includes(tx.slice(0, 80))) inner += `\n[iframe ${x.name}]\n${tx}`;
      }
    }
    return cut + window.format(r) + inner;
  }

  // 0.5.34: every stored view carries the stamp of the page it came from; a view without a valid stamp is never served
  cacheSet(url, kind, value, stamp) { if (stamp) this.cache.put(url,kind,value,stamp); }
  cacheHas(url, kind) { return !!this.cache.lookup(url,kind); }
  async cacheGet(url, kind, ttl) {
    const x = this.cache.entry(url, kind, ttl);
    if (!x) return null;
    if (await this.policy.valid(x.stamp, url)) return x.v;
    this.cache.delete(url);
    return null;
  }

  /** Lo stesso modello letto su siti diversi con valori diversi: avviso, l'utente decide quale fonte vale. */
  fact(title, url, key, v) {
    const toks = modelTokens(title);
    const fk = fold(key).trim();
    if (!toks.length || PRICE_KEY.test(fk)) return '';
    const fv = fold(v).replace(/\s+/g, '');
    const host = hostOf(url);
    let w = '';
    for (const f of this.facts) {
      if (w || f.host === host || f.key !== fk || f.v === fv || !f.toks.some((t) => toks.includes(t))) continue;
      w = `⚠ ${key}: "${v}" qui, "${f.raw}" su ${f.host} (stesso modello): verifica la fonte`;
    }
    this.facts = this.facts.filter((f) => !(f.url === url && f.key === fk));
    this.facts.push({ url, host, key: fk, v: fv, raw: v, toks });
    if (this.facts.length > 300) this.facts.shift();
    return w;
  }

  fieldsOut(d, query, url) {
    const keys = String(query).split(/[,;|]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
    const out = [];
    const warn = [];
    let missing = 0;
    for (const key of keys) {
      const v = fieldOf(d, key);
      if (v===null) missing++;
      out.push(`${key}: ${v === null ? (this.cfg.readEnglish?'not found':'non trovato') : v}`);
      if (v !== null) {
        const w = this.fact(d.title, url, key, v);
        if (w) warn.push(w);
      }
    }
    const showTitle = d.title && !out.some(line=>line.endsWith(': '+d.title));
    if (showTitle) out.unshift(d.title);
    if (missing && missing===keys.length) warn.push(this.cfg.readEnglish
      ? 'No matching fields. Try find.'
      : '(nessuna chiave trovata tra '+d.pairs.length+' coppie: prova mode "find" con una parola)');
    return [...out,...warn].join('\n');
  }

  // La scheda resta condivisibile solo durante la navigazione. Ogni lettore
  // estrae i propri dati e l'ultimo chiude la scheda, anche in caso di errore.
  // getOnly: no document request other than GET leaves the page (the laboratory's check of hidden text). held: the tabs of a check,
  // which closes the ones still loading when it ends (a tab that gets its turn after that does not load)
  // watch: an ordinary read whose page may be kept open once copied (holdPage)
  async loadReadPage(u, fresh, { getOnly = false, watch = false, held = null } = {}) {
    this.stats.loads++;
    let page = await this.bgPage(fresh ? undefined : new URL(u).origin);
    try {
      if (held?.done) throw new Error('the check has ended');
      held?.pages.add(page);
      let resp;
      if (this.cfg.lightRead && this.cfg.mode==='launch' && !fresh && !this.lightPages.has(page)) {
        await configureLightRead(page);
        this.lightPages.add(page);
      }
      // A pagehide handler can write state on the way out. Clear only the
      // private tab's per-document state before page code on a reused tab.
      // 0.5.34: domain hook on every document of the read; the HTTP cache is skipped for fresh and for reads with an identity
      const guard = await this.guardPage(page, { bypass: await this.policy.bypassFor(u, fresh), getOnly, ...(watch && { install: true }) });
      if (getOnly && !guard?.active) throw new Error('the page could not be opened for reading only');
      const reset = this.recycled.has(page) && await page.addInitScript(() => {
        if (window === top) {
          window.name = '';
          try { sessionStorage.clear(); } catch {}
        }
      });
      // getOnly: a form the page submits by itself (POST) is not sent, in this tab or in a new one (target=_blank would leave the
      // hook's sight); the page's own submit handlers still run
      // (on every document of the tab, which is closed when the check ends)
      if (getOnly || (watch && guard?.active)) {
        await page.addInitScript(readerPage, getOnly);
        this.readers.add(page);
        // a window it opens anyway goes with it
        if (getOnly) page.on('popup', (w) => { w.close().catch(() => {}); });
      }
      const tNav = Date.now();
      try { ({ page, resp } = await this.nav(page, u)); }
      finally { if (reset) await reset.dispose(); }
      const calm = this.settle(page, 6000, 200, 200, 0, resp?.status() === 200);
      let gaveUp = false;
      if (!getOnly) await calm;
      else {
        // a page kept from sending what it needs would never finish: it gets a moment more, for what does not depend on that
        let over = false;
        const stuck = (async () => {
          while (!over && !page.isClosed()) {
            const held = await page.evaluate(() => !!window.__cbNeeds).catch(() => false);
            await new Promise((ok) => setTimeout(ok, held ? 1200 : 150));
            if (held) { gaveUp = true; return; }
          }
        })();
        calm.catch(() => {});
        try { await Promise.race([calm, stuck]); } finally { over = true; }
      }
      // 0.5.34: a script or a meta refresh sent the page to an excluded host (or the navigation failed): never read the error page
      if (/^chrome-error:/.test(page.url())) {
        const b = this.blockedSince(page, tNav);
        if (b) throw this.outsideError(u, b, 'navigation');
        throw new Error(this.cfg.readEnglish ? `Navigation failed at ${hostOf(u)}: the page moved to an address the browser could not load` : `Navigazione non riuscita su ${hostOf(u)}: la pagina si è spostata su un indirizzo che il browser non ha caricato`);
      }
      // 0.5.34 (R1): second line of defence, never reached while the hook works: a page that ended up outside the allowed
      // domains is not read (the message does not claim that no request was sent)
      if (this.cfg.allowed.length && /^https?:/i.test(page.url()) && !this.allowedUrl(page.url())) {
        const e = new Error(this.cfg.readEnglish ? `${hostOf(u)} moved to ${hostOf(page.url())}, outside the allowed domains (${this.cfg.allowed.join(', ')}): not read`
          : `${hostOf(u)} si è spostata su ${hostOf(page.url())}, fuori dai domini consentiti (${this.cfg.allowed.join(', ')}): non letta`);
        e.outside = true;
        throw e;
      }
      const ch = await this.challenge(page);
      let st = resp ? resp.status() : 0;
      // 0.5.34: on a 403/429 page the HTTP status decides the message (below), not the text of the page
      if (ch && ch.block && !(ch.hard && (st === 403 || st === 429))) {
        const en = this.cfg.readEnglish;
        throw Object.assign(new Error(ch.hard ? (en ? `the site ${hostOf(u)} blocked the browser: use another source` : `il sito ${hostOf(u)} ha bloccato il browser: usa un'altra fonte`)
          : (en ? `${hostOf(u)} asks for a verification (${ch.kind}): open it with browse_open to solve it` : `${hostOf(u)} chiede una verifica (${ch.kind}): aprila con browse_open per risolverla`)), { challenge: true });
      }
      // 0.5.34: a rate limit is the site's answer: said at once, with its Retry-After, and never asked again; a 403 page that
      // says access is denied is not a check page that reloads itself: said at once too
      if (st === 429) throw this.refusedError(429, u, resp.headers()['retry-after']);
      if (st === 403 && ch?.hard) throw this.refusedError(403, u, resp.headers()['retry-after']);
      // pagina di controllo che si ricarica da sola (HTTP 428/403 che scrive un cookie e ricarica): conta il documento finale
      if (st >= 400 && st !== 404 && st !== 410) {
        const t0 = Date.now();
        while (Date.now() - t0 < 6000) {
          await new Promise((r) => setTimeout(r, 500));
          const now = await page.evaluate(() => { const n = performance.getEntriesByType('navigation')[0]; return (n && n.responseStatus) || 0; }).catch(() => 0);
          if (now && now < 400) {
            st = now;
            await this.settle(page, 6000, 200, 200);
            break;
          }
        }
      }
      if (st === 403) throw this.refusedError(403, u, resp?.headers()['retry-after']);
      if (st >= 400 && this.cfg.readEnglish) throw new Error('HTTP '+st+' at '+hostOf(u)+'. Check the URL against links on the source page.');
      if (st >= 400) throw new Error(`HTTP ${st}: pagina inesistente o non accessibile (${u})`);
      // 0.5.32 (d2): a page that still shows "Loading…" after settling (content drawn by a timer) is read when it is gone
      if (!gaveUp) await waitLoaded(page, 8000);
      return page;
    } catch (error) {
      await this.bgClose(page);
      throw error;
    }
  }

  canReadOpened(opened) {
    const {page,url}=opened;
    const net=this.net.get(page);
    return this.opened===opened && page===this.page && !page.isClosed() && page.url()===url &&
      Date.now()-opened.at<30000 && !net?.size && !net?.refused && !this.privatePages.has(page) &&
      !this.delayed.get(page)?.startsWith('Content pending');
  }

  // Acquire data from the observed document, then use the regular URL
  // formatter. Never substitute an interactive tab view for a URL result.
  async readOpened(u, kind, sel, window, linkQuery) {
    const opened = this.opened;
    if (opened?.url !== u || kind === 'spec') return null;
    const { page, url, mut, revision, originTime, searched } = opened;
    const valid = () => this.canReadOpened(opened);
    // 0.5.34: the tab keeps running after it was opened: a later answer of the page that may not be stored (xhr no-store,
    // a cookie) also takes the tab out of reuse
    if (!valid() || !(await this.policy.valid(opened.stamp, u)) || !(await this.policy.verdict(opened.page)).ok) return null;
    const frame = page.mainFrame();
    const stamp = { url, mut, revision, originTime };
    let data;
    if (kind === 'cards') {
      await evalIn(frame, P.priceHelperInPage, undefined, 3000);
      data = await evalIn(frame, P.readCardsInPage, { records:this.cfg.records, opened: stamp, en: this.cfg.readEnglish, links: true, selector: sel }, 3000);
      if (data?.items) data.items = data.items.map(it => ({ ...it, row: noRefs(it.row) }));
    } else {
      const fn = linkQuery ? P.openLinksInPage : kind === 'table' ? P.readTableInPage : P.readTextInPage;
      const args = { records:this.cfg.records, ...window?.args, ...linkQuery, opened: stamp, bodyOnly: kind === 'body' && !linkQuery };
      data = await evalIn(frame, fn, args, 3000);
      if (linkQuery && data?.text) data.text = noRefs(data.text);
    }
    if (!data || data.changed || data.err || !valid()) return null;
    this.stats.tabReads++;
    // Keep the existing header and cache policy for ordinary text/table
    // windows. New paths have a URL header and never persist live state.
    if (searched || this.delayed.has(page) || (!window && !linkQuery)) return { ...data, transient: true };
    const out = { ...data, fromOpen: true };
    Object.defineProperty(out, 'stamp', { value: opened.stamp, enumerable: false, configurable: true });
    return out;
  }

  async loadReadData(u, kind, sel, window, fresh, jobs, linkQuery) {
    try {
      return await this.loadReadDataOnce(u, kind, sel, window, fresh, jobs, linkQuery);
    } catch (e) {
      // 0.5.34: a reader that joined someone else's load of a page that may not be reused loads its own copy
      if (e !== OWN_READ) throw e;
      return this.loadReadDataOnce(u, kind, sel, window, fresh, new Map(), linkQuery, true);
    }
  }

  async loadReadDataOnce(u, kind, sel, window, fresh, jobs, linkQuery, own = false) {
    if (!fresh && !own && this.opened?.url === u) {
      const data = await this.readOpened(u, kind, sel, window, linkQuery).catch(() => null);
      if (data) return data;
    }
    // La mappa dei lavori identifica anche la generazione della cache.
    // Una lettura fresh, una nuova apertura e URL diversi non si uniscono.
    const share = !own && jobs && this.cfg.mode === 'launch' && (window || kind === 'body' || kind === 'cards' || kind === 'spec');
    let load = share && this.readLoads.get(jobs);
    const mine = !load;
    if (!load) {
      load = { ready: this.loadReadPage(u, fresh, { watch: this.atTab(u) }), readers: 0 };
      if (share) this.readLoads.set(jobs, load);
    }
    load.readers++;
    let c, page;
    try {
      try {
        page = await load.ready;
      } finally {
        if (share && this.readLoads.get(jobs) === load) this.readLoads.delete(jobs);
      }
      const f = page.mainFrame();
      // 0.6.0: the open tab is at this address: the page gets the time to give what the tab gives
      const gap = await this.asTab(page, u, fresh, async (p) => {
        const g = p.mainFrame();
        if (kind === 'spec' || kind === 'cards') await evalIn(g, P.priceHelperInPage, undefined, 3000).catch(() => {});
        if (kind === 'spec') return evalIn(g, P.specPairsInPage, undefined, 8000);
        if (kind === 'cards') return (await evalIn(g, P.readCardsInPage, { records:this.cfg.records, en:this.cfg.readEnglish, links: true, selector: sel }, 8000)).items;
        if (linkQuery) return (await evalIn(g, P.findTextInPage, {query:linkQuery.query, links:true, max:linkQuery.limit, skip:linkQuery.skip}, 8000)).hits;
        if (kind === 'body') return evalIn(g, P.bodyTextInPage, undefined, 8000);
        const r = await evalIn(g, kind === 'table' ? P.readTableInPage : P.readTextInPage, {...window.args, records:this.cfg.records}, 8000);
        return kind === 'table' ? r.rows ?? r.text : r.text;
      });
      // 0.5.34: one decision for the page (main document, frames, xhr/fetch, cookies, authorization, expiry); every view
      // kept from it carries its stamp
      const verdict = await this.policy.verdict(page);
      if (!mine && !verdict.ok) throw OWN_READ;
      const reusable = verdict.ok;
      const stamp = verdict.stamp;
      const snapshot = reusable && !fresh && !sel && this.cfg.mode === 'launch' &&
        !this.delayed.has(page) && !this.net.get(page)?.size;
      const rememberText = (r, fallback = false) => {
        const body = r.findBody;
        delete r.findBody;
        if (!snapshot || !r.complete || this.pendingReads.get(u) !== jobs) return;
        const put = (key, value) => {
          if (!jobs.has(key) && !this.cacheHas(u, key)) this.cacheSet(u, key, value, stamp);
        };
        if (typeof body === 'string') put('body', {text: body});
        if (r.fullOutline) {
          const text = r.outline.join('\n');
          put(windowFor({section:'@0'}, true).baseKey, {text, total:text.length, start:0, complete:true});
        }
        if (fallback) put(windowFor({}, true).baseKey, r);
      };
      const fallbackText = async (spec) => {
        if (!snapshot) return;
        const plain = windowFor({}, true);
        if (jobs.has(plain.baseKey) || this.cacheHas(u, plain.baseKey)) return;
        const data = await evalIn(f, P.readTextInPage, {...plain.args, records:this.cfg.records, snapshot:true, verifySpec:!!spec}, 3000).catch(() => null);
        if (data?.complete && !this.privatePages.has(page) && !this.net.get(page)?.size &&
            (!spec || (page.url()===u && data.specRevision===spec.revision && data.specTime===spec.timeOrigin)))
          rememberText(data, true);
      };
      if (kind === 'spec' || kind === 'cards') await evalIn(f, P.priceHelperInPage, undefined, 3000).catch(() => {});
      if (kind === 'spec') {
        c = await evalIn(f, P.specPairsInPage, undefined, 10000);
        if (snapshot && c.companion && c.revision!=null && page.url()===u) await fallbackText(c);
      }
      else if (kind === 'cards') {
        c = await evalIn(f, P.readCardsInPage, { records:this.cfg.records, en:this.cfg.readEnglish, links: true, selector: sel }, 15000);
        if (c.err) {
          await this.settle(page, 5000, 300);
          await evalIn(f, P.priceHelperInPage, undefined, 3000).catch(() => {});
          c = await evalIn(f, P.readCardsInPage, { records:this.cfg.records, en:this.cfg.readEnglish, links: true, selector: sel }, 15000);
        }
        if (c.err) {
          await fallbackText();
          throw new Error(c.err);
        }
        c.items = c.items.map((it) => ({ ...it, row: noRefs(it.row) }));
      } else if (linkQuery) {
        const result=await evalIn(f,P.findTextInPage,{query:linkQuery.query,links:true,max:linkQuery.limit,skip:linkQuery.skip},10000);
        c={text:result.hits.map(noRefs).join('\n')};
      } else if (kind === 'body') {
        const plain = windowFor({}, true);
        if (snapshot && !jobs.has(plain.baseKey) && !this.cacheHas(u, plain.baseKey)) {
          const result = await evalIn(f, P.readTextInPage, {...plain.args, records:this.cfg.records, fromFind:true}, 10000);
          c = { text: result.findBody };
          rememberText(result, true);
        } else {
          c = { text: await evalIn(f, P.bodyTextInPage, undefined, 10000) };
        }
      } else {
        const plain = kind === 'text' && !window.args.section && snapshot;
        const companions = reusable && kind === 'table' && (!sel || sel === '@0' || sel === '@*') && !fresh &&
          this.cfg.mode === 'launch' && !this.delayed.has(page) && !this.net.get(page)?.size;
        c = await evalIn(f, kind === 'table' ? P.readTableInPage : P.readTextInPage,
          {...window.args, records:this.cfg.records, snapshot:plain, companions}, 10000);
        if (c.companions) {
          if (this.pendingReads.get(u) === jobs) for (const table of c.companions) {
            const key = windowFor({mode:'table', selector:'@'+table.selected}, true).baseKey;
            if (!jobs.has(key) && !this.cacheHas(u, key)) this.cacheSet(u, key, table, stamp);
          }
          delete c.companions;
        }
        if (plain) rememberText(c);
        if (c.err && kind === 'table') await fallbackText();
        if (c.err) throw new Error(c.err + (sel ? ` (${sel})` : ''));
      }
      // 0.5.34 (N10): an answer that arrived while the text was extracted (an xhr / fetch no-store, a cookie) is checked again:
      // then nothing read now is kept
      const late = reusable && !(await this.policy.verdict(page)).ok;
      if (late) this.cache.delete(u);
      if (!reusable || late) c.private = true;
      else Object.defineProperty(c, 'stamp', { value: stamp, enumerable: false, configurable: true });
      if (page.url() !== u) c.source=safeSource(page.url());
      if (this.delayed.has(page)) {
        c.notice = this.delayed.get(page);
        c.pending = c.notice.startsWith('Content pending');
        if (c.pending) c.notice = 'Content pending. Use browse_open, then read without url.';
      }
      // less than the open tab gives: said, and not kept for the next reads (after an action the read has its own note)
      if (gap) {
        c.private = true;
        if (!c.notice && !this.actedOn(u)) c.notice = this.gapNote();
      }
    } finally {
      if (--load.readers === 0 && page) await this.releaseRead(page, c && !c.private && !fresh ? u : null);
    }
    return c;
  }

  async readUrl(options, own = false) {
    const { url, mode = 'text', query, offset = 0, max, sort, filter, maxPrice, fresh, selector } = options;
    // 0.5.34: order of arrival, taken before any wait (the cache check now waits for the browser's cookies)
    const seq = this.readSeq = (this.readSeq || 0) + 1;
    const u = this.checkUrl(String(url), { strip: true });
    if (!['text', 'find', 'fields', 'cards', 'table'].includes(mode)) throw new Error('con "url": mode text, find, fields, cards o table');
    if (mode === 'fields' && !query) throw new Error('serve "query": chiavi separate da virgola');
    if (mode === 'find' && !query) throw new Error('serve "query"');
    const sel = selector?.trim() || undefined;
    const window = mode === 'table' || mode === 'text' ? windowFor({ mode, en:this.cfg.readEnglish, selector: sel, section: options.section, summary:options.summary, query, column: options.column, offset, max, filter }, true) : null;
    const kind = { fields: 'spec', find: 'body' }[mode] || mode;
    // Cache a small block of link matches. The extra match proves continuation.
    const linkLimit = Math.min(max || 6, 6);
    const linkStart = Math.floor(offset/64)*64;
    const linkQuery = mode==='find' && options.links
      ? {query, skip:linkStart, limit:71} : null;
    const key = linkQuery ? JSON.stringify(['links',linkQuery]) : window?.key || (kind === 'cards' ? JSON.stringify([kind, sel]) : kind);
    if (fresh) {
      // 0.5.34: every copy of the address, in every reuse point (lab copies, clicked states, the open tab) goes
      this.policy.fresh(u);
      this.cache.delete(u);
      this.pendingReads.delete(u);
      if (this.opened?.url === u) this.opened = null;
    }
    const base = window?.baseKey || key;
    let c = own ? null : await this.cacheGet(u, base);
    if (!own && base !== key && (!c || (window && !window.covers(c)))) c = await this.cacheGet(u, key);
    if (window && !window.covers(c)) c = null;
    const cached = !!c;
    if (cached) this.stats.cacheHits++;
    if (!c) {
      // I filtri condividono il caricamento, mai il risultato formattato. Una
      // finestra parziale vale solo se copre filtro, offset e dimensione chiesti.
      // 0.5.34: a fresh read always starts its own generation; a read that arrived before a fresh one does not join it, so
      // it never takes the place of the fresh load (and the fresh one never shares an older load)
      const cur = own ? null : this.pendingReads.get(u);
      const jobs = own || fresh || !cur || cur.freshSeq > seq ? new Map() : cur;
      if (fresh) jobs.freshSeq = seq;
      if (!own && (fresh || !cur)) this.pendingReads.set(u, jobs);
      const pending = jobs.get(base);
      if (pending) {
        const data = await pending.promise;
        // 0.5.34: someone else's answer that may not be reused is not shared either
        if (data.private) return this.readUrl(options, true);
        if (window && ((data.multi && pending.key !== key) || (!data.complete && (pending.key !== key || !window.covers(data))))) {
          // Il primo lettore ha già chiuso il caricamento. Ricontrolla la cache
          // e condividi l'eventuale nuova finestra con gli altri lettori.
          return this.readUrl(options);
        }
        c = data;
      } else {
        const promise = this.loadReadData(u, kind, sel, window, fresh, jobs, linkQuery);
        jobs.set(base, { key, promise });
        try {
          c = await promise;
          const stamp = c.stamp;
          if (!c.private && stamp && !c.pending && !c.transient && this.pendingReads.get(u) === jobs) {
            // Conserva l'ordine del DOM anche se il filtro ha cambiato la priorità.
            // Un indice o la selezione esplicita della stessa tabella non richiedono altre GET.
            if (kind === 'table' && c.inventory) {
              const { inventory, ...data } = c;
              c = data;
              const byIndex = n => windowFor({mode, selector:'@'+n}, true).baseKey;
              this.cacheSet(u, byIndex(0), {start:0, total:inventory.length, rows:inventory, indexOnly:true, complete:true}, stamp);
              if (c.complete) this.cacheSet(u, byIndex(c.selected), {...c, info:'', multi:false}, stamp);
            }
            this.cacheSet(u, window && c.complete && !c.multi ? base : key, c, stamp);
          }
        } finally {
          jobs.delete(base);
          if (!jobs.size && this.pendingReads.get(u) === jobs) this.pendingReads.delete(u);
        }
      }
    }
    this.stats.observations++;
    const samePage = c.fromOpen && !cached && this.opened?.url === u;
    const final = c.source;
    const head = (final ? 'Final: '+final+'\n' : '') + (c.notice && !cached ? c.notice+'\n' : '') + (samePage ? '' : `${u.replace(/^https?:\/\/(www\.)?/, '')}${cached ? (this.cfg.readEnglish?' (cached)':' (dalla cache)') : ''}\n`);
    if (linkQuery) return head+(c.text ? findPage(c.text.split('\n').slice(offset-linkStart),linkLimit,offset) : offset ? 'End of matches' : 'No matching links or lines');
    if (kind === 'spec') return head + this.fieldsOut(c, query, u);
    if (kind === 'cards') {
      // La cache conserva sempre gli URL per le eventuali letture successive.
      const data = options.links !== false ? c : {
        ...c, next:!!c.next, common: c.common?.filter(x => !x.startsWith('url:')),
        items: c.items.map(it => it.linkLength ? {...it, row:it.row.slice(0,-it.linkLength)} : it),
      };
      return head + cardsOut(data, { en:this.cfg.readEnglish, offset, max, sort, filter, maxPrice });
    }
    if (window) return head + window.format(c);
    // "a|b": basta una delle alternative; un'etichetta corta ("• Total") porta con se' il valore della riga dopo
    const qs = fold(query).split('|').map((x) => x.trim()).filter(Boolean);
    const n = max || 20;
    const lines = c.text.split('\n').map((l) => l.trim());
    const hits = [];
    let lastPre = '';
    let matched = 0;
    for (let i = 0; i < lines.length && hits.length <= n; i++) {
      const l = lines[i];
      if (!l || !qs.some((q) => fold(l).includes(q))) continue;
      let next = '';
      let nj = -1;
      // in una tabella la riga dopo si unisce solo se non e' un'altra riga (valore andato a capo nella cella)
      if (l.length <= 40) for (let j = i + 1; j < lines.length && j <= i + 3 && !next; j++) {
        if (l.includes('\t') && (lines[j].includes('\t') || (lines[j] && !(lines[j].length <= 30 && /\d/.test(lines[j]))))) break;
        next = lines[j];
        nj = j;
      }
      const rc = recordContext(lines, i, l, next);
      next = numberBelow(lines, l, next, nj);
      let line = rc || (next && next.length <= 160 ? l + ' | ' + next : l);
      // voce puntata di un gruppo ("• Total" sotto "Population (2026)"): si antepone l'intestazione del gruppo
      if (/^[•·\-–]\s/.test(l)) for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
        const h = lines[j];
        if (h && !/^[•·\-–]\s/.test(h) && !/^[\d.,\s%()]+$/.test(h)) {
          if (h.length <= 60 && !qs.some((q) => fold(h).includes(q))) line = h + ' › ' + line;
          break;
        }
      }
      const pre = tableCtx(lines, i, fold(l));
      line = line.replace(/[ \t]+/g, ' ');
      if (pre && pre !== lastPre) line = pre + ' › ' + line;
      if (pre) lastPre = pre;
      if (line.length > 260) {
        const part = excerpt(line, 258, qs, fold);
        line = (line.startsWith(part) ? '' : '…') + part + (line.endsWith(part) ? '' : '…');
      }
      if (matched++ >= offset) hits.push(line);
    }
    return head + (matched ? findPage(hits,n,offset) : wordLines(lines, query, n, this.cfg.readEnglish, offset));
  }

  // ---------- tool: screenshot ----------
  async screenshot({ ref, labels, region } = {}) {
    if (!this.cfg.allowScreenshot) throw new Error('screenshot disattivati nelle impostazioni');
    const page = await this.ensure();
    let clip;
    if (this.cfg.mode === 'launch' && page.url() === 'about:blank' &&
        await page.evaluate(() => !document.body?.children.length && !document.body?.innerText.trim()))
      throw new Error('Empty tab. Use browse_open first. Reading a URL does not open it here.');
    if (labels) {
      await this.collect();
      await page.mainFrame().evaluate(P.labelsInPage).catch(() => 0);
    }
    if (region && region.length === 4) {
      const v = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, x: scrollX, y: scrollY }));
      const [x0, y0, x1, y1] = region.map((n) => Math.min(1, Math.max(0, Number(n) || 0)));
      if (x1 <= x0 || y1 <= y0) throw new Error('region: servono [sinistra, alto, destra, basso] con valori 0-1 crescenti');
      clip = { x: v.x + x0 * v.w, y: v.y + y0 * v.h, width: (x1 - x0) * v.w, height: (y1 - y0) * v.h };
    } else if (ref) {
      const snap = await this.collect();
      const it = snap.items.find((i) => i.id === ref);
      if (!it) throw new Error(`${ref} non trovato`);
      const el = await this.handle(it);
      await el.scrollIntoViewIfNeeded().catch(() => {});
      const b = await el.boundingBox();
      if (!b) throw new Error('elemento senza area visibile');
      clip = { x: Math.max(0, b.x - 8), y: Math.max(0, b.y - 8), width: b.width + 16, height: b.height + 16 };
    } else {
      const v = await page.evaluate(() => ({ w: innerWidth, h: innerHeight, x: scrollX, y: scrollY }));
      clip = { x: v.x, y: v.y, width: v.w, height: v.h };
    }
    const scale = Math.min(1, 1024 / clip.width, 768 / clip.height);
    const cdp = await page.context().newCDPSession(page);
    try {
      const res = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg', quality: 55, captureBeyondViewport: !!ref,
        clip: { ...clip, scale },
      });
      const w = Math.round(clip.width * scale);
      const h = Math.round(clip.height * scale);
      const tok = Math.ceil((w * h) / 750);
      this.stats.shots++;
      this.stats.shotTokens += tok;
      this.stats.observations++;
      return { data: res.data, w, h, tok };
    } finally {
      await cdp.detach().catch(() => {});
      if (labels) await page.mainFrame().evaluate(P.clearLabelsInPage).catch(() => {});
    }
  }

  // ---------- tool: task ----------
  async task(a = {}) {
    this.opened = null;
    this.cardCache.delete(this.page);
    this.plan = null;
    return this.guardWhile(() => runTask(this, a));
  }

  // ---------- consumo ----------
  record(text, ms) {
    this.stats.calls++;
    this.stats.chars += text.length;
    this.stats.toolMs += ms;
  }

  statsText() {
    const s = this.stats;
    const own = Math.ceil(s.chars / 3.6) + s.shotTokens;
    const shotTok = Math.min(1600, Math.ceil((s.vw * s.vh) / 750));
    const classicCalls = s.actions + s.observations;
    const classicTok = classicCalls * shotTok;
    const pct = classicTok ? Math.round((1 - own / classicTok) * 100) : 0;
    const counters='Reads: '+s.reads+' · URL cache hits: '+s.cacheHits+' · background loads: '+s.loads+' · URL reads from tab: '+s.tabReads;
    if (this.cfg.readEnglish) return [
      counters,
      s.calls+' calls · '+s.actions+' actions · '+s.observations+' observations · '+s.shots+' screenshots',
      'Estimated tool output: ~'+own+' tokens (3.6 chars/token plus estimated image tokens)',
      'Tool time: '+(s.toolMs/1000).toFixed(1)+' s'
    ].join('\n');
    return [
      counters,
      `sessione: ${s.calls} chiamate, ${s.actions} azioni, ${s.observations} osservazioni, ${s.shots} screenshot`,
      `token prodotti dai tool: ~${own.toLocaleString('it-IT')} (stima ~3,6 caratteri/token${s.shotTokens ? ', screenshot inclusi' : ''})`,
      `stesso lavoro con 1 screenshot per azione/osservazione: ~${classicCalls} chiamate, ~${classicTok.toLocaleString('it-IT')} token (${shotTok} token/screenshot a ${s.vw}x${s.vh})`,
      classicTok ? `risparmio stimato sulle osservazioni: ~${pct}% e ${Math.max(0, classicCalls - s.calls)} chiamate in meno (ogni chiamata in meno evita di rileggere tutto il contesto)` : '',
      `tempo nel browser: ${(s.toolMs / 1000).toFixed(1)} s totali`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  async close() {
    try {
      if (this.cfg.mode !== 'launch') {
        // Chrome dell'utente: mai chiuderlo. Si chiudono solo le schede aperte da Colibri (lasciandone sempre
        // almeno una, altrimenti Chrome si chiuderebbe con l'ultima finestra) e ci si scollega.
        if (this.ctx) {
          const open = this.ctx.pages().filter((p) => !p.isClosed());
          let left = open.length;
          for (const p of open) {
            if (!this.owned.has(p)) continue;
            if (left > 1) {
              await p.close().catch(() => {});
              left--;
            } else await p.goto('about:blank').catch(() => {});
          }
        }
        // con connectOverCDP close() chiude solo la connessione, non il processo di Chrome
        if (this.browser) await this.browser.close();
      } else if (this.ctx) await this.ctx.close();
    } catch {}
    this.reset();
  }
}

/** Nel documento: blocca (true) o sblocca (false) l'invio dei moduli; allo sblocco restituisce quanti invii ha fermato. */
// riga di tabella trovata con find: l'intestazione della tabella e fino a due righe corte sopra (data, unita', "valori in euro"),
// cosi' "USD 1.0801" arriva con "4 December 2026" senza un'altra lettura (stessa regola di findTextInPage nella pagina)
function tableCtx(lines, i, hitLow) {
  const clean = (x) => (x || '').replace(/\s+/g, ' ').trim();
  if (!lines[i].includes('\t')) return '';
  let head = '';
  let j = i - 1;
  for (; j >= 0 && j >= i - 400; j--) {
    if (lines[j].includes('\t')) head = lines[j];
    else if (clean(lines[j]) && !/^[\d.,\s%()+\-–]+$/.test(clean(lines[j]))) break;
  }
  const ctx = [];
  for (; j >= 0 && ctx.length < 2 && j >= i - 420; j--) {
    const c = clean(lines[j]);
    if (!c) continue;
    if (lines[j].includes('\t') || c.length > 80) break;
    ctx.unshift(c.length > 60 ? c.slice(0, 59) + '…' : c);
  }
  if (head.split('\t').some((x) => /^\s*[-+]?[\d.,]+\s*%?\s*$/.test(x))) head = '';
  const h = clean(head.replace(/\t+/g, ' | '));
  const hl = h && !fold(h).includes(hitLow.slice(0, 20)) ? (h.length > 60 ? h.slice(0, 59) + '…' : h) : '';
  return [ctx.join(' · '), hl].filter(Boolean).join(' › ');
}

// opzione di un menu disegnato da scegliere tra i testi visibili: stesse regole di optionMatch (testo uguale, numero, mese, contiene)
const MONTH_NAMES = [
  'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
  'january february march april may june july august september october november december',
  'janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre',
  'januar februar marz april mai juni juli august september oktober november dezember',
  'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
].map((l) => l.split(' '));
function monthOf(x) {
  x = fold(x).replace(/\.$/, '');
  if (x.length < 3 || !/^[a-z]+$/.test(x)) return 0;
  const hit = new Set();
  for (const l of MONTH_NAMES) l.forEach((name, i) => { if (name === x || name.startsWith(x)) hit.add(i + 1); });
  return hit.size === 1 ? [...hit][0] : 0;
}
export function matchOptionText(texts, x) {
  const f = fold(x);
  const num = (v) => (/^\s*\d{1,4}\s*$/.test(v || '') ? parseInt(v, 10) : NaN);
  let i = texts.findIndex((t) => fold(t) === f);
  if (i < 0 && !isNaN(num(x))) i = texts.findIndex((t) => num(t) === num(x));
  if (i < 0 && monthOf(x)) {
    const nums = texts.filter((t) => !isNaN(num(t)));
    if (nums.length >= 12 && nums.every((t) => num(t) <= 12)) i = texts.findIndex((t) => num(t) === monthOf(x));
  }
  if (i < 0 && !isNaN(num(x)) && num(x) >= 1 && num(x) <= 12 && texts.filter((t) => monthOf(t)).length >= 12) i = texts.findIndex((t) => monthOf(t) === num(x));
  if (i < 0 && f) i = texts.findIndex((t) => fold(t).includes(f));
  if (i < 0 && f) {
    const ws = optWords(f);
    const all = ws.length ? texts.map((t, k) => (ws.every((w) => optWords(fold(t)).includes(w)) ? k : -1)).filter((k) => k >= 0) : [];
    if (all.length === 1) i = all[0];
  }
  return i;
}
const optWords = (x) => (x || '').split(/[^a-z0-9]+/).filter(Boolean);
function nearOptions(texts, x) {
  const ws = optWords(fold(x));
  return texts
    .map((t) => ({ t, n: ws.filter((w) => optWords(fold(t)).includes(w)).length }))
    .filter((z) => z.n > 0)
    .sort((a, b) => b.n - a.n)
    .slice(0, 5)
    .map((z) => z.t);
}

// eseguita nella pagina (deve bastare a se stessa): per ogni testo cercato il valore dell'opzione, o null
function optionMatch(s, want) {
  const fold = (x) => (x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
  const MONTHS = [
    'gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre',
    'january february march april may june july august september october november december',
    'janvier fevrier mars avril mai juin juillet aout septembre octobre novembre decembre',
    'januar februar marz april mai juni juli august september oktober november dezember',
    'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre',
  ].map((l) => l.split(' '));
  const month = (x) => {
    x = fold(x).replace(/\.$/, '');
    if (x.length < 3 || !/^[a-z]+$/.test(x)) return 0;
    const hit = new Set();
    for (const l of MONTHS) l.forEach((name, i) => { if (name === x || name.startsWith(x)) hit.add(i + 1); });
    return hit.size === 1 ? [...hit][0] : 0;
  };
  const num = (x) => (/^\s*\d{1,4}\s*$/.test(x || '') ? parseInt(x, 10) : NaN);
  const words = (x) => (x || '').split(/[^a-z0-9]+/).filter(Boolean);
  const opts = [...s.options].map((o) => ({ v: o.value, t: fold(o.label || o.text), label: (o.label || o.text).replace(/\s+/g, ' ').trim(), n: num(o.label || o.text), nv: num(o.value), m: month(o.label || o.text) }));
  const nums = opts.filter((o) => !isNaN(o.n));
  const monthMenu = nums.length >= 12 && nums.every((o) => o.n >= 0 && o.n <= 12);
  const namedMonths = opts.filter((o) => o.m).length >= 12;
  let loose = false;
  const vals = want.map((x) => {
    const f = fold(x);
    let o = opts.find((p) => p.t === f || p.v === x);
    if (!o && !isNaN(num(x))) o = opts.find((p) => p.n === num(x)) || opts.find((p) => p.nv === num(x) && isNaN(p.n));
    if (!o && monthMenu && month(x)) o = opts.find((p) => p.n === month(x));
    if (!o && namedMonths && num(x) >= 1 && num(x) <= 12) o = opts.find((p) => p.m === num(x));
    if (!o && f) {
      o = opts.find((p) => p.t.includes(f));
      if (o) loose = true;
    }
    // parole: un'opzione sola con tutte le parole cercate ("mile [mi]" -> "mile [mi, mi(Int)]" se e' l'unica)
    if (!o && f) {
      const ws = words(f);
      const all = ws.length ? opts.filter((p) => ws.every((w) => words(p.t).includes(w))) : [];
      if (all.length === 1) {
        o = all[0];
        loose = true;
      }
    }
    // nome uguale tolta la sigla tra parentesi quadre: "mile [mi]" -> "mile [mi, mi(Int)]", non "mile (statute) [mi, mi (US)]"
    if (!o && f && /\[/.test(f)) {
      const base = (t) => t.replace(/\s*\[[^\]]*\]\s*/g, ' ').trim();
      const same = opts.filter((p) => base(p.t) === base(f));
      if (same.length === 1) {
        o = same[0];
        loose = true;
      }
    }
    return o ? o.v : null;
  });
  // per l'errore: le opzioni con piu' parole in comune con quella cercata (al massimo 5)
  const near = {};
  want.forEach((x, k) => {
    if (vals[k] !== null) return;
    const ws = words(fold(x));
    near[x] = opts
      .map((p) => ({ p, n: ws.filter((w) => words(p.t).includes(w)).length }))
      .filter((z) => z.n > 0)
      .sort((a, b) => b.n - a.n)
      .slice(0, 5)
      .map((z) => z.p.label);
  });
  return { vals, loose, near };
}

// 0.5.30: record lists ("RK0 / East VS0 / RK1"): when the line after a match has the same shape as the line before it,
// it is the header of the next record and the line before is the context (same rule in findTextInPage)
function recordContext(lines, i, l, next) {
  if (!next || l.includes('\t')) return null;
  let prev = '';
  for (let j = i - 1; j >= 0 && j >= i - 3 && !prev; j--) prev = (lines[j] || '').replace(/\s+/g, ' ').trim();
  const shape = (x) => x.length + x[0] + x.replace(/[\p{L}\p{N}]/gu, '');
  const runs = (x) => x[0] + x.slice(1).replace(/\p{N}+/gu, '0').replace(/\p{L}+/gu, 'a');
  return prev && prev !== next && prev.length <= 40 && (shape(prev) === shape(next) || runs(prev) === runs(next)) ? prev + ' | ' + l : null;
}

// etichetta senza numeri seguita da una riga senza numeri ("Downloads" | "Full stats →"): si aggiunge la prima riga
// con un numero poco sotto ("Total 10.1B"), come fa findTextInPage nella pagina aperta
function numberBelow(lines, l, next, nj) {
  if (!next || nj < 0 || l.includes('\t') || /\d/.test(l) || /\d/.test(next)) return next;
  for (let j = nj + 1; j < lines.length && j <= nj + 2; j++) {
    const z = (lines[j] || '').replace(/\s+/g, ' ').trim();
    if (!z) continue;
    return /\d/.test(z) && z.length <= 60 ? next + ' | ' + z : next;
  }
  return next;
}

// Advance by matches, never by document lines or the length of the excerpt.
function findPage(hits, limit, offset) {
  if (!hits.length) return 'End of matches';
  return hits.slice(0,limit).join('\n') + (hits.length>limit ? '\nMore matches · offset:'+(offset+limit) : '');
}

// find con piu' parole senza la frase intera: righe con le singole parole, prima quelle con piu' parole (come findTextInPage)
function wordLines(lines, query, max, en, offset=0) {
  const miss=(en ? 'No line contains ' : 'nessuna riga contiene ')+JSON.stringify(query);
  const STOP = /^(di|da|del|della|dei|il|la|le|lo|gli|un|una|ed?|od?|of|the|an?|and|or|in|on|for|to|with|per|con|su|at|by)$/;
  const words = [...new Set(String(query).split('|').flatMap((q) => fold(q).split(/\s+/)).filter((w) => w.length >= 2 && !STOP.test(w)))];
  if (words.length < 2) return miss;
  const scored = [];
  lines.forEach((l, i) => {
    l = (l || '').replace(/\s+/g, ' ').trim();
    if (!l || l.length > 300) return;
    const low = fold(l);
    const n = words.filter((w) => low.includes(w)).length;
    if (n) scored.push({ n, i, l });
  });
  if (!scored.length) return miss;
  // Prefer dense runs of matches over isolated mentions. Preserve document
  // order among equally strong hits, including adjacent rows missed by spelling.
  const indexes = new Set(scored.map(x=>x.i));
  for (const x of scored) x.near=Number(indexes.has(x.i-1))+Number(indexes.has(x.i+1));
  scored.sort((x,y)=>y.n-x.n || y.near-x.near || x.i-y.i);
  const out = [];
  if (offset>=scored.length) return 'End of matches';
  const selected=scored.slice(offset,offset+Math.min(max || 20,20));
  for (const x of selected) {
    // etichetta corta: il valore sta nella riga dopo (come nella ricerca della frase)
    let next = '';
    let nj = -1;
    if (x.l.length <= 40) for (let j = x.i + 1; j < lines.length && j <= x.i + 3 && !next; j++) {
      next = (lines[j] || '').replace(/\s+/g, ' ').trim();
      nj = j;
    }
    const rc = recordContext(lines, x.i, x.l, next);
    next = numberBelow(lines, x.l, next, nj);
    const line = rc || (next && next.length <= 160 ? x.l + ' | ' + next : x.l);
    out.push(line.length > 200 ? line.slice(0, 199) + '…' : line);
  }
  const omitted=scored.length-offset-out.length;
  const title=en ? 'word matches' : 'righe con le singole parole';
  return miss+' · '+title+' '+out.length+'/'+scored.length+
    (omitted?' ('+omitted+' omitted) · offset:'+(offset+out.length):'')+'\n'+out.join('\n');
}

function submitGuard(control) {
  const w = window;
  if (control) {
    if (w.__cbGuard || !control.isConnected) return false;
    const g = { hits: 0, orig: HTMLFormElement.prototype.submit, rs: HTMLFormElement.prototype.requestSubmit };
    // Native submit events stay inside a shadow tree. Keep the actual root
    // for cleanup even when a widget re-renders or detaches the control.
    const root = control.getRootNode();
    g.targets = root === document ? [w] : [w, root];
    const stop = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      g.hits++;
    };
    g.submit = stop;
    g.click = (e) => {
      const t = e.target && e.target.closest ? e.target.closest('button,input') : null;
      if (t && t.form && /^(submit|image)$/.test(t.type)) stop(e);
    };
    HTMLFormElement.prototype.submit = function () {
      g.hits++;
    };
    HTMLFormElement.prototype.requestSubmit = function () {
      g.hits++;
    };
    for (const target of g.targets) {
      target.addEventListener('submit', g.submit, true);
      target.addEventListener('click', g.click, true);
    }
    w.__cbGuard = g;
    return true;
  }
  const g = w.__cbGuard;
  if (!g) return 0;
  for (const target of g.targets) {
    target.removeEventListener('submit', g.submit, true);
    target.removeEventListener('click', g.click, true);
  }
  HTMLFormElement.prototype.submit = g.orig;
  HTMLFormElement.prototype.requestSubmit = g.rs;
  delete w.__cbGuard;
  return g.hits;
}

// Serialized by Playwright. A search-like placeholder is not evidence that
// pressing Enter on this field can safely submit the whole form.
function searchField(a) {
  if (!a?.isConnected || !a.matches('input:not([type]),input[type=text],input[type=search]')) return false;
  const f = a.form;
  const explicit = a.type === 'search' || a.getAttribute('role') === 'searchbox' ||
    /^(q|query|search|keyword|keywords|s|k|libera)$/i.test(a.name) || f?.getAttribute('role') === 'search';
  if (!f) return explicit || (!a.list && /search|cerca|ricerca|recherch|buscar|such/i.test(a.placeholder));
  // form.elements includes controls associated by form= outside the tree,
  // except image submitters. An ambiguous form keeps the guard.
  const searchLabel = /^(search|find|go|cerca|ricerca|chercher|rechercher|suchen|buscar|pesquisar|検索)(?: now)?$/i;
  let named = false;
  for (const field of f.elements) {
    if (field === a || field.matches('fieldset,output,button[type=button],button[type=reset],input[type=button],input[type=reset]')) continue;
    if (field.type === 'submit') {
      const label = (field.getAttribute('aria-label') || field.innerText || field.value || field.title || '').trim();
      if (!searchLabel.test(label)) return false;
      named = true;
    } else if (field.type !== 'hidden' && !field.matches('select')) return false;
  }
  for (const image of a.getRootNode().querySelectorAll('input[type=image]')) if (image.form === f) return false;
  return explicit || named;
}

function needsSubmitGuard(a) {
  return !!a.form && a.tagName !== 'TEXTAREA';
}

async function focusedControl(page) {
  let frame = page.mainFrame();
  while (frame) {
    const handle = await frame.evaluateHandle(() => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      return a;
    });
    try {
      const element = handle.asElement();
      if (!element) throw new Error('No focused element');
      if (!(await element.evaluate(a => a.matches('iframe,frame')))) return element;
      frame = await element.contentFrame();
    } catch (e) {
      await handle.dispose().catch(() => {});
      throw e;
    }
    await handle.dispose();
  }
  throw new Error('No focused frame');
}
