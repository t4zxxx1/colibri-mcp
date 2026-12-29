// 0.5.31 DOM laboratory (browse_read js / mode "outline").
// JavaScript written by the model runs on a copy of the page, never on the live tab (the copy is read-only for it). The
// separate options click and scroll (0.5.32) do act on the live tab, with the site's own handlers: see readWithCode.
//  - 0.5.34: copies are reused only under session.policy (cache-policy.js); the static copy follows redirects inside the
//    allowed domains; HTTP 403/429 are reported without a second request.
//  - the copy is loaded into a background tab with page scripts disabled and every request refused (CDP Fetch),
//    plus a CSP meta tag, so the code cannot reach the network, submit, click on the real page or navigate it;
//  - the live tab is only serialized (rendered DOM, hidden elements marked, form state kept, scripts removed);
//  - pages given by URL are read as static HTML (one GET of the document, no subresources), cached up to 10 minutes;
//    if the static copy has page scripts and the code finds nothing, the page is rendered once in the background;
//  - the result is JSON, clipped to LAB_MAX_CHARS; an empty result or an error comes with the page outline;
//  - text(css) reads what the page shows. When a selector matches only hidden text, the static copy cannot tell whether
//    scripts or stylesheets show it later: that page is rendered once and the code runs again there (verifyHidden). Text that
//    is hidden there too is read as "" and said in a note outside the JSON, without its content. Scripts with data are read as they are,
//    and so are the options of a menu in a part of the page that is displayed (the widget drawn over a menu often hides it).
import { loadStaticDocument, staticRefused } from './linked-pages.js';
const within = (p, ms, msg) => {
  let t;
  return Promise.race([p, new Promise((_, rej) => { t = setTimeout(() => rej(new Error(msg)), ms); })]).finally(() => clearTimeout(t));
};

export const LAB_MAX_CHARS = 24000;
export const LAB_MAX_PAGES = 30;
const CODE_CLICK = /\.click\s*\(\s*\)|dispatchEvent\s*\(/;
const CODE_SCROLL = /\b(?:scrollTo|scrollBy|scrollIntoView)\s*\(|\bscrollTop\s*[-+]?=/;
const CODE_WAIT = /\bsetTimeout\s*\(|\bsleep\s*\(/;
const WAIT_NOTE = '[waits in js are skipped: the copy does not change while the code runs; scroll:true or click:"Label" wait for the page between runs]';
const SCROLL_NOTE = '[scrolling in js loads nothing: the copy is static, page scripts do not run. Use scroll:true (with url): js reruns after each scroll]';
const CLICK_NOTE = '[clicks in js change nothing: the copy is read-only, page scripts do not run. Use click:"Label" (every element with that label, once each) or browse_do]';
export const LAB_MAX_CODE = 8000;
const LAB_MAX_SCROLLS = 80;
const LAB_TIME = 80000;
const LATE_MS = 3000; // 0.5.34: how long a rendered page may take, from its copy, to show a text that is still hidden when it has settled
const LATE_ALL = 15000; // all the waits of a call together
const CHECK_ONE = 15000; // a page of a batch being checked, while others wait for their turn
const PICK_MIN = 40;
const WAIT_END = 40000; // and none after this time from its start
const VERIFY_END = 50000; // 0.5.34: the check of hidden text ends 50 s after the start of the call (many MCP clients give up after 60 s)
const CACHE_MS = 600000;
const CACHE_BYTES = 48e6;
const ALLOWED = new Set(['js', 'mode', 'url', 'urls', 'next', 'pages', 'fresh', 'max', 'follow', 'click', 'scroll']);
const UNSAFE = /delete|remove|log.?out|sign.?out|checkout|payment|subscribe|confirm|token|password/i;
// 0.5.33: click in browse_read is for paging, tabs and "more" only. The element's own name (not only the label asked, which
// can be a CSS selector) is checked, on text without accents, against actions with effects in six languages (the words of
// browse_do's confirmation rule, plus social, account and cart actions). Tabs are checked only against the strong ones.
const STRONG_ACTION = /(invi[ao]\b|invio|inoltr|trasmett|conferm|\bpaga|pagament|acquist|ordina\b|elimin|cancell|rimuov|pubblic|\bfirm[ao]\b|\bsalva|approv|autorizz|submit|\bsend\b|confirm|\bpay\b|purchase|\bbuy\b|checkout|order now|place order|delete|remove|publish|\bsign\b|\bsave\b|\btrash\b|envoyer|soumettre|confirmer|valider|supprimer|payer|acheter|commander|enregistrer|publier|signer|enviar|confirmar|eliminar|borrar|pagar|comprar|guardar|publicar|firmar|excluir|apagar|assinar|absenden|\bsenden|bestatigen|loschen|entfernen|bezahlen|kaufen|bestellen|speichern|veroffentlichen|unterschreiben|einreichen|log.?out|sign.?out|log.?off|\besci\b|disconnett|abmelden|deconnexion|se deconnecter|cerrar sesion|\bsair\b|add to (cart|bag|basket)|aggiungi al carrello|in den warenkorb|ajouter au panier|anadir al carrito|adicionar ao carrinho|unsubscribe|disiscriv|annulla iscrizione)/;
const SOFT_ACTION = /(\blike\b|\bunlike\b|mi piace|j.?aime|me gusta|gefallt mir|\bfollow\b|unfollow|\bsegui\b|smetti di seguire|\bvote\b|upvote|downvote|\bvota\b|\bshare\b|condividi|partager|compartir|\bteilen\b|subscribe|iscriviti|abonnieren|s.?abonner|suscribir|add to favou?rites|aggiungi ai preferiti|bookmark this|\barchivia\b|segnala|report abuse|report this|blocca|block user|mark as|segna come|\baccept|accett|\bagree\b|acconsent|akzeptier|j.?accepte|\bacepto\b|\breply\b|rispondi|\bcomment\b|commenta|\bupload\b|carica file|\bdownload\b|\bscarica\b|\binvite\b|\binvita\b|\bjoin\b|iscrivi|\brsvp\b)/;
const foldName = (t) => (t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const actionWord = (name, tab) => { const n = foldName(name); return STRONG_ACTION.test(n) || (!tab && SOFT_ACTION.test(n)); };

// Runs in the page being copied. Returns the serialized copy and a few facts about it.
function snapshotInPage(arg) {
  const root = document.documentElement;
  if (!root) return { html: '<!doctype html><html><body></body></html>', scripts: 0, url: location.href };
  const copy = root.cloneNode(true);
  const src = root.querySelectorAll('body, body *');
  const dst = copy.querySelectorAll('body, body *');
  // hidden elements: 'd' = not displayed (display:none, hidden, closed details), 'v' = only visibility:hidden (it keeps its
  // place: a cover, a menu, an entrance animation). Marked data-cb-hidden ("" or "v") at the top of each hidden region.
  const hidden = new Map();
  const shownAs = new Set(); // display values of elements shown although they carry the hidden attribute
  const checks = (e, visibilityProperty) => {
    if (!e.checkVisibility) return e.getClientRects().length > 0;
    return e.checkVisibility({ visibilityProperty }) || (getComputedStyle(e).display === 'contents' && (!visibilityProperty || getComputedStyle(e).visibility === 'visible'));
  };
  const skip = 'option,optgroup,select *,datalist *,template *,svg *,math *,br,wbr';
  // 0.5.34 (Codex, 21/12): visibility counts in the static copy as in the rendered one (making every element visible also
  // showed the menus that the site's stylesheets hide: a static copy has no stylesheets). A static page whose text is mostly
  // hidden by visibility (".preloader.active ~ * {visibility:hidden}", lifted by a script) is reported as covered and read
  // rendered by staticSnapshot, short pages too (P2, 21/12: under 200 characters a covered product page was read static with
  // its text hidden and text() returned the decoy).
  const chars = (el) => {
    let n = 0;
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let t = w.nextNode(); t; t = w.nextNode()) if (!t.parentElement?.closest('script,style,template,noscript')) n += t.data.replace(/\s+/g, '').length;
    return n;
  };
  let coveredChars = 0;
  if (arg.mark && src.length === dst.length) {
    for (let i = 0; i < src.length; i++) {
      const e = src[i], above = e.parentElement && hidden.get(e.parentElement);
      if (above === 'd') { hidden.set(e, 'd'); continue; }
      if (e.matches(skip)) { if (above) hidden.set(e, above); continue; }
      if (checks(e, true)) {
        // shown inside a region hidden by visibility, or with a hidden attribute that the page's CSS overrides
        if (above) dst[i].setAttribute('data-cb-shown', '');
        else if (e.hasAttribute('hidden')) { const d = getComputedStyle(e).display; shownAs.add(d); dst[i].setAttribute('data-cb-shown', d); }
        continue;
      }
      const kind = checks(e, false) ? 'v' : 'd';
      hidden.set(e, kind);
      if (above === kind) continue;
      dst[i].setAttribute('data-cb-hidden', kind === 'v' ? 'v' : '');
      if (kind === 'v' && arg.static) coveredChars += chars(e);
    }
  }
  // form state lives in properties, not attributes
  const fs = root.querySelectorAll('input,textarea,select'), fd = copy.querySelectorAll('input,textarea,select');
  if (fs.length === fd.length) {
    for (let i = 0; i < fs.length; i++) {
      const e = fs[i], c = fd[i];
      if (e.localName === 'textarea') c.textContent = e.value;
      else if (e.localName === 'select') {
        const so = e.options, co = c.options;
        for (let j = 0; j < so.length && j < co.length; j++) so[j].selected ? co[j].setAttribute('selected', '') : co[j].removeAttribute('selected');
      } else if (/^(checkbox|radio)$/i.test(e.type)) e.checked ? c.setAttribute('checked', '') : c.removeAttribute('checked');
      else if (!/^(password|file|hidden)$/i.test(e.type)) c.setAttribute('value', e.value);
      if (/^password$/i.test(e.type)) c.removeAttribute('value');
    }
  }
  // 0.5.32: open shadow roots and same-origin frames are part of what the user sees: copy them in place
  // (shadow content in div[data-cb-shadow] inside its host, frame body in div[data-cb-frame] instead of the frame)
  let frames = 0, shadows = 0;
  const seen = (e) => { let v = e.checkVisibility ? e.checkVisibility({ visibilityProperty: !arg.static }) : e.getClientRects().length > 0; if (!v && (e.ownerDocument.defaultView || window).getComputedStyle(e).display === 'contents') v = true; return v; };
  const deep = (n, depth, veiled) => {
    if (n.nodeType === 3) return document.createTextNode(n.data);
    if (n.nodeType !== 1 || /^(script|style|template|noscript|link|meta)$/i.test(n.localName)) return null;
    if (/^i?frame$/i.test(n.localName)) return frameCopy(n, depth);
    const c = n.cloneNode(false);
    let under = veiled;
    if (arg.mark && !n.matches(skip)) {
      if (!seen(n)) { under = !!n.checkVisibility && n.checkVisibility({ visibilityProperty: false }); c.setAttribute('data-cb-hidden', under ? 'v' : ''); }
      else if (veiled) { under = false; c.setAttribute('data-cb-shown', ''); }
      else if (n.hasAttribute('hidden')) { const d = (n.ownerDocument.defaultView || window).getComputedStyle(n).display; shownAs.add(d); c.setAttribute('data-cb-shown', d); }
    }
    if (n.shadowRoot && depth < 8) c.prepend(shadowCopy(n.shadowRoot, depth + 1));
    for (const k of n.childNodes) { const x = deep(k, depth, under); if (x) c.append(x); }
    return c;
  };
  const shadowCopy = (sr, depth) => {
    shadows++;
    const w = document.createElement('div');
    w.setAttribute('data-cb-shadow', '');
    for (const k of sr.childNodes) { const x = deep(k, depth); if (x) w.append(x); }
    return w;
  };
  const frameCopy = (f, depth) => {
    // only same-origin frames count: a cross-origin embed (video, ads) cannot be read and must not force a rendered copy
    const fsrc = f.getAttribute('src') || '';
    let same = !fsrc || /^(about:|javascript:)/i.test(fsrc) || f.hasAttribute('srcdoc');
    try { if (!same) same = new URL(fsrc, location.href).origin === location.origin; } catch {}
    if (!same) return null;
    frames++;
    let b = null;
    try { b = f.contentDocument && f.contentDocument.body; } catch {}
    if (!b || depth > 3) return null;
    const w = document.createElement('div');
    w.setAttribute('data-cb-frame', f.getAttribute('src') || '');
    if (f.title) w.setAttribute('title', f.title);
    for (const k of b.childNodes) { const x = deep(k, depth + 1); if (x) w.append(x); }
    return w;
  };
  if (src.length === dst.length) {
    for (let i = 0; i < src.length; i++) {
      const e = src[i];
      if (e.parentElement && hidden.has(e.parentElement) && !e.shadowRoot) continue;
      if (e.shadowRoot) dst[i].prepend(shadowCopy(e.shadowRoot, 1));
      else if (/^i?frame$/i.test(e.localName)) { const w = frameCopy(e, 0); if (w) dst[i].replaceWith(w); }
    }
  }
  // 0.5.32: a hidden leaf that repeats the tag and class of a visible sibling (a decoy, an old value, the other layout's copy)
  // keeps its text but loses its class (kept in data-cb-class), so CSS written from what the page shows matches what the user sees
  let dupes = 0;
  if (arg.mark) {
    const shownKinds = new Map(); // parent → tag and class of its visible children, looked up once
    const kindsIn = (p) => {
      if (!shownKinds.has(p)) shownKinds.set(p, new Set(p.closest('[data-cb-hidden]') ? [] : [...p.children].filter((x) => !x.hasAttribute('data-cb-hidden')).map((x) => x.localName + '|' + x.getAttribute('class'))));
      return shownKinds.get(p);
    };
    for (const h of copy.querySelectorAll('[data-cb-hidden][class]')) {
      const cls = h.getAttribute('class');
      if (h.firstElementChild || !h.parentElement || !cls.trim()) continue;
      if (kindsIn(h.parentElement).has(h.localName + '|' + cls)) { h.setAttribute('data-cb-class', cls); h.removeAttribute('class'); dupes++; }
    }
  }
  // 0.5.32 (d5): list items the page removed during browse_do scroll:"all" go back in the copy, before the items still there
  let restored = 0;
  if (window.__cbRestoreSet && src.length === dst.length) {
    const sets = window.__cbRestoreSet();
    if (sets.length) {
      const at = new Map();
      for (let i = 0; i < src.length; i++) at.set(src[i], i);
      for (const [p, nodes] of sets) {
        if (!at.has(p)) continue;
        const d = dst[at.get(p)], first = d.firstChild;
        for (const n of nodes) { const c = n.cloneNode(true); c.setAttribute('data-cb-restored', ''); d.insertBefore(c, first); restored++; }
      }
    }
  }
  let scripts = 0;
  for (const s of copy.querySelectorAll('script')) {
    if (/^(application\/(ld\+)?json|text\/json)$/i.test((s.getAttribute('type') || '').trim())) continue;
    scripts++;
    s.remove();
  }
  for (const n of copy.querySelectorAll('noscript,iframe,frame,object,embed,base,meta[http-equiv],link[rel~=preload],link[rel~=prefetch]')) n.remove();
  let head = copy.querySelector('head');
  if (!head) { head = document.createElement('head'); copy.prepend(head); }
  const base = document.createElement('base');
  base.setAttribute('href', document.baseURI);
  const csp = document.createElement('meta');
  csp.setAttribute('http-equiv', 'Content-Security-Policy');
  csp.setAttribute('content', "default-src 'none'; style-src 'unsafe-inline'");
  const style = document.createElement('style');
  style.textContent = '[data-cb-hidden]{display:none!important}' + [...shownAs].map((d) => '[data-cb-shown="' + d + '"]{display:' + d + '!important}').join('');
  head.prepend(csp, base, style);
  const total = arg.static && document.body ? chars(document.body) : 0;
  // what a static copy did not apply besides scripts: external stylesheets and handlers written in the markup
  const late = arg.static ? document.querySelectorAll('link[rel~=stylesheet i][href],[onload]').length + [...document.querySelectorAll('style')].filter((x) => /@import/i.test(x.textContent)).length : 0;
  return { html: '<!doctype html>' + copy.outerHTML, scripts, late, frames, shadows, dupes, restored, url: location.href, title: document.title,
    covered: coveredChars > 0 && coveredChars >= total / 2, status: arg.status ? (() => {
    const re = /^(loading|please wait|caricamento|chargement|cargando|wird geladen)(?![\w-])|(?<![\w-])(loading|caricamento|chargement|cargando)\s*(…|\.\.\.)$/i;
    // 0.7.0: "loading" can be a name in the documentation (an event, a method, a term, a link): without dots or numbers it is no
    // status there. In a cell or a heading it may be one: it is waited for
    const named = (e, t) => {
      if (/…|\.\.\.|\d/.test(t)) return false;
      return !!e.closest('code,pre,kbd,samp,dt,a[href]');
    };
    if (document.querySelector('[aria-busy=true]:not([hidden])')) return 'aria-busy';
    const walker = document.createTreeWalker(document.body || root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(), i = 0; n && i < 20000; n = walker.nextNode(), i++) {
      const t = n.textContent.trim();
      if (!t || t.length > 80 || !re.test(t)) continue;
      const e = n.parentElement;
      if (e && !e.closest('script,style,template,noscript') && !named(e, t) && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : e.getClientRects().length)) return t.replace(/\s+/g, ' ');
    }
    return '';
  })() : '' };
}

// Runs in a live or background page: visible "loading" text or aria-busy, if any.
function loadingInPage() {
  const re = /^(loading|please wait|caricamento|chargement|cargando|wird geladen)(?![\w-])|(?<![\w-])(loading|caricamento|chargement|cargando)\s*(…|\.\.\.)$/i;
  // 0.7.0: as in the copy above
  const named = (e, t) => {
    if (/…|\.\.\.|\d/.test(t)) return false;
    return !!e.closest('code,pre,kbd,samp,dt,a[href]');
  };
  if (document.querySelector('[aria-busy=true]:not([hidden])')) return 'aria-busy';
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(), i = 0; n && i < 20000; n = walker.nextNode(), i++) {
    const t = n.textContent.trim();
    if (!t || t.length > 80 || !re.test(t)) continue;
    const e = n.parentElement;
    if (e && !e.closest('script,style,template,noscript') && !named(e, t) && (e.checkVisibility ? e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) : e.getClientRects().length)) return t.replace(/\s+/g, ' ');
  }
  return '';
}

// Runs in the lab page: the URL of the "next" link (CSS, :has-text("…"), text=… or plain link text, comma list).
function nextInPage(next) {
  const low = (v) => (v == null ? '' : String(v).replace(/\s+/g, ' ').trim().toLowerCase());
  const visible = (e) => !e.closest('[data-cb-hidden],[hidden],[aria-hidden=true]');
  const parts = [];
  let depth = 0, quote = '', cur = '';
  for (const ch of next) {
    if (quote) { if (ch === quote) quote = ''; } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    if (ch === ',' && !depth && !quote) { parts.push(cur); cur = ''; } else cur += ch;
  }
  parts.push(cur);
  const anchors = () => Array.from(document.querySelectorAll('a[href]')).filter(visible);
  let links = [];
  for (const raw of parts.map((x) => x.trim()).filter(Boolean)) {
    const m = /^(?:a)?\s*(?::has-text|:contains)\((['"])(.*)\1\)\s*$|^text=(.+)$/i.exec(raw);
    let txt = m ? (m[2] ?? m[3]).trim() : null, hits = [];
    if (txt === null) { try { hits = Array.from(document.querySelectorAll(raw)).filter(visible); } catch { txt = raw; } }
    if (txt === null && !hits.length && !/[.#\[\]>:=]/.test(raw)) txt = raw;
    if (txt !== null) {
      const t = low(txt);
      hits = anchors().filter((a) => low(a.textContent) === t || low(a.getAttribute('aria-label')) === t || low(a.getAttribute('rel')) === t);
      if (!hits.length && t) hits = anchors().filter((a) => low(a.textContent).includes(t));
    }
    links.push(...hits.map((a) => (a.matches('a[href]') ? a : a.closest('a[href]'))).filter(Boolean));
  }
  const hrefs = [...new Set(links.filter((a) => !a.matches('[aria-disabled=true],.disabled')).map((a) => a.href))];
  // 0.5.32 (d2): no link; buttons that look like a pager ("More »", "Next ›") are named so the caller can click them instead
  if (!hrefs.length) return { missing: true, buttons: [...new Set(Array.from(document.querySelectorAll('button,[role=button],a:not([href])')).filter(visible)
    .map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter((t) => t && t.length <= 30 && /next|more|load|older|›|»|→|successiv|avanti|altri|weiter|suivant|siguiente/i.test(t)))].slice(0, 3) };
  if (hrefs.length > 1) return { ambiguous: hrefs.slice(0, 3) };
  return { href: hrefs[0] };
}

// Runs in the lab page: compact structure to write selectors (repeated elements, tables, headings, JSON data islands).
function outlineInPage(limit) {
  const ok = (c) => /^[a-zA-Z_][\w-]{0,30}$/.test(c) && !/^(?:[a-z]{1,3}-\d|col-|w-|h-|min-|max-|p[xytblr]?-|m[xytblr]?-|-?m[xytblr]?-|gap-|space-|text-|font-|leading-|tracking-|rounded|shadow|border|bg-|ring|hover:|focus:|sm:|md:|lg:|xl:|flex|grid|block$|hidden$|inline|items-|justify-|self-|content-|truncate|mx-auto|transition|duration|ease-|opacity-|z-|overflow|whitespace|break-|sr-only|relative$|absolute$|fixed$|sticky$|order-|shrink|grow|basis-)/.test(c);
  const sig = (e) => e.localName + (e.id && /^[a-zA-Z][\w-]{0,30}$/.test(e.id) && !/\d{4,}/.test(e.id) ? '#' + e.id : '') +
    [...e.classList].filter(ok).slice(0, 2).map((c) => '.' + c).join('');
  const skip = '[data-cb-hidden],[hidden],script,style,template,head,svg';
  const vis = (e) => !e.closest(skip);
  const clip = (s, n = 40) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const own = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
  const lines = [];
  const heading = (p) => {
    for (let e = p; e && e !== document.body; e = e.parentElement) {
      for (let s = e.previousElementSibling; s; s = s.previousElementSibling) {
        if (/^h[1-4]$/.test(s.localName)) return s.textContent;
        const h = s.querySelector && [...s.querySelectorAll('h1,h2,h3,h4')].pop();
        if (h) return h.textContent;
      }
    }
    return '';
  };
  // tables
  const tables = [...document.querySelectorAll('table')].filter(vis);
  for (const t of tables.slice(0, 6)) {
    const rows = t.rows.length;
    if (rows < 2) continue;
    const head = t.tHead?.rows[0] || [...t.rows].find((r) => r.querySelector('th'));
    const cells = head ? [...head.cells].map((c) => clip(c.textContent, 24)) : [];
    const cap = t.caption ? ' "' + clip(t.caption.textContent, 30) + '"' : '';
    const body = [...t.rows].find((r) => r !== head && r.cells.length > 1);
    const rowSig = body ? ' row: ' + [...body.cells].slice(0, 6).map((c) => { const k = [...c.classList].filter(ok)[0]; return (k ? c.localName + '.' + k : c.localName) + ' "' + clip(c.textContent, 18) + '"'; }).join(' ') : '';
    lines.push('table ' + sig(t) + cap + ' · ' + rows + ' rows' + (cells.length ? ' · head: ' + cells.slice(0, 8).join(' | ') : '') + rowSig);
  }
  if (tables.length > 6) lines.push('… ' + (tables.length - 6) + ' more tables');
  // repeated siblings
  const groups = new Map();
  for (const p of document.querySelectorAll('body, body *')) {
    if (p.childElementCount < 3 || p.matches('table,thead,tbody,tr,select,ul.pagination,ol.pagination,nav,nav *') || !vis(p)) continue;
    // 0.5.33: words marked inside running text (p > code, p > a, dt > em) and inside preformatted text (tokens of highlighted
    // code, links of a plain-text RFC) rank after the block groups, so the documented items (dl.py.method, div.directive…)
    // are not pushed past the length limit on documentation pages
    const inText = !!p.closest('pre,code,kbd,samp') || p.matches('p,span,em,strong,b,i,small,label,a,h1,h2,h3,h4,h5,h6,blockquote,figcaption,dt,td,th,caption,summary,cite,q,sup,sub');
    const counts = new Map();
    for (const c of p.children) {
      if (!vis(c) || c.localName === 'br') continue;
      const k = sig(c);
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    for (const [k, n] of counts) {
      if (n < 3) continue;
      const first = [...p.children].find((c) => sig(c) === k && vis(c));
      if (!first || clip(first.textContent).length < 2) continue;
      const key = sig(p) + ' > ' + k;
      // rank: 0 block groups (records), 1 bare paragraphs (prose), 2 words marked inside text
      const g = groups.get(key) || { n: 0, places: 0, first, parents: [], inNav: !!p.closest('header,footer,nav,aside,[role=navigation]'), rank: inText ? 2 : k === 'p' ? 1 : 0 };
      g.n += n; g.places++; g.parents.push([p, n]);
      groups.set(key, g);
    }
  }
  const ranked = [...groups.entries()].sort((a, b) => (a[1].inNav - b[1].inNav) || (a[1].rank - b[1].rank) || (b[1].n - a[1].n)).slice(0, 7);
  for (const [key, g] of ranked) {
    const parts = [];
    const seen = new Set();
    for (const d of [g.first, ...g.first.querySelectorAll('*')]) {
      if (parts.length >= 7 || !vis(d)) continue;
      const t = own(d);
      const extra = d.getAttribute('title') ? ' title="' + clip(d.getAttribute('title'), 50) + '"' : '';
      const cls = d.localName === 'p' && [...d.classList].length ? '.' + [...d.classList].join('.') : '';
      if (!t && !extra && !(d.localName === 'a' && d.getAttribute('href')) && !cls) continue;
      const s = (d === g.first ? ':scope' : sig(d) + (cls && !sig(d).includes(cls) ? cls : ''));
      const key2 = s + '|' + !!t + !!extra;
      if (seen.has(key2)) continue;
      seen.add(key2);
      const href = d.localName === 'a' && d.getAttribute('href') ? ' href=' + clip(d.getAttribute('href'), 40) : '';
      parts.push(s + (t ? ' "' + clip(t, 30) + '"' : '') + extra + href);
    }
    lines.push(key + ' ×' + g.n + (g.places > 1 ? ' (in ' + g.places + ' places)' : '') + (g.inNav ? ' [nav]' : '') + (parts.length ? ' · ' + parts.join(' · ') : ''));
    // 0.5.32: where the places are, by their heading, so the code can pick one section
    if (g.places > 1 && !g.inNav) {
      const where = g.parents.slice(0, 8).map(([p, n]) => { const h = heading(p); return (h ? '"' + clip(h, 28) + '"' : sig(p)) + ' ' + n; });
      lines.push('  places: ' + where.join(' · ') + (g.places > 8 ? ' …' : '') + ' (heading: the nearest h1–h4 before the group)');
    }
  }
  // headings
  let hs = [...document.querySelectorAll('h1,h2,h3')].filter((h) => vis(h) && !h.closest('header,footer,nav,aside'));
  const hcount = new Map();
  for (const h of hs) hcount.set(sig(h), (hcount.get(sig(h)) || 0) + 1);
  if (hs.length > 30) hs = hs.filter((h) => hcount.get(sig(h)) <= 30);
  if (hs.length) lines.push('headings (' + hs.length + '): ' + hs.slice(0, 14).map((h) => h.localName + (h.id ? '#' + h.id : '') + ' "' + clip(h.textContent, 32) + '"').join(' · ') + (hs.length > 14 ? ' …' : ''));
  const pager = [...document.querySelectorAll('a[href]')].filter((a) => vis(a) && (/^(next|next page|older|older entries|newer|more|load more|show more|previous|prev|»|›|>|→)$/i.test(a.textContent.replace(/[»›→]/g, (m) => ' ' + m).trim().split(/\s+(?=[»›→])/)[0].trim() || '') || /^(next|prev)$/i.test(a.getAttribute('rel') || '') || /^(next|more|older)\b/i.test(a.textContent.trim())));
  const pageOf = [...document.querySelectorAll('span,li,p,div,strong')].find((e) => vis(e) && e.childElementCount === 0 && /\bpage\s+\d+\s+of\s+\d+\b/i.test(e.textContent));
  if (pager.length || pageOf) lines.push('pagination: ' + [...new Map(pager.map((a) => [a.href, a])).values()].slice(0, 3).map((a) => sig(a) + ' "' + clip(a.textContent, 24) + '" href=' + clip(a.getAttribute('href'), 40)).join(' · ') + (pageOf ? (pager.length ? ' · ' : '') + '"' + clip(pageOf.textContent, 30) + '"' : ''));
  const data = [...document.querySelectorAll('script[type*=json]')];
  if (data.length) lines.push('JSON data: ' + data.slice(0, 4).map((s) => 'script' + (s.id ? '#' + s.id : '') + '[type="' + s.type + '"] ' + s.textContent.length + ' chars').join(' · '));
  const forms = [...document.querySelectorAll('select,input:not([type=hidden])')].filter(vis);
  if (forms.length) lines.push('controls: ' + forms.slice(0, 6).map((f) => sig(f) + (f.name ? '[name=' + f.name + ']' : '') + (f.localName === 'select' ? ' "' + clip(f.value, 16) + '"' : '')).join(' · '));
  // 0.5.32: buttons and count texts ("8 of 43", "Page 1 of 12", "120 results") are what tell that more data exists
  const buttons = [...document.querySelectorAll('button,[role=button],[role=tab],input[type=submit],input[type=button]')].filter((b) => vis(b) && !b.closest('header,footer,nav'));
  if (buttons.length) {
    const labels = [...new Set(buttons.map((b) => clip(b.textContent || b.value || b.getAttribute('aria-label'), 24)).filter(Boolean))];
    // 0.5.32 (d5): a label repeated in many items (a "Specs" tab in every card) is opened everywhere by one click:"Label"
    const per = new Map();
    for (const b of buttons) { const l = clip(b.textContent || b.value || b.getAttribute('aria-label'), 24); if (l) per.set(l, (per.get(l) || 0) + 1); }
    const rep = [...per].filter(([, n]) => n >= 3);
    lines.push('buttons (' + buttons.length + '): ' + labels.slice(0, 10).map((l) => '"' + l + '"').join(' · ') + (labels.length > 10 ? ' …' : '') +
      (rep.length ? ' (' + rep.slice(0, 3).map(([l, n]) => '"' + l + '" ×' + n).join(' · ') + ': the same label in many items; url + js + click with such a name, exact, clicks it in every item: for details, tabs or "more" only)' : ' (js only reads; click with the exact name of a button that turns the page reads the next ones; other clicks: browse_do)'));
  }
  const counts = [...document.querySelectorAll('p,span,div,li,strong,small,em,h2,h3,caption,output')].filter((e) => vis(e) && e.childElementCount === 0 &&
    e.textContent.length < 60 && /\b\d[\d,.]*\s*(of|\/)\s*\d[\d,.]*\b|\b\d[\d,.]*\s+(results?|entries|items|products|records|rows|matches)\b/i.test(e.textContent));
  if (counts.length) lines.push('counts: ' + [...new Set(counts.map((e) => '"' + clip(e.textContent, 40) + '"'))].slice(0, 4).join(' · '));
  const fr = [...document.querySelectorAll('[data-cb-frame]')];
  if (fr.length) lines.push('frames (copied in place): ' + fr.slice(0, 4).map((f) => '[data-cb-frame="' + clip(f.getAttribute('data-cb-frame'), 40) + '"]' + (f.title ? ' "' + clip(f.title, 24) + '"' : '')).join(' · '));
  const sh = document.querySelectorAll('[data-cb-shadow]').length;
  if (sh) lines.push('shadow DOM: ' + sh + ' shadow roots copied into div[data-cb-shadow] inside their host element');
  let out = lines.join('\n');
  if (out.length > limit) out = out.slice(0, limit - 1) + '…';
  return out || 'no repeated elements, tables or headings';
}

// Helpers visible to the caller's code. Kept small and documented in the tool description.
// 0.5.32 (d6): text() of a missing element is '' (not null), so text(...).match/.trim in the caller's code do not fail
// 0.5.32 (d4): $, $$, text and attr also take :contains("x") / :has-text("x") at the end of a selector (jQuery and Playwright
// habits of the models); plain CSS goes straight to querySelector
const PRELUDE = `const __sig='helpers: $(css, root?), $$(css, root?), text(css|element, root?), attr(css|element, name, root?)';
const __q=(s,r,all)=>{r=r||document;if(typeof r.querySelectorAll!=='function')throw new TypeError('the root (last argument) must be an element, got '+(typeof r==='string'?JSON.stringify(r.slice(0,40)):typeof r)+'; '+__sig);if(typeof s!=='string')throw new TypeError('the selector must be a CSS string, got '+(s&&s.nodeType?'an element':typeof s)+'; '+__sig);if(!/:(?:contains|has-text)\\(/.test(s))return all?Array.from(r.querySelectorAll(s)):r.querySelector(s);
const parts=[];let d=0,q='',cur='';for(const ch of s){if(q){if(ch===q)q='';}else if(ch==='"'||ch==="'")q=ch;else if(ch==='(')d++;else if(ch===')')d--;if(ch===','&&!d&&!q){parts.push(cur);cur='';}else cur+=ch;}parts.push(cur);
const set=new Set();for(const p of parts){const m=/^(.*?):(?:contains|has-text)\\((['"]?)(.*)\\2\\)\\s*$/.exec(p.trim());const base=m?(m[1].trim()||'*'):p.trim();const t=m?m[3].toLowerCase():null;
let hits=Array.from(r.querySelectorAll(base)).filter(e=>t===null||(e.textContent||'').toLowerCase().includes(t));if(base==='*')hits=hits.filter(e=>!hits.some(o=>o!==e&&e.contains(o)));for(const e of hits)set.add(e);}
const out=Array.from(set);if(out.length>1)out.sort((a,b)=>a.compareDocumentPosition(b)&2?1:-1);return all?out:out[0]||null};
const __css=(s,x)=>{if(!s.trim())return false;try{if(x.querySelector(s))return true}catch{return false}return /[.#\\[:>]/.test(s)};
const __ro=(s,r)=>s&&typeof s!=='string'&&typeof s.querySelectorAll==='function'&&typeof r==='string'&&r.trim()?[r,s]:[s,r];
const $=(s,r)=>__q(...__ro(s,r),false),$$=(s,r)=>__from(__q(...__ro(s,r),true),r);
const __from=(a,r)=>{const c=globalThis.__cbSeen;if(!c||r||a.length<2||a.length>5000)return a;if(c.sel.length<20)c.sel.push(a);
Object.defineProperty(a,'map',{value(f,t){const o=Array.prototype.map.call(this,f,t);for(let i=0;i<o.length;i++)if(o[i]&&typeof o[i]==='object'&&!o[i].nodeType)c.src.set(o[i],this[i]);return o}});return a};
const __same=(v,moved)=>{const c=globalThis.__cbSeen,out={};if(!c)return out;const look=(l,k)=>{if(!Array.isArray(l)||l.length<2||l.length>5000)return;const s=moved?null:c.sel.find(a=>a.length===l.length);
const el=l.map((x,i)=>(x&&typeof x==='object'&&c.src.get(x))||(s?s[i]:null));if(!el.some(Boolean))return;const g=new Map(),d=[];
l.forEach((x,i)=>{if(!el[i])return;const j=JSON.stringify(x),q=g.get(j)||[];if(q.some(n=>el[n]===el[i]||el[n].contains(el[i])||el[i].contains(el[n])))d.push(i);else q.push(i);g.set(j,q)});
if(d.length)out[k]=d};look(v,'');if(v&&typeof v==='object'&&!Array.isArray(v))for(const k of Object.keys(v).slice(0,20))look(v[k],k);return out};
const __hid=e=>{const h=e.closest('[data-cb-hidden],[hidden]'),s=h&&e.closest('[data-cb-shown]');return h&&!(s&&h.contains(s))?h:null};
const visible=e=>!!e&&!__hid(e);
const __el=(x,r)=>{if(typeof x!=='string')return x;const a=__q(x,r,true);for(const e of a)if(visible(e))return e;return a[0]||null};
const __raw=e=>String(e.innerText??e.textContent??'').replace(/[\\s\\u00a0]+/g,' ').trim();
const __has=e=>{const x='script,style,template,textarea,select,canvas,video,audio,object,svg title,svg desc,svg metadata,svg defs';if(!/\\S/.test(e.textContent||'')||e.matches?.(x))return false;if(!e.querySelector?.(x))return true;const c=e.cloneNode(true);for(const n of c.querySelectorAll(x))n.remove();return /\\S/.test(c.textContent)};
const __note=(s,k)=>{const c=globalThis.__cbSeen,i=k+s;if(!c)return;if(c.m.has(i)||c.m.size<(k==='d'||k==='v'?600:400))c.m.set(i,(c.m.get(i)||0)+1);else c.full=true};
const __tally=(e,k,x)=>{const c=globalThis.__cbSeen;if(!c||c.els.size>20000||c.els.has(e))return;c.els.add(e);const s=String(e.textContent||'').replace(/\\s+/g,'');let h=s.length;for(let i=0;i<s.length&&i<4000;i++)h=(h*31+s.charCodeAt(i))|0;const n=(c.o.get(h)||0)+1;c.o.set(h,n);c.t.push([k,h+'#'+n,k==='d'?x:''])};
const __scan=(x,a)=>{let held=null,off=false,any=null;for(const e of a){const m=e.closest('option')&&e.closest('select,datalist'),h=__hid(m?m.parentElement||m:e);
if(!h){const t=__raw(e);__note(x,t?'s':__has(e)?'d':'a');if(t)__tally(e,'s');else if(__has(e))__tally(e,'d',x);return t;}
if(e.closest('script,style'))return __raw(e);
if(!__has(e))continue;any=any||e;
if(h.closest('[data-cb-hidden=v]')===h)held=held||e;else off=true;}
if(any&&globalThis.__cbSeen?.bare)return __raw(any);
if(held){__note(x,'v');return __raw(held);}
if(off){__note(x,'d');for(const e of a)if(__has(e)&&__hid(e)){__tally(e,'d',x);if(globalThis.__cbSeen&&e.closest('[data-cb-shadow],[data-cb-frame]'))globalThis.__cbSeen.nested=true}return ''}return null};
const __cut=(x,r)=>{const c=globalThis.__cbSeen;if(!c?.cuts||++c.tries>1000)return null;const z=Array.from(document.querySelectorAll('[data-cb-class]'));
for(const e of z)e.setAttribute('class',e.getAttribute('data-cb-class'));
try{return __scan(x,__q(x,r,true))}finally{for(const e of z)e.toggleAttribute('class',false)}};
const text=(x,r)=>{if(typeof r==='string'&&x&&typeof x.querySelectorAll==='function'&&__css(r,x))[x,r]=[r,x];if(typeof x!=='string')return x?__raw(x):'';const t=__scan(x,__q(x,r,true))??__cut(x,r);if(t!==null)return t;__note(x,'a');return ''};
const attr=(x,n,r)=>{if(typeof r==='string'){if(n&&n.nodeType)[n,r]=[r,n];else if(x&&typeof x.querySelectorAll==='function'&&typeof n==='string'&&r.trim()&&__css(n,x))[x,n,r]=[n,r,x];}if(typeof n!=='string')throw new TypeError('attr(css|element, name, root?): name must be an attribute name such as "href", got '+(n&&n.nodeType?'an element':typeof n)+(typeof r==='string'?'; did you mean attr(css, '+JSON.stringify(r)+', element)?':''));const e=__el(x,r);return e?e.getAttribute(n):null};
// 0.7.0: section("Modules") is the root of what lies between a heading and the next one of the same level or higher
const __hs='h1,h2,h3,h4,h5,h6,[role=heading]';
const __lv=h=>Number(h.getAttribute('aria-level'))||Number(h.localName[1])||2;
const __sp=t=>String(t||'').replace(/[\\s\\u00a0]+/g,' ').trim();
const __mk=t=>__sp(t).replace(/^[\\s#\\u00a7\\u00b6]+|[\\s#\\u00a7\\u00b6]+$/g,'');
const __skip='script,style,template,button,.headerlink,.anchor,.anchorjs-link,.hash-link,.sr-only';
const __ht=h=>{const all=__mk(h.textContent);let t='';const go=n=>{for(const c of n.childNodes){if(c.nodeType===3)t+=c.data;else if(c.nodeType===1&&!c.matches(__skip))go(c)}};go(h);return __mk(t)||all};
const __hk=t=>__mk(t).normalize('NFKC').replace(/[\\u2018\\u2019\\u201b]/g,"'").replace(/[\\u201c\\u201d]/g,'"').toLowerCase();
const section=(name,root)=>{
if(root!==undefined&&typeof root?.contains!=='function')throw new TypeError('section(heading, root?): root must be an element, e.g. $("main")');
const every=Array.from(document.querySelectorAll(__hs)).filter(h=>visible(h)&&__sp(h.textContent)),all=root?every.filter(h=>root.contains(h)):every;
const isEl=!!name&&name.nodeType===1;
if(typeof name!=='string'&&!isEl)throw new TypeError('section(heading text | "#id" | heading element, root?)');
let hit=[],only=null,why='';
// an element that is not a heading: the block that opens with its heading, or an empty anchor right before one; anything else is refused
const near=e=>{const x=all.find(y=>y===e||y.contains(e));if(x)return x;
const own=all.filter(y=>e.contains(y)),first=own[0];if(first){const g=document.createRange();g.setStart(e,0);g.setEndBefore(first);if(own.slice(1).some(y=>__lv(y)<=__lv(first))||__sp(g.toString())){why=' (that element is a block with more than one section: use the element itself as the root)';return null}only=e;return first;}
if(__sp(e.textContent)||e.childElementCount)return null;const next=all.find(y=>e.compareDocumentPosition(y)&4);if(!next)return null;
const g=document.createRange();g.setStartAfter(e);g.setEndBefore(next);return __sp(g.toString())?null:next};
if(isEl)hit=[near(name)].filter(Boolean);
else{if(/^#[^\\s]+$/.test(name.trim())){const e=document.getElementById(name.trim().slice(1));const x=e&&near(e);if(x)hit=[x];}
if(!hit.length){const k=__hk(name);hit=all.filter(x=>__hk(__ht(x))===k||__hk(x.textContent)===k);}}
const label=isEl?name.localName:JSON.stringify(name.slice(0,60));
if(hit.length>1)throw new Error('section('+label+'): '+hit.length+' headings with that text; pass "#id", the heading element or a root: '+hit.slice(0,6).map(x=>x.localName+(x.id?'#'+x.id:'')).join(', '));
if(!hit.length)throw new Error('section('+label+'): no such heading'+why+'. Headings: '+all.slice(0,30).map(x=>JSON.stringify(__ht(x).slice(0,40))).join(', ')+(all.length>30?' (30 of '+all.length+')':''));
const h=hit[0],lv=__lv(h),BLOCK='aside,nav,footer,dialog,[role=complementary],[role=navigation],[role=contentinfo],[role=dialog]',zone=h.closest(BLOCK),apart=x=>{const b=x.closest(BLOCK);return !!b&&!b.contains(h)};let end=every.slice(every.indexOf(h)+1).find(x=>__lv(x)<=lv&&!h.contains(x)&&!apart(x)&&(!only||only.contains(x)));
const others=new Map(),other=e=>{const b=e.closest(BLOCK);if(!b||b.contains(h))return false;if(!others.has(b))others.set(b,(b.matches('footer,[role=contentinfo]')&&!b.parentElement?.closest('article,main,section'))||every.some(x=>b.contains(x)&&__lv(x)<=lv)||(!!b.parentElement&&other(b.parentElement)));return others.get(b)};
const say=t=>{const c=globalThis.__cbSeen;if(c&&c.parts.size<6)c.parts.add('section('+JSON.stringify(__ht(h).slice(0,40))+') '+t)};
const bare=()=>{if(!end)return false;const w=document.createTreeWalker(document.body,4);w.currentNode=h;let n=w.nextNode(),full=false;for(;n&&!full&&!end.contains(n)&&(end.compareDocumentPosition(n)&2);n=w.nextNode())full=!h.contains(n)&&!!__sp(n.data)&&!n.parentElement.closest('script,style,template,noscript')&&visible(n.parentElement)&&!other(n.parentElement);return !full};
// a list whose entries have a title of the same level (<h2> on every card): they are its entries, as in mode text with section, and this is said.
// An entry is a block with one title of that level and something else (or made like the first one): a banner with only a title, or a block
// with more titles, is another section. Classes do not count (one card may be "active"). With text of its own before the entries, they are
// taken only from a list inside the <section> of the title; otherwise the section ends there, and this is said
let none=bare();if(end){const P=h.parentElement,nested=x=>!!P&&__lv(x)===lv&&P.contains(x)&&x.parentElement!==P;if(nested(end)){
const a=end.parentElement,q=x=>JSON.stringify(__ht(x).slice(0,40)),same=b=>b.localName===a.localName&&b.className===a.className;
const entry=x=>{const b=x.parentElement;return x.localName===end.localName&&b.localName===a.localName&&!every.some(y=>y!==x&&b.contains(y)&&__lv(y)<=lv)&&(same(b)||__sp(b.textContent)!==__sp(x.textContent)||!!b.querySelector('img,svg,input,select,button,video'))};
const rest=every.slice(every.indexOf(h)+1).filter(x=>__lv(x)<=lv&&!h.contains(x)&&!apart(x)&&(!only||only.contains(x))),n=rest.findIndex(x=>!nested(x)),run=n<0?rest:rest.slice(0,n),k=run.findIndex(x=>!entry(x)),its=k<0?run:run.slice(0,k);
const span=l=>l.length+(l.length>1?' titles':' title')+' of its own level, '+(l.length>1?'from '+q(l[0])+' to '+q(l[l.length-1]):q(l[0]));
if(its.length>1&&(none||(P.localName==='section'&&its.every(x=>x.parentElement.parentElement!==P)))){none=false;const left=run.slice(its.length),odd=its.filter(x=>!same(x.parentElement));end=left[0]||rest[run.length];
say('includes '+span(its)+', taken as its entries'+(odd.length&&odd.length<4?' (made differently from the first: '+odd.map(q).join(', ')+')':'')+(end?'; it ends at the heading '+q(end):'')+(left.length>1?', followed by '+(left.length-1)+' more of that level in the same block':'')+'. If they are separate sections, read each by its title')}
else if(!none)say('ends before '+span(run)+': if they are its entries, read them with their own css')}}
const box=end?null:h.closest('main,[role=main]'),foot=!!end||!!h.closest('footer');
const pageFoot=e=>{const f=e.closest('footer,[role=contentinfo]');return !!f&&!f.parentElement?.closest('article,main,section')};
const inside=e=>e!==h&&!h.contains(e)&&!!(h.compareDocumentPosition(e)&4)&&(!end||(!!(end.compareDocumentPosition(e)&2)&&!e.contains(end)))&&(!box||box.contains(e))&&(foot||!pageFoot(e))&&(!root||root.contains(e))&&(!only||only.contains(e))&&(!zone||zone.contains(e))&&!other(e);
for(const b of document.querySelectorAll(BLOCK)){if(!(h.compareDocumentPosition(b)&4)||(end&&!(end.compareDocumentPosition(b)&2))||(end&&b.contains(end))||(zone&&!zone.contains(b))||(only&&!only.contains(b))||b.contains(h)||!other(b))continue;
const t=every.find(x=>b.contains(x));if(t&&!(b.parentElement&&other(b.parentElement))&&(end||!b.matches('footer,[role=contentinfo]')))say('leaves out the separate block '+JSON.stringify(__ht(t).slice(0,40))+': read it with its own title');}
if(none)say('is empty: the next heading '+JSON.stringify(__ht(end).slice(0,40))+' of the same level follows at once');
const pick=s=>{if(String(s).includes(':scope'))throw new Error('section(): no :scope here (a section is not one element); use the selector without it');const l=__q(s,document,true),got=l.filter(inside);if(!got.length&&l.length&&end)say('has none of the '+l.length+' '+JSON.stringify(String(s).slice(0,40))+' of the page: it ends at the next heading '+JSON.stringify(__ht(end).slice(0,40)));return got};
const tops=()=>{const l=pick('*'),k=new Set(l);return l.filter(e=>!k.has(e.parentElement))};
return {heading:h,title:__ht(h),contains:inside,querySelectorAll:pick,querySelector:s=>pick(s)[0]||null,getElementsByTagName:pick,
get children(){return tops()},get firstElementChild(){return tops()[0]||null},
get textContent(){return tops().map(e=>e.textContent).join('\\n')},get innerText(){return tops().filter(visible).map(e=>e.innerText??e.textContent).join('\\n')},
toJSON(){return __sp(this.innerText)}}};
const table=(x,r)=>{if(x&&x.heading&&!x.nodeType){r=x;x=undefined}const t=x===undefined?$$('table',r).find(visible):__el(x,r);if(!t||!t.rows)return [];
const rows=Array.from(t.rows).filter(visible);const head=(t.tHead&&t.tHead.rows[0])||rows.find(q=>q.querySelector('th')&&!q.querySelector('td'));
const keys=head?Array.from(head.cells).map((c,i)=>text(c)||'col'+(i+1)):[];
return rows.filter(q=>q!==head&&q.cells.length).map(q=>Object.fromEntries(Array.from(q.cells).map((c,i)=>[keys[i]||'col'+(i+1),text(c)])))};
`;

// 0.5.32 (d5): the copy is static (page scripts do not run), so a wait in the code only costs time: setTimeout runs at once
const NO_WAIT = 'const setTimeout=(f,ms,...a)=>globalThis.setTimeout(f,0,...a),sleep=()=>Promise.resolve();\n';
// 0.5.34: __cbSeen collects the selectors of text(css) that matched only hidden text during this run (id): it travels beside the
// JSON, so it survives objects, arithmetic and branches written by the caller. cuts: hidden elements that lost their class in the
// copy because they repeat a visible sibling; a selector that matches nothing is tried once more with those classes back
// code that puts its rows in another order: which element a plain string comes from cannot be told by its place
const MOVES_ROWS = /\.(?:sort|toSorted|reverse|toReversed|flatMap|splice)\s*\(/;
function wrapCode(code, url, expression, id, cuts, bare) {
  const body = expression ? 'return (' + code + '\n);' : code;
  return '(async()=>{globalThis.__cbSeen={id:' + id + ',m:new Map(),cuts:' + (cuts || 0) + ',tries:0,els:new Set(),o:new Map(),t:[],sel:[],src:new WeakMap(),parts:new Set(),bare:' + !!bare + '};' + PRELUDE + NO_WAIT + 'const url=' + JSON.stringify(url) + ';\nconst __r=await (async()=>{\n' + body + '\n})();\n' +
    'const __j=__r===undefined?"__cb_undefined__":JSON.stringify(__r,(k,v)=>v instanceof Element?text(v):(v instanceof NodeList||v instanceof HTMLCollection)?Array.from(v,e=>text(e)):v);\n' +
    'return [__j??null,[...globalThis.__cbSeen.m,...(globalThis.__cbSeen.full?[["!",1]]:[])],globalThis.__cbSeen.t,!!globalThis.__cbSeen.nested,__same(__r,' + MOVES_ROWS.test(code) + '),[...globalThis.__cbSeen.parts]];})()';
}

// does a state give less than the one before (fewer rows, or more empty texts in its rows)? Then its page may still be drawing
const rowsOf = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v).filter(Array.isArray).flat() : []);
const gapsOf = (l) => l.reduce((n, x) => n + (x && typeof x === 'object' ? Object.values(x).filter((y) => y === '' || y == null).length : x === '' || x == null ? 1 : 0), 0);
const lean = (v, was) => { const a = rowsOf(v), b = rowsOf(was); return !a.length || a.length < b.length || gapsOf(a) > gapsOf(b); };
const isEmpty = (v) => v == null || v === '' || (Array.isArray(v) && !v.length) || (typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length);
// no value anywhere in it ({a: '', b: []})
const isBlank = (v) => isEmpty(v) || (typeof v === 'object' && Object.values(v).every(isBlank));
const short = (e) => String(e?.message || e).split('\n')[0].replace(/^(?:page\.evaluate|Error|evaluate): /, '').slice(0, 220);

async function labPage(session) {
  const p = await session.bgPage();
  try {
    // Page scripts are removed from the copy and blocked by its CSP (inline handlers included); timers of the caller's
    // own code still run. Every request of the lab tab is refused.
    const client = await p.context().newCDPSession(p);
    client.on('Fetch.requestPaused', ({ requestId }) => client.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' }).catch(() => {}));
    await client.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    // every request of this tab is refused, so it does not count among the 3 background tabs that load pages
    session.releaseSlot(p);
    await session.toFront();
    return p;
  } catch (e) {
    await session.bgClose(p);
    throw e;
  }
}

// 0.5.34: a copy is kept only with the stamp of a public, anonymous answer and served only while session.policy says the
// stamp still holds (no cookie now, same identity, same address generation, not expired)
async function cacheGet(session, key, url) {
  const c = session.labCache?.get(key);
  if (!c) return null;
  if (Date.now() - c.at > CACHE_MS || !(await session.policy.valid(c.stamp, url))) { session.labCache.delete(key); return null; }
  return c;
}

function cachePut(session, url, snap, stamp) {
  if (!stamp) return;
  if (!session.labCache) session.labCache = new Map();
  const m = session.labCache;
  m.delete(url);
  m.set(url, { ...snap, at: Date.now(), stamp });
  let size = 0;
  for (const v of m.values()) size += v.html.length;
  for (const [k, v] of m) {
    if (size <= CACHE_BYTES && m.size <= 80) break;
    size -= v.html.length;
    m.delete(k);
  }
}

// Static copy of a URL: one GET of the document, no scripts, no subresources.
async function staticSnapshot(session, url, fresh, held) {
  const snap = await staticCopy(session, url, fresh);
  // 0.5.34 (Codex, 21/12): a page hidden until its scripts run is read rendered (what the user sees); if rendering fails, the
  // static copy is returned with its hidden text hidden, as in 0.5.33
  if (snap.covered) return renderedSnapshot(session, url, fresh, held).then((r) => ({ ...r, covered: true }), (e) => notRendered(snap, e));
  return snap;
}

// a static copy kept because the page could not be rendered: the reason stays with it, and it is not rendered again
const notRendered = (snap, e) => ({ ...snap, failed: e });

async function staticCopy(session, url, fresh) {
  if (fresh) session.policy.fresh(url);
  else {
    const c = await cacheGet(session, url, url);
    if (c) { session.stats.cacheHits++; return { ...c, cached: Math.max(0, Math.round((Date.now() - c.at) / 1000)) }; }
  }
  const p = await session.bgPage();
  try {
    session.stats.loads++;
    await loadStaticDocument(session, p, url, { bypass: await session.policy.bypassFor(url, fresh) });
    const snap = await within(p.evaluate(snapshotInPage, { mark: true, status: true, static: true }), 15000, 'copy timeout');
    if (/^chrome-error:/.test(p.url())) {
      const b = staticRefused(p);
      throw b ? session.outsideError(url, b, 'navigation') : new Error('static copy of ' + url + ': the page moved to an address the browser could not load');
    }
    snap.kind = 'static';
    // 0.5.34: kept only if the answer may be reused (no no-store, private, no-cache, cookie, authorization…)
    const v = await session.policy.verdict(p);
    if (v.ok) cachePut(session, url, snap, v.stamp);
    return snap;
  } finally {
    await session.bgClose(p);
  }
}

// Rendered copy of a URL in a background tab (page scripts run there, as in a normal read).
// 0.5.32 (d7): checked every 150 ms (was 500). A loading text whose first number grows ("Loading… 86 of 130", "40%") is
// progress: the wait goes on while it grows (5 s after the last step, 35 s at most); a text that does not move keeps the limit
export async function waitLoaded(page, ms) {
  const t0 = Date.now();
  let end = t0 + ms, last = null;
  const num = (t) => { const m = /\d[\d,.]*/.exec(t || ''); return m ? parseFloat(m[0].replace(/,/g, '')) : null; };
  while (Date.now() < end) {
    const t = await page.evaluate(loadingInPage).catch(() => '');
    if (!t) return;
    if (last !== null && num(t) !== null && num(last) !== null && num(t) > num(last)) end = Math.min(t0 + Math.max(ms, 35000), Math.max(end, Date.now() + 5000));
    last = t;
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function renderedSnapshot(session, url, fresh, held, check) {
  // 0.5.33: a page rendered less than 10 minutes ago is reused, without a second load and wait (a page drawn late paid its
  // wait at every read); fresh:true renders it again
  if (fresh) session.policy.fresh(url);
  else {
    const c = await cacheGet(session, 'rendered|' + url, url);
    // 0.5.34: a check is settled only by a copy that was itself watched for late texts
    if (c && (!check || c.watched)) { session.stats.cacheHits++; return { ...c, reused: Math.max(0, Math.round((Date.now() - c.at) / 1000)) }; }
  }
  const p = await session.loadReadPage(url, !!fresh, { getOnly: !!check, watch: !check && !!held?.watch, held });
  let open = false;
  try {
    // a page that was kept from sending what it needs would stay at "Loading…"
    await waitLoaded(p, check && await tried(p, '__cbNeeds') ? 300 : 25000);
    const snap = await renderedCopy(session, p, url, check);
    // 0.5.34: a page whose code reads text(css) stays open until its copy has been read (readCopy, letGo): it may still have to show a text. Its slot
    // goes back at once, like the lab tab's, so pages waiting to be read never keep others from loading
    // and from here on it is only looked at: it sends nothing and stays at its address (a page that cannot be held so is closed)
    if (held?.watch && !held.done && await session.holdPage(p)) {
      snap.live = { page: p, url, at: Date.now() };
      held.live.add(p);
      session.releaseSlot(p);
      open = true;
    }
    return snap;
  } finally {
    if (!open) await session.bgClose(p);
  }
}

// did a page that only reads try to send something (flag set by readerPage in one of its frames)? It was not sent
const tried = async (p, flag) => (await Promise.all(p.frames().map((f) => within(f.evaluate((k) => !!window[k], flag), 3000).catch(() => false)))).some(Boolean);

// from: the address of the earlier copy of the same page; a page that has moved on since (pushState) is not copied: null
async function renderedCopy(session, p, url, check, from) {
  const snap = await within(p.evaluate(snapshotInPage, { mark: true, status: true }), 15000, 'copy timeout');
  if (from && place(snap.url) !== place(from)) return null;
  snap.kind = 'rendered';
  const v = await session.policy.verdict(p);
  // a copy taken while the page was kept from sending its own form is not one a normal read would have
  const kept = !!check && (session.guards.get(p)?.stopped || (await Promise.all(p.frames().map((f) => f.evaluate(() => !!window.__cbHeldForm).catch(() => true)))).some(Boolean));
  if (kept) snap.formHeld = true;
  if (check && (session.guards.get(p)?.held || await tried(p, '__cbHeldSend'))) { snap.sendHeld = true; snap.needs = await tried(p, '__cbNeeds'); }
  if (v.ok && !kept && !snap.sendHeld) cachePut(session, 'rendered|' + url, snap, v.stamp);
  return snap;
}

// an address without its #anchor (#/route and #!route are addresses of their own)
const place = (u) => String(u || '').replace(/#(?![/!]).*$/, '');

async function letGo(session, held, snap) {
  const p = snap?.live?.page;
  if (p && held.live.delete(p)) await session.bgClose(p);
}

// 0.5.34: a text that is hidden when the page has settled may be shown a moment later (a price drawn by a timer).
// Which of the elements matched by these selectors show a text now: their positions, so one that appears while another goes is a change.
// null = the page cannot say (closed, moving to another address).
// Looks where the copy looks: also in open shadow roots and in the frames of the same origin.
const showing = (p, selectors) => within(p.evaluate((list) => {
  const roots = [];
  const add = (root, depth) => {
    roots.push(root);
    if (depth < 8) for (const e of root.querySelectorAll('*')) {
      if (e.shadowRoot) add(e.shadowRoot, depth + 1);
      else if (/^i?frame$/i.test(e.localName)) { let d = null; try { d = e.contentDocument; } catch {} if (d) add(d, depth + 1); }
    }
  };
  add(document, 0);
  return list.map((c) => {
    try {
      // no whole match in any of them: the selector enters one from outside ("#host .price"), so everything in there counts
      const across = roots.length > 1 && !roots.some((root) => root.querySelector(c));
      return roots.slice(across ? 1 : 0).map((root) => [...root.querySelectorAll(across ? '*' : c)].map((e, i) => (/\S/.test(e.textContent) && e.checkVisibility({ visibilityProperty: true }) && /\S/.test(e.innerText ?? e.textContent) ? i : '')).join()).join('/');
    } catch { return ''; }
  }).join('|');
}, selectors.map((c) => c.replace(/:(?:contains|has-text)\((?:"[^"]*"|'[^']*'|[^)]*)\)/g, '').trim() || '*')), 4000).catch(() => null);

// Is every text these selectors leave hidden inside a closed <details>? It waits for a person, not for time.
const shut = (p, selectors) => within(p.evaluate((list) => list.every((c) => {
  try {
    const off = [...document.querySelectorAll(c)].filter((e) => /\S/.test(e.textContent) && !e.checkVisibility({ visibilityProperty: true }));
    return off.length > 0 && off.every((e) => { const d = e.closest('details:not([open])'); return d && !(e.closest('summary')?.parentElement === d); });
  } catch { return false; }
}), selectors), 4000).catch(() => false);

// Waits until the page shows other elements than `before`, then a moment more for the ones that come together (cards one by one).
async function changes(p, selectors, before, until) {
  const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
  while (Date.now() < until) {
    await nap(Math.min(120, Math.max(1, until - Date.now())));
    let now = await showing(p, selectors);
    if (now === null) return false;
    if (now === before) continue;
    const stop = Math.min(until, Date.now() + 900);
    for (let since = Date.now(); Date.now() < stop && Date.now() - since < 240;) {
      await nap(80);
      const next = await showing(p, selectors);
      if (next === null) return false;
      if (next !== now) { now = next; since = Date.now(); }
    }
    return true;
  }
  return false;
}

// Runs the code on a copy. If a text(css) found only text that is not displayed and the page is open (the live tab, or a page opened for a
// check), the page gets LATE_MS from the moment it was copied to show it. The code always runs on a whole new copy of the same tab: no request, no action, no mix.
// expect: selectors that a check hopes to find; the page gets 1.2 s to draw them. true = the ones that this copy does not have at all.
async function readCopy(session, lab, held, snap, url, code, first, pace, expect) {
  const run = (x) => runInLab(lab, x, code).catch((e) => ({ error: short(e) }));
  let r = first || await run(snap), taken = snap.live?.at ?? 0; // taken: when the copy that answers was made
  if (expect === true) expect = r.error || r.full ? [] : [...(r.absent?.keys() || [])].filter((css) => !r.shown?.has(css));
  if (!expect?.length) expect = undefined;
  const covered = () => (r.hidden || []).filter((h) => h.kind === 'd').map((h) => h.css);
  const hiddenNow = () => [...new Set([...covered(), ...(r.error ? [] : (expect || []).filter((css) => !r.shown?.has(css)))])];
  const tab = snap.kind === 'tab', page = code == null || snap.status ? null : tab ? session.page : snap.live?.page;
  if (page && hiddenNow().length) {
    const start = Date.now(), closed = !covered().length || await shut(page, covered());
    // the open tab: from its last change (its load, a click, a script), so a tab that has been still for a while is not waited for
    // (changes inside shadow roots and frames are not recorded: for a text hidden in one of them the time starts now)
    const still = !tab || r.nested ? 0 : await page.evaluate(() => performance.now() - Math.max(performance.getEntriesByType('navigation')[0]?.loadEventEnd || 0, window.__cbMut || 0)).catch(() => 0);
    const at = tab ? start - still : snap.live?.at ?? start;
    // a page that waited for its turn has had that time already; the waits of a call have a limit together, so no page is lost to them
    // the parts of one page behave alike: after two waits the time is the one they needed (never less than 1 s)
    // a closed <details> waits for a person: a script that opens it on load is given 1.2 s
    const limit = closed ? 1200 : !pace || pace.n < 2 ? LATE_MS : Math.max(1000, Math.min(LATE_MS, pace.late * 1.6 + 300));
    const until = Math.min(at + limit, start + held.wait, held.start + WAIT_END, held.end);
    let css = hiddenNow(), idle = start, last = false; // idle: since when nothing has appeared
    for (let k = 0; k < 25; k++) {
      // what is shown is noted before the copy: a text that appears in between is in the copy, one that appears later is a change
      const before = await showing(page, css);
      const next = before === null ? null : await (tab ? tabSnapshot(session) : renderedCopy(session, page, url, true, snap.url)).catch(() => null);
      if (!next || place(next.url) !== place(snap.url)) break;
      const x = await run(next);
      if (x.error && !r.error) break;
      snap = Object.assign(next, { live: snap.live, covered: snap.covered });
      r = x;
      taken = Date.now();
      const left = hiddenNow();
      if (!left.length) break;
      if (left.some((c) => !css.includes(c))) { css = [...new Set([...css, ...left])]; if (Date.now() < until) continue; break; }
      if (last) break;
      if (!(await changes(page, css, before, until))) {
        // a selector may cross the border of a shadow root or of a frame ("#host .price"): only a new copy can tell
        if (!r.nested) break;
        last = true;
        continue;
      }
      idle = Date.now();
    }
    // only the time spent for nothing counts
    if (hiddenNow().length) held.wait -= Date.now() - idle;
    if (pace) { pace.n++; if (idle > start) pace.late = Math.max(pace.late, idle - at); }
    // not given the whole time: what is hidden here is said, also if another state has shown the same
    if (covered().length && !closed && Date.now() - at < LATE_MS - 150) r.rushed = true;
    if (expect && !covered().length && hiddenNow().length && Date.now() - at < 1050) r.unwaited = true;
    // kept for the next reads as a copy that settles hidden texts too
    const kept = tab ? null : session.labCache?.get('rendered|' + url);
    if (kept?.html === snap.html && Date.now() - at >= LATE_MS - 150) kept.watched = true;
  }
  // a field drawn by a script may be corrected right after (a price, then the one with the discount): a page opened to look for it is read 1.2 s
  // after its copy, also when the field came sooner
  if (page && expect && !r.error && expect.some((css) => r.shown?.has(css)) && taken < (snap.live?.at ?? 0) + 1150 && Date.now() < held.end) {
    await new Promise((ok) => setTimeout(ok, Math.max(0, (snap.live?.at ?? 0) + 1200 - Date.now())));
    const next = await renderedCopy(session, page, url, true, snap.url).catch(() => null);
    const x = next && place(next.url) === place(snap.url) ? await run(next) : null;
    if (x && !x.error && [...r.shown.keys()].every((css) => x.shown?.has(css))) { snap = Object.assign(next, { live: snap.live, covered: snap.covered }); r = x; }
  }
  await letGo(session, held, snap);
  return { snap, r };
}

// does b have all that a has? For two runs of the same code (the outline: the same lines)
const covers = (a, b) => !b.error && (a.outline === undefined ? agrees(a.value, b.value) : String(a.outline).split('\n').every((l) => String(b.outline).split('\n').includes(l)));

// 0.6.0: the address of the open tab, read again because the tab may not answer for it (no-store, private, fresh:true). The same code runs on a copy of the tab
// too, only to know what to wait for: if the page does not give yet what the tab gives, it gets the time that the tab took (timeAsTab). Nothing that
// the tab gave is returned; what the page still does not give is said (snap.gap).
async function readAgain(session, lab, held, snap, url, code, fresh, expect) {
  const run = (x) => runInLab(lab, x, code).catch((e) => ({ error: short(e) }));
  const page = snap.live?.page, t0 = Date.now();
  const time = page ? await session.timeAsTab(page) : { ms: 0, whole: false };
  const tab = () => (session.atTab(url) ? tabSnapshot(session, 0).then(run).catch(() => null) : null);
  let r = await run(snap), want = await tab(), first = null, gap = false;
  while (want && !want.error && !covers(want, r)) {
    const key = JSON.stringify(want.value ?? want.outline ?? null);
    first ??= key;
    // a tab that never stands still (a clock) is not run after
    const left = Math.min(t0 + Math.min(time.ms, key === first ? 3000 : 1200), held.end) - Date.now();
    if (!page || left <= 0) { gap = !fresh || !time.whole; break; }
    await new Promise((ok) => setTimeout(ok, Math.min(150, left)));
    const next = await renderedCopy(session, page, url, true, snap.url).catch(() => null);
    if (!next) { gap = true; break; }
    snap = Object.assign(next, { live: snap.live, covered: snap.covered });
    r = await run(snap);
    if (!covers(want, r)) want = await tab();
  }
  const out = await readCopy(session, lab, held, snap, url, code, r, undefined, expect);
  if (gap && !covers(want, out.r)) out.snap.gap = true;
  return out;
}

async function tabSnapshot(session, quiet = 150) {
  const tab = session.page;
  if (tab && !tab.isClosed() && /^chrome-error:/.test(tab.url()))
    throw new Error('The tab shows a browser error page (the last navigation failed): pass url, or browse_do {"steps":[{"back":true}]}');
  if (!tab || tab.isClosed() || !/^https?:/.test(tab.url())) throw new Error('No page open: pass url (or urls), or browse_open first');
  if (!session.allowedUrl(tab.url())) throw new Error('This page is outside the allowed domains');
  const ch = await session.challenge(tab);
  if (ch?.block) throw new Error('The page asks for a verification: the user must solve it in the browser');
  // let pending network work finish, like a normal read of the tab
  if (quiet) await session.settle(tab, 2500, quiet).catch(() => {});
  await waitLoaded(tab, 12000);
  const snap = await within(tab.evaluate(snapshotInPage, { mark: true, status: true }), 15000, 'copy timeout');
  snap.kind = 'tab';
  return snap;
}

let runs = 0;
async function runInLab(lab, snap, code, bare) {
  await within(lab.setContent(snap.html, { waitUntil: 'domcontentloaded', timeout: 15000 }), 20000, 'copy load timeout');
  if (code == null) return { outline: await lab.evaluate(outlineInPage, 2400) };
  let raw, seen, tally, nested, same, parts;
  const id = ++runs;
  try {
    try {
      [raw, seen, tally, nested, same, parts] = await within(lab.evaluate(wrapCode(code, snap.url, true, id, snap.dupes, bare)), 15000, 'js over 15 s');
    } catch (e) {
      if (!/SyntaxError/.test(String(e?.message))) throw e;
      [raw, seen, tally, nested, same, parts] = await within(lab.evaluate(wrapCode(code, snap.url, false, id, snap.dupes, bare)), 15000, 'js over 15 s');
    }
  } catch (e) {
    // code that fails on an empty text (text(css).match(…)[1]) still says which selectors were hidden
    const kept = await within(lab.evaluate((n) => (globalThis.__cbSeen?.id === n ? [[...globalThis.__cbSeen.m, ...(globalThis.__cbSeen.full ? [['!', 1]] : [])], globalThis.__cbSeen.t, !!globalThis.__cbSeen.nested] : []), id), 1000, '').catch(() => []);
    return { error: short(e), ...readOf(...kept) };
  }
  if (raw === '__cb_undefined__') return { undef: true, value: null, ...readOf(seen, tally, nested), parts };
  return { value: raw == null ? null : JSON.parse(raw), ...readOf(seen, tally, nested), same: same || {}, parts };
}

// [["d.price", 3], ["a.sale", 1]] → hidden: [{ css: '.price', kind: 'd', n: 3 }] (null when no text(css) found only hidden text) and
// shown / absent: how many times each selector gave a shown text / matched nothing or only empty elements; full: too many selectors
// to say what is missing; texts: the fingerprints of the texts shown and of the ones hidden
// (for which selector), each with its place among the equal ones, since two tabs may hold the same text
// nested: one of the hidden texts is inside an open shadow root or a frame
function readOf(seen, tally, nested = false) {
  const hidden = [], absent = new Map(), shown = new Map();
  let full = false;
  for (const [k, n] of seen || []) {
    const css = k.slice(1);
    if (k === '!') full = true;
    else if (k[0] === 'a') absent.set(css, n);
    else if (k[0] === 's') shown.set(css, n);
    else hidden.push({ kind: k[0], css, n });
  }
  const texts = { shown: new Set(), hidden: new Map() };
  for (const [k, h, css] of tally || []) if (k === 's') texts.shown.add(h); else texts.hidden.set(h, css);
  return { hidden: hidden.length ? hidden : null, absent, shown, full, texts, nested };
}
// the selectors of the hidden texts of a state that none of these states has shown
const unread = (x, all) => [...x.texts?.hidden || []].filter(([h]) => !all.some((y) => y.texts?.shown.has(h))).map(([, css]) => css);
// a static copy settles visibility only when the page has nothing left to run or apply (a frame with the text in it always has); so does a
// rendered one, whose page is watched for a late text, but for one kept from an earlier read that may have been taken too soon
const unsettled = (r) => !!(r.hidden && ((r.snap?.kind === 'static' && (r.snap.scripts || r.snap.late || (r.snap.frames && r.nested))) ||
  (r.snap?.kind === 'rendered' && r.snap.reused !== undefined && !r.snap.watched && !r.snap.status && r.hidden.some((h) => h.kind === 'd'))));
// The states of one tab (click, scroll). Did the code fail only because a text was still hidden (a panel before its click)? It runs once
// more on the same copy with hidden text readable: if it fails there too, the error has another cause and stands, as for any
// other state. r.would = what the state would have given; it is only compared, never returned.
async function onlyHidden(lab, r, code) {
  if (!r.error || !r.hidden || /js over 15 s|timeout/i.test(r.error)) return false;
  const bare = await runInLab(lab, r.snap, code, true).catch((e) => ({ error: short(e) }));
  if (bare.error) return false;
  r.would = { value: bare.value };
  return true;
}
// such a state is left out only when the other states already gave all of it; otherwise its error stays in the answer
function leaveUnread(results) {
  const read = results.filter((r) => !r.error).map((r) => r.value), key = (x) => JSON.stringify(x);
  const items = new Set(read.flatMap((v) => (Array.isArray(v) ? v.map(key) : []))), whole = new Set(read.map(key));
  const given = (v) => (Array.isArray(v) ? v.every((x) => items.has(key(x))) : whole.has(key(v)));
  for (let i = results.length; i--;) if (results[i].error && results[i].would && read.length && given(results[i].would.value)) results.splice(i, 1);
}

// 0.5.34: pages whose text(css) found only hidden text in a copy that cannot settle it are rendered and the code runs again there: one
// GET each, the first page of a site alone, then at most three at a time; never an action, and a form the page submits by itself is not sent.
// The answer of a page is the one of a single run, never a mix: the rendered one if it shows at least one of those texts, else the
// static one, with what the check found. The doubt of a page is not extended to its site. A page that cannot be checked stays in
// the answer and is marked: r.unverified = why.
async function verifyHidden(session, lab, results, code, { fresh, end, held }) {
  const todo = results.filter(unsettled), jobs = new Map(), stops = new Map(), answered = new Set();
  end = Math.min(end, Math.max(Date.now() + 10000, end - LAB_TIME + VERIFY_END));
  const site = (r) => { try { return new URL(r.url).origin; } catch { return ''; } };
  const job = (r) => {
    if (!jobs.has(r)) {
      const p = r.snap.failed ? Promise.reject(r.snap.failed) : renderedSnapshot(session, r.url, fresh, held, true);
      p.catch(() => {});
      jobs.set(r, p);
    }
    return jobs.get(r);
  };
  for (let i = 0; i < todo.length; i++) {
    const r = todo[i], left = end - Date.now(), stop = stops.get(site(r));
    // after a refusal no new request goes to that site; a page already asked for (two at most) is still used
    if (left < 1500 || (stop && !jobs.has(r))) { r.unverified = stop || 'time limit'; continue; }
    // the first page of a site alone: a site that refuses, or sends the page elsewhere, gets one more request and not three
    for (let j = i; j < Math.min(todo.length, i + 3); j++) if (j === i || (answered.has(site(todo[j])) && !stops.has(site(todo[j])))) job(todo[j]);
    try {
      const { snap, r: again } = await readCopy(session, lab, held, await within(job(r), Math.max(1000, i < todo.length - 1 ? Math.min(left, CHECK_ONE) : left), 'time limit'), r.url, code);
      r.render = again.error ? { error: again.error } : { empty: isEmpty(again.value) };
      if (again.error) r.unverified = 'the code failed on the rendered page: ' + again.error;
      else if (isEmpty(again.value) && !r.error && !isEmpty(r.value)) r.unverified = 'the rendered page gave nothing for this code';
      else {
        if (r.snap.kind === 'rendered' && place(snap.url) !== place(r.snap.url)) r.unverified = 'the page moved to another address';
        // a page that could not send what it wanted may lack data: its answer counts only if it agrees with all that was read before
        else if (!snap.sendHeld || r.error || agrees(r.value, again.value)) choose(r, again, snap);
        if (snap.formHeld && (r.hidden || r.gone?.length)) r.unverified = 'the page submits a form by itself on load, which was not sent';
      }
      if (snap.needs && (r.hidden || r.gone?.length)) r.unverified = 'the page asks for data with a request that sends (POST), which a check does not send (to get it: browse_open the page, then browse_read without url)';
    } catch (e) {
      r.unverified = short(e);
      r.render = { failed: r.unverified };
      // the site refuses, asks for a check or sends the page outside the allowed domains
      if (e?.refused || e?.outside || e?.challenge) stops.set(site(r), r.unverified);
    }
    answered.add(site(r));
  }
}

// 0.6.0: a text(css) that matched nothing at all in a static copy, whose scripts and frames have not run, may name something they draw: an empty
// text there would be a loss that nobody sees. Every such page is rendered once, only reading, and the code runs again; that answer counts if it
// shows the text and nothing read before is lost. The first page of a site alone, then three at a time; a page that could not be checked is named.
async function verifyAbsent(session, lab, results, code, { fresh, end, held }) {
  const site = (r) => { try { return new URL(r.url).origin; } catch { return ''; } }, answered = new Set(), stops = new Map(), jobs = [];
  const want = (r) => (!r.snap || r.error || r.full || r.render || r.snap.kind !== 'static' || r.snap.failed || !(r.snap.scripts || r.snap.frames) || isEmpty(r.value) || unsettled(r) ? []
    : [...(r.absent?.keys() || [])].filter((css) => !r.shown?.has(css)));
  const todo = results.filter((r) => want(r).length);
  end = Math.min(end, Math.max(Date.now() + 10000, end - LAB_TIME + VERIFY_END)); // as for hidden texts: many MCP clients give up after 60 s
  for (let i = 0; i < todo.length; i++) {
    const r = todo[i], css = want(r), left = end - Date.now(), stop = stops.get(site(r));
    if (left < 1500 || (stop && !jobs[i])) { r.undrawn = { css, why: stop || 'time limit' }; continue; }
    for (let j = i; j < Math.min(todo.length, i + 3); j++) if (!jobs[j] && (j === i || (answered.has(site(todo[j])) && !stops.has(site(todo[j]))))) (jobs[j] = renderedSnapshot(session, todo[j].url, fresh, held, true)).catch(() => {});
    try {
      const { snap, r: again } = await readCopy(session, lab, held, await within(jobs[i], Math.max(1000, Math.min(left, CHECK_ONE)), 'time limit'), r.url, code, undefined, undefined, css);
      answered.add(site(r));
      r.render = again.error ? { error: again.error } : { empty: isEmpty(again.value) };
      const drawn = again.error ? [] : css.filter((c) => again.shown?.has(c));
      if (!drawn.length) {
        if (again.error) r.undrawn = { css, why: 'the code failed on the rendered page: ' + again.error };
        else if (again.unwaited) r.undrawn = { css, why: 'no time left to wait for it' };
        else if (snap.needs) r.undrawn = { css, why: 'the page asks for data with a request that sends (POST), which a check does not send (to get it: browse_open the page, then browse_read without url)' };
        continue;
      }
      const none = !r.hidden;
      if (none) r.hidden = [];
      if (!snap.sendHeld || agrees(r.value, again.value)) choose(r, again, snap);
      if (none && r.hidden && !r.hidden.length) r.hidden = null;
      if (r.snap !== snap) r.undrawn = { css: drawn, why: '' };
    } catch (e) {
      answered.add(site(r));
      r.undrawn = { css, why: short(e) };
      // the site refuses, asks for a check or sends the page outside the allowed domains: nothing more is asked of it
      if (e?.refused || e?.outside || e?.challenge) stops.set(site(r), short(e));
    }
  }
}

// lists of the answer (the answer itself or its fields) that got shorter: ['"titles": 8 items instead of 24']
function shorter(before, after) {
  const sizes = (v) => (Array.isArray(v) ? [['', v.length]] : v && typeof v === 'object' ? Object.entries(v).filter(([, x]) => Array.isArray(x)).map(([k, x]) => [k, x.length]) : []);
  const now = new Map(sizes(after));
  return sizes(before).filter(([k, n]) => (now.get(k) ?? 0) < n).map(([k, n]) => (k ? JSON.stringify(k.slice(0, 40)) + ': ' : '') + (now.get(k) ?? 0) + ' items instead of ' + n);
}

// is all that a says also in b? (an empty value says nothing)
const agrees = (a, b) => (isEmpty(a) ? true : Array.isArray(a) ? Array.isArray(b) && b.length >= a.length && a.every((x, i) => agrees(x, b[i])) :
  typeof a === 'object' ? !!b && typeof b === 'object' && Object.keys(a).every((k) => agrees(a[k], b[k])) : a === b);

// Which run answers for a page read twice. Counted, since one selector can be read in many elements (a price in every card).
function choose(r, again, snap) {
  const n = (m, css) => m.get(css) || 0;
  const held = (x, css, kind) => x.hidden?.find((h) => h.css === css && h.kind === kind)?.n || 0;
  // hidden in the static copy and no longer there once rendered: the empty text is not an answer either
  const gone = r.hidden.filter(({ css }) => (n(again.absent, css) > n(r.absent, css) && !held(again, css, 'd')) ||
    // with too many selectors to record, one that left no trace cannot be told from one that was not read (text(a) || text(b))
    (again.full && !again.shown.has(css) && !held(again, css, 'd') && !held(again, css, 'v')));
  // settled, on positive evidence only (a page with fewer rows proves nothing): a text of that selector is shown now, or can be read
  // (hidden only by visibility), or one read as hidden by visibility turns out not to be displayed at all
  const settled = r.hidden.some(({ css, kind }) => n(again.shown, css) > n(r.shown, css) ||
    (kind === 'd' ? held(again, css, 'v') > held(r, css, 'v') : held(again, css, 'd') > held(r, css, 'd')));
  const known = !r.full && !again.full;
  // or the rendered page gives more texts than the static copy, and none less
  const more = known && [...again.shown.keys()].some((css) => !r.shown.has(css)) && [...r.shown].every(([css, k]) => n(again.shown, css) >= k);
  if (settled || more || r.error || isEmpty(r.value)) {
    const lost = known ? [...r.shown.keys()].filter((css) => !again.shown.has(css) && again.absent.has(css)) : [];
    const fewer = r.error ? [] : shorter(r.value, again.value);
    for (const k of ['error', 'undef']) delete r[k];
    Object.assign(r, again, { snap, gone, lost, fewer });
  } else Object.assign(r, { gone, hidden: r.hidden.filter((h) => !gone.includes(h)), status: snap.status }); // the other fields stay as read
}

function resolveTarget(session, raw, baseUrl) {
  let u;
  try { u = new URL(String(raw), baseUrl || undefined); } catch { throw new Error('Invalid URL: ' + String(raw).slice(0, 80) + (baseUrl ? '' : ' (relative links need an open page or a full URL)')); }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password) throw new Error('Only http(s) URLs without credentials');
  u.hash = '';
  if (UNSAFE.test(decodeURIComponent(u.pathname + u.search))) throw new Error('Not a reading link: ' + u.pathname.slice(0, 60));
  return session.checkUrl(u.href, { strip: true });
}

// What the states of one tab would have given with their hidden texts: only compared (joined), never returned.
async function filled(lab, results, code) {
  if (results.length < 2) return;
  for (const r of results.slice(0, 60)) {
    if (r.error || !r.hidden?.some((h) => h.kind === 'd')) continue;
    const bare = await runInLab(lab, r.snap, code, true).catch((e) => ({ error: short(e) }));
    if (!bare.error) r.full = bare.value;
  }
}

// The lists of the states of one tab, joined without duplicates. A row read while some of its texts were hidden is left out only if, with those
// texts, it is a row that another state has shown, or the same row that another state has read better. Code that sorts or filters by a hidden
// text gives its rows in another order then: if one of them does not say what was read in its place, nothing is left out.
// paged: every state is another page of a list. A row that is there again after a page without it is another item with the same values
// (two products with one name and price), and so are two equal rows of one page: they are kept. The same page met twice counts once.
const pagesOf = (click) => { const l = labelsOf(click); return click !== undefined && (!l || l.every((x) => /^\d{1,4}$/.test(x))); };
// key: which list of the answer this is. Two equal rows of one state are one item only if they come from elements one inside the other (r.same);
// equal values alone never prove it. When where they come from is not known and every row comes the same number of times, that is said (meta.times).
function joined(ok, of, paged, key = '', meta = {}) {
  if (paged && !ok.some((r) => r.full && typeof r.full === 'object')) {
    ok = ok.map((r) => { const drop = new Set(r.same?.[key] || []); return { value: of(r.value).filter((_, n) => !drop.has(n)) }; });
    of = (v) => v;
    const lists = ok.map((r) => r.value.map((x) => JSON.stringify(x))), whole = new Set(), out = [], gcd = (a, b) => (b ? gcd(b, a % b) : a);
    const times = lists.flatMap((l) => { const m = new Map(); for (const k of l) m.set(k, (m.get(k) || 0) + 1); return [...m.values()]; }).reduce(gcd, 0);
    if (times > 1) meta.times = times;
    let was = new Map();
    lists.forEach((l, i) => {
      const id = l.join('\n');
      if (l.length && whole.has(id)) return;
      whole.add(id);
      const now = new Map();
      for (const k of l) now.set(k, (now.get(k) || 0) + 1);
      // still there: most of the rows stayed (a list that grows), or a row that every page has; else the page was replaced
      const kept = [...now].reduce((n, [k, c]) => n + Math.min(c, was.get(k) || 0), 0), size = [...was.values()].reduce((n, c) => n + c, 0);
      const grows = lists.length < 3 || kept * 2 >= Math.min(size, l.length), left = new Map([...was].filter(([k]) => grows || lists.every((x) => x.includes(k))));
      l.forEach((k, j) => { const n = left.get(k) || 0; if (n) { left.set(k, n - 1); meta.still = (meta.still || 0) + 1; } else out.push(of(ok[i].value)[j]); });
      was = now;
    });
    return out;
  }
  const rows = ok.flatMap((r) => {
    const l = of(r.value), f = r.full === undefined || r.full === null ? null : of(r.full), same = Array.isArray(f) && f.length === l.length && l.every((x, i) => agrees(x, f[i]));
    return l.map((x, i) => { const k = JSON.stringify(x); return { x, k, w: same ? JSON.stringify(f[i]) : k }; });
  });
  const shown = new Set(rows.map((q) => q.k)), alike = new Map(), seen = new Set(), out = [];
  for (const q of rows) if (q.w !== q.k) { if (!alike.has(q.w)) alike.set(q.w, []); alike.get(q.w).push(q); }
  for (const q of rows) {
    if (seen.has(q.k) || (q.w !== q.k && (shown.has(q.w) || alike.get(q.w).some((y) => y.k !== q.k && agrees(q.x, y.x) && !agrees(y.x, q.x))))) continue;
    seen.add(q.k);
    out.push(q.x);
  }
  return out;
}

function render(results, meta) {
  const ok = results.filter((r) => !r.error);
  const allArrays = ok.length && ok.every((r) => Array.isArray(r.value));
  let value;
  const plain = (v) => v && typeof v === 'object' && !Array.isArray(v);
  const keys = (v) => Object.keys(v).sort().join('|');
  let merged = '';
  if (results.length === 1 && !results[0].error) value = results[0].value;
  else if (allArrays) {
    value = meta.dedupe ? joined(ok, (v) => v, meta.paged, '', meta) : ok.flatMap((r) => r.value);
  }
  // 0.5.32 (d6): states of one tab returning objects with the same keys ({count, items:[…]}) are merged
  else if (meta.dedupe && ok.length === results.length && ok.every((r) => plain(r.value)) && ok.every((r) => keys(r.value) === keys(ok[0].value)) &&
    Object.keys(ok[0].value).some((k) => ok.every((r) => Array.isArray(r.value[k])))) {
    value = {};
    // Valori diversi da stato a stato (conteggi calcolati su un solo stato) contraddirebbero gli array uniti:
    // li nomino nella nota, così il modello conta gli array invece di fidarsi dell'ultimo stato.
    const differ = [];
    for (const k of Object.keys(ok[0].value)) {
      if (ok.every((r) => Array.isArray(r.value[k]))) {
        value[k] = joined(ok, (v) => v?.[k], meta.paged, k, meta);
      } else {
        value[k] = ok[ok.length - 1].value[k];
        if (new Set(ok.map((r) => JSON.stringify(r.value[k]))).size > 1) differ.push(k);
      }
    }
    merged = '\n[' + ok.length + ' states merged: arrays joined without duplicates, other values from the last state' +
      (differ.length ? '; ' + differ.slice(0, 6).join(', ') + ' differ between states and describe the last state only: count the joined arrays instead' : '') + ']';
  }
  else {
    const origin = (() => { try { return new URL(results[0].url).origin; } catch { return ''; } })();
    const rel = (x) => { try { const v = new URL(x); return v.origin === origin ? v.pathname + v.search : x; } catch { return x; } };
    // 0.5.32: states of one tab (click/scroll) are labeled by the action, not by the (same) URL
    const where = (r, i) => (meta.dedupe ? { state: r.state || 'initial' } : { url: rel(r.url) });
    value = results.map((r, i) => (r.error ? { ...where(r, i), error: r.error } : { ...where(r, i), result: r.value }));
  }
  if (meta.still) merged += '\n[' + meta.still + ' row' + (meta.still > 1 ? 's' : '') + ' equal to rows of the page before counted once, as rows still there]';
  const inner = meta.dedupe ? 0 : ok.reduce((n, r) => n + Object.values(r.same || {}).reduce((m, l) => m + l.length, 0), 0);
  if (inner) merged += '\n[' + inner + ' row' + (inner > 1 ? 's come' : ' comes') + ' from an element inside another one that the selector takes too: the same item twice]';
  if (meta.times) merged += '\n[every row comes ' + meta.times + ' times: either the items really are repeated, or the selector takes each of them more than once; the equal rows of a page are kept, check the count on the page]';
  let json = JSON.stringify(value);
  let note = '';
  const cap = Math.min(LAB_MAX_CHARS, meta.max || LAB_MAX_CHARS);
  if (json.length > cap) {
    if (Array.isArray(value)) {
      let used = 2, n = 0;
      for (const item of value) {
        const s = JSON.stringify(item).length + 1;
        if (used + s > cap) break;
        used += s; n++;
      }
      note = `\n[first ${n} of ${value.length} items (${json.length} chars): return fewer fields, filter in the code, or .slice(${n})]`;
      json = JSON.stringify(value.slice(0, n));
    } else {
      note = `\n[clipped at ${cap} of ${json.length} chars: return less]`;
      json = json.slice(0, cap);
    }
  }
  const count = Array.isArray(value) ? ` · ${value.length} items` : '';
  const errors = results.filter((r) => r.error);
  const status = [...new Set(results.map((r) => r.snap?.status).filter(Boolean))];
  const head = `[js · ${meta.source}${count}${status.length ? ' · page shows "' + status[0] + '"' : ''}${meta.ignored?.length ? ' · ignored: ' + meta.ignored.join(', ') : ''}]`;
  const errs = errors.length && !(results.length === 1) ? '\n' + errors.length + ' page(s) failed: ' + errors.slice(0, 3).map((r) => r.url + ' → ' + r.error).join(' | ') : '';
  return head + '\n' + (meta.notice ? meta.notice + '\n' : '') + json + note + merged + errs + (meta.tail || '');
}

// new code on the states already collected with click or scroll: no request and no move
async function onKept(session, o, code, kept, ignored) {
  const lab = await labPage(session);
  try {
    const results = [];
    for (const st of kept.states) {
      const r = await runInLab(lab, st.snap, code).catch((e) => ({ error: short(e) }));
      results.push({ url: st.snap.url, snap: st.snap, state: st.state, ...r });
      if (r.error && !(await onlyHidden(lab, results.at(-1), code))) break;
    }
    leaveUnread(results);
    await filled(lab, results, code);
    const ago = Math.round((Date.now() - kept.at) / 1000);
    return await finish(session, lab, results, { source: 'tab ' + results[0].url + ' · ' + kept.states.length + ' states ' + kept.what + ' ' + ago + ' s ago, reused (fresh:true to ' + (o.scroll ? 'scroll' : 'click') + ' again)', max: o.max, outline: false, ignored, stopped: kept.stopped, dedupe: kept.states.length > 1, seq: !!labelsOf(o.click), paged: pagesOf(o.click), codeClicks: false, codeScrolls: false, codeWaits: CODE_WAIT.test(code || ''), code });
  } finally {
    await session.bgClose(lab);
  }
}

export async function readWithCode(session, o) {
  // 0.5.32: outline describes the whole page; selector/find/table given with it are ignored (said in the header), not an error
  const ignored = o.mode === 'outline' ? ['selector', 'find', 'table', 'query'].filter((k) => o[k] !== undefined) : [];
  const extra = Object.keys(o).filter((k) => o[k] !== undefined && !ALLOWED.has(k) && !ignored.includes(k));
  const outline = o.mode === 'outline';
  if (o.mode !== undefined && !['outline', 'text'].includes(o.mode)) extra.unshift('mode:"' + o.mode + '"');
  // with js they have nothing to do: the code already chooses what to return. Said in the header, not an error
  if (extra.length) { ignored.push(...extra); o = Object.fromEntries(Object.entries(o).filter(([k]) => ALLOWED.has(k))); if (!outline) delete o.mode; }
  const code = outline ? null : o.js;
  if (!outline && (typeof code !== 'string' || !code.trim())) throw new Error('js must be JavaScript that returns JSON, e.g. return $$(".item").map(e=>text(e))');
  if (code && code.length > LAB_MAX_CODE) throw new Error('js longer than ' + LAB_MAX_CODE + ' characters');
  if (o.urls !== undefined && (o.url !== undefined || o.next !== undefined)) throw new Error('Use either urls or url (+ next + pages)');
  if (o.urls !== undefined && (!Array.isArray(o.urls) || !o.urls.length || o.urls.length > LAB_MAX_PAGES)) throw new Error('urls: 1–' + LAB_MAX_PAGES + ' URLs');
  // 0.5.32 (d2): next without url on the open tab (a pager reached after a search): its link is followed in the tab. 0.6.0: a link only, never a button
  if (o.next !== undefined && !o.url && o.urls === undefined && o.click === undefined && o.scroll === undefined && typeof o.next === 'string' && o.next.trim() && o.next.length <= 200 &&
      session.page && !session.page.isClosed() && /^https?:/.test(session.page.url())) {
    o = { ...o, click: o.next, next: undefined, links: true };
  }
  if (o.next !== undefined && (!o.url || typeof o.next !== 'string' || !o.next.trim() || o.next.length > 256)) throw new Error('next needs url and a link text or CSS selector');
  const pages = o.pages ?? (o.next ? LAB_MAX_PAGES : 1);
  if (!Number.isInteger(pages) || pages < 1 || pages > LAB_MAX_PAGES) throw new Error('pages: 1–' + LAB_MAX_PAGES);
  // 0.5.32: max below 200 (small models read it as a number of items) is ignored and said in the header, not an error
  if (o.max !== undefined && (!Number.isInteger(o.max) || o.max < 200)) { ignored.push('max ' + JSON.stringify(o.max).slice(0, 12) + ' (characters, at least 200)'); o = { ...o, max: undefined }; }
  if ((o.click !== undefined || o.scroll !== undefined) && (o.urls !== undefined || o.next !== undefined || o.follow !== undefined || outline || (o.click !== undefined && o.scroll !== undefined) ||
      (o.click !== undefined && (typeof o.click !== 'string' || !o.click.trim() || o.click.length > 200))))
    throw new Error('click (a button or link text, e.g. "Next") or scroll:true work on one page (url, or the open tab): not with urls, next, follow or outline, not both');
  if (o.follow !== undefined && (typeof o.follow !== 'string' || !o.follow.trim() || !o.url || o.urls !== undefined || o.next !== undefined || outline))
    throw new Error('follow needs url (the page with the links) and a CSS selector of the links, or code returning their URLs; not with urls, next or outline');
  if ((o.click !== undefined || o.scroll) && !session.cfg.readClick)
    throw new Error((session.cfg.mode === 'launch' ? 'click and scroll of browse_read are off (CB_READ_CLICK=0)' : 'click and scroll of browse_read are off on your own Chrome (they act on the tab you see)') + ': use browse_do steps, e.g. {"steps":[{"click":"Next"},{"read":true}]}, or set CB_READ_CLICK=1');
  // 0.5.33: a label that names an action is refused before the page is opened
  if (o.click !== undefined && typeof o.click === 'string' && o.click.split('|').some((x) => UNSAFE.test(x) || actionWord(x, false)))
    throw new Error('click "' + o.click.slice(0, 60) + '" refused: browse_read clicks only paging buttons, tabs and "more" buttons; actions with effects (buy, delete, like, send, log out…) go through browse_do');
  session.stats.observations++;
  let tabUrl = session.page && !session.page.isClosed() && /^https?:/.test(session.page.url()) ? session.page.url() : null;
  // 0.5.32: url + click/scroll = open the url in the tab (as browse_open), then click or scroll it; a CAPTCHA, a block or an
  // HTTP error stops here, before any click or scroll
  let collectKey = null, asIs = '';
  if ((o.click !== undefined || o.scroll) && o.url !== undefined) {
    // (d2) opened even when the tab is already there: a tab scrolled or clicked before would hide the first items
    const target = resolveTarget(session, o.url, tabUrl);
    // 0.5.32 (d6): the same url with the same scroll or click, collected less than 10 minutes ago: the new code runs on the
    // states already collected, without opening and scrolling the page again (fresh:true does it again)
    collectKey = target + '|' + (o.scroll ? 'scroll' : 'click:' + o.click);
    const kept = session.labCollect;
    if (o.fresh) session.policy.fresh(target);
    if (!o.fresh && !outline && kept && kept.key === collectKey && Date.now() - kept.at < 600000 && await session.policy.valid(kept.stamp, target)) {
      return await onKept(session, o, code, kept, ignored);
    }
    const acted = session.actedOn(target);
    if (acted && !o.fresh && session.typedOn(target) && await session.tabServes(target, false)) {
      // the caller has filled in this page (a search, a filter): opening the address again would undo it
      o = { ...o, url: undefined };
      asIs = '[the tab as it is now, with what you entered in it; fresh:true opens the address again]';
    }
    if (acted && !asIs) asIs = '[the address was opened again: what had been entered or clicked in the tab is gone; omit url to work on the tab as it is]';
    const view = o.url === undefined ? '' : String(await session.open(target, { rows: false, fresh: !!o.fresh }));
    const bad = view.split('\n').find((l) => /^(HTTP [45]\d\d\b|CAPTCHA|CHALLENGE|VERIFICA)/.test(l));
    if (bad) throw new Error('opening ' + target + ': ' + bad + ' (no click or scroll done)');
    tabUrl = session.page && !session.page.isClosed() ? session.page.url() : tabUrl;
    o = { ...o, url: undefined };
  }
  // the same click or scroll again on the open tab, still as the last collection left it: the new code runs on the states collected then
  // (clicking on from the last page would give nothing); only for a document that may be reused, never after an action on the tab
  if (!outline && o.url === undefined && !collectKey && (o.click !== undefined || o.scroll) && tabUrl) {
    collectKey = tabUrl + '|' + (o.scroll ? 'scroll' : 'click:' + o.click) + '|tab';
    const kept = session.labCollect;
    if (kept && kept.page === session.page && kept.what === (o.scroll ? 'scrolled' : 'clicked') && kept.click === (o.click ?? '') && Date.now() - kept.at < 600000 && !o.fresh &&
        kept.states.length > 1 && kept.mut === await session.page.evaluate(() => window.__cbMut || 0).catch(() => -1) && kept.sig === await session.page.evaluate(pageSig).catch(() => null) &&
        await session.policy.valid(kept.stamp, tabUrl)) return await onKept(session, o, code, kept, ignored);
  }
  const end = Date.now() + LAB_TIME;
  const lab = await labPage(session);
  // the background pages of this call: loading (pages) or waiting to be read (live); wait: time left for texts that appear late
  const held = { pages: new Set(), live: new Set(), done: false, wait: LATE_ALL, start: Date.now(), end, watch: !outline && /\btext\s*\(/.test(String(code || '') + String(o.follow || '')) };
  // the one address asked for is that of the open tab, and the tab may not answer for it
  const again = o.url !== undefined && o.urls === undefined && await (async () => { const u = resolveTarget(session, o.url, tabUrl); return session.atTab(u) && !(await session.tabServes(u, o.fresh)) ? u : null; })().catch(() => null);
  if (again) held.watch = true;
  let followed = '', links = null, off = null;
  try {
    // 0.5.32: follow = the links of one page, chosen by a CSS selector or by code, then js on each linked page
    if (o.follow !== undefined) {
      const baseUrl = resolveTarget(session, o.url, tabUrl);
      let base = await session.tabServes(baseUrl, o.fresh) ? await tabSnapshot(session) : await (baseUrl === again ? renderedSnapshot : staticSnapshot)(session, baseUrl, o.fresh, held).catch((e) => (e?.refused || e?.outside || e?.redirect ? Promise.reject(e) : renderedSnapshot(session, baseUrl, o.fresh, held)));
      if (base.kind === 'static' && (base.status || base.frames || (base.scripts && thinOutline((await runInLab(lab, base, null).catch(() => ({}))).outline))))
        base = await renderedSnapshot(session, baseUrl, o.fresh, held).catch(() => base);
      // 0.5.32 (d5): an expression ($$('a').filter(…).map(…)) is code too, returned as it is
      const isCode = /\breturn\b/.test(o.follow) || /\$\$?\(|=>|\.(?:map|filter)\s*\(|\bdocument\./.test(o.follow);
      const pick = isCode ? (/\breturn\b/.test(o.follow) ? o.follow : 'return (' + o.follow + '\n)') : 'return $$(' + JSON.stringify(o.follow) + ').filter(visible).map(e=>(e.matches("a[href]")?e:e.querySelector("a[href]")||e.closest("a[href]"))).filter(Boolean).map(a=>a.getAttribute("href"))';
      const first = await (baseUrl === again && base.kind === 'rendered' ? readAgain(session, lab, held, base, baseUrl, pick, o.fresh) : readCopy(session, lab, held, base, baseUrl, pick));
      base = first.snap;
      let r = { url: baseUrl, snap: base, ...first.r };
      if (unsettled(r)) { await verifyHidden(session, lab, [r], pick, { fresh: o.fresh, end, held }); base = r.snap; }
      links = r;
      if (r.error) throw new Error('follow on ' + baseUrl + ': ' + r.error);
      const list = Array.isArray(r.value) ? r.value.filter((x) => typeof x === 'string' && x.trim()) : [];
      if (!list.length) {
        const err = new Error('follow on ' + baseUrl + ': no links matched' + (isCode ? ' (the code must return an array of URLs)' : ' "' + o.follow.slice(0, 60) + '"'));
        err.detail = 'Page outline:\n' + await runInLab(lab, base, null).then((x) => x.outline).catch(() => '');
        throw err;
      }
      const urls = [];
      for (const h of list) {
        let t;
        try { t = resolveTarget(session, h, base.url || baseUrl); } catch { continue; }
        if (new URL(t).origin !== new URL(baseUrl).origin || urls.includes(t)) continue;
        urls.push(t);
      }
      if (!urls.length) throw new Error('follow on ' + baseUrl + ': the matched links leave the site or repeat');
      followed = 'followed ' + Math.min(urls.length, LAB_MAX_PAGES) + ' links of ' + baseUrl + (urls.length > LAB_MAX_PAGES ? ' (first ' + LAB_MAX_PAGES + ' of ' + urls.length + ')' : '');
      o = { ...o, urls: urls.slice(0, LAB_MAX_PAGES), url: undefined, follow: undefined };
    }
    // single page without url: the live tab as rendered now
    if (o.url === undefined && o.urls === undefined) {
      // 0.5.32 (d3): scroll:true on a tab already scrolled down starts from the top (items above would be missed)
      let fromTop = false;
      if (o.scroll && session.page && !session.page.isClosed()) {
        fromTop = await session.page.evaluate(() => { const d = document.scrollingElement || document.documentElement; const box = d.scrollHeight > innerHeight + 40 ? null : [...document.querySelectorAll('div,section,ul,ol,main,tbody')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0]; const el = box || d; if (el.scrollTop < 50) return false; el.scrollTop = 0; if (!box) window.dispatchEvent(new Event('scroll')); return true; }).catch(() => false);
        if (fromTop) await session.settle(session.page, 1500, 150).catch(() => {});
      }
      let snap = await tabSnapshot(session), r;
      ({ snap, r } = await readCopy(session, lab, held, snap, snap.url, code, undefined, undefined, !outline));
      // 0.5.34: a text may appear a moment after a click or a scroll too, also when another one appeared at once, and also when the same text was
      // read under another label (two sizes both "In stock"): what is hidden is waited for after every move
      const hid = (x) => (x.hidden || []).filter((h) => h.kind === 'd');
      const pace = { n: 0, late: 0 }; // the waits after a move: how many, and the longest one that brought a text
      const results = [{ url: snap.url, snap, ...r }];
      // scroll: a state read before its texts were shown gives way to the next one that shows them and says all it said (the copy of a
      // list that grows has the earlier items too), so no row comes twice, once without its value
      const replaces = (x, was) => !x.error && hid(was).some(({ css }) => (x.shown?.get(css) || 0) > (was.shown?.get(css) || 0)) && agrees(was.value, x.value);
      const add = (x) => { if (o.scroll && results.length && replaces(x, results.at(-1))) results.pop(); results.push(x); };
      // 0.5.32: click (pager button or link) or scroll the tab, then run the same code again, until the end
      let stopped = '', moves = 0;
      const scrollState = {}, idle = []; // idle: labels clicked that changed nothing
      // click:"A|B|C" clicks each label once (tabs, sections); click:"Next" repeats the same label until it stops working
      const seq = labelsOf(o.click);
      if (!outline && (o.click !== undefined || o.scroll) && (!r.error || await onlyHidden(lab, results[0], code))) {
        const limit = seq ? seq.length + 1 : o.click !== undefined ? pages === 1 ? LAB_MAX_PAGES : pages : LAB_MAX_SCROLLS;
        // 0.5.32 (d5): with scroll, the code runs on the copy of one state while the tab already scrolls to the next
        // 0.5.34: from the third state on, and only if no text was hidden so far (rows that get a value late are read before moving on)
        let pipe = !seq && o.click === undefined && !hid(r).length;
        const pager = {}; // what is learned from the first clicks of a list of labels
        scrollState.links = !!o.links;
        let hasty = ''; // the signature of the page right after the copy of a state read after a short wait
        // did the page change after that copy, or is it still asking for data? Looked at 150 ms after its change at the earliest: a state is
        // taken for final on the same terms as after an ordinary wait, only the copy and the code no longer come after it
        const stirred = async () => {
          const early = 150 - (Date.now() - ((seq ? pager : scrollState).at || 0));
          if (early > 0) await new Promise((ok) => setTimeout(ok, early));
          return asking(session, session.page) || await session.page.evaluate(pageSig).catch(() => hasty) !== hasty;
        };
        const again = async () => {
          hasty = '';
          const copy = await tabSnapshot(session), x = await runInLab(lab, copy, code).catch((e) => ({ error: short(e) }));
          const was = results.at(-1);
          if (!x.error) { for (const n of ['error', 'undef']) delete was[n]; Object.assign(was, x, { snap: copy, url: copy.url }); snap = copy; r = x; }
        };
        // requests that send something to this site, seen since the last click (beacons and GraphQL queries left out)
        let sent = 0;
        const watch = (q) => { if (!/^(GET|HEAD|OPTIONS)$/i.test(q.method()) && /^(xhr|fetch|document)$/.test(q.resourceType()) && sameSite(q.url(), session.page?.url()) && !onlyReads(q)) sent++; };
        const watched0 = o.click !== undefined && !seq && o.pages === undefined ? session.page : null;
        // what the lists of the page have shown so far: a pager brings several other items at once, a step, a vote or a cart changes one at most
        let shownItems = watched0 ? await watched0.evaluate(listsInPage).then((l) => new Set(l.flat())).catch(() => null) : null;
        watched0?.on('request', watch);
        off = () => watched0?.off('request', watch);
        let running = null, loose = false; // loose: the last state was read while the tab was moving on, and had hidden texts
        const collect = async () => {
          if (!running) return false;
          const x = running; running = null;
          r = await x.run;
          loose = !r.error && hid(r).length > 0;
          if (loose) r.rushed = true;
          if (loose) pipe = false;
          add({ url: x.snap.url, snap: x.snap, state: 'scroll ' + x.n, ...r });
          return !!r.error;
        };
        for (let k = 1; k < limit; k++) {
          if (Date.now() > end) { stopped = 'time limit after ' + moves + (o.click !== undefined ? ' clicks' : ' scrolls'); break; }
          // the state read after a short wait: did the page change after it was copied? Then that state is read again, before moving on
          if (hasty && await stirred()) await again();
          sent = 0;
          const m = seq ? await clickInTab(session, seq[k - 1], Object.assign(pager, { each: undefined, i: undefined, done: undefined })) : o.click !== undefined ? await clickInTab(session, o.click, scrollState) : await scrollInTab(session, scrollState);
          if (m && m.refused) throw new Error(m.refused);
          if (seq && /changed nothing/.test(m.reason || '')) idle.push(seq[k - 1]);
          if (seq && m !== true) { if (m.reason !== undefined && !/changed nothing/.test(m.reason)) stopped = (stopped ? stopped + '; ' : '') + (m.reason || '"' + seq[k - 1] + '" not found'); continue; }
          if (await collect()) break;
          if (m !== true) {
            if (m.reason) stopped = m.reason;
            else if (m.notFound && !moves) stopped = '"' + o.click.slice(0, 40) + (o.links ? '" is not a link to another page here' : '" not found on the page (no visible button, link or tab with that exact name)') + (m.labels?.length ? '; buttons and links there: ' + m.labels.map((x) => JSON.stringify(x)).join(', ') + ' (none was clicked: a click may be an action; only if one of them turns the page, name it exactly in click)' : '');
            break;
          }
          scrollState.moved = true;
          moves++;
          const quick = o.click !== undefined && (seq ? pager : scrollState).quick >= 2;
          hasty = quick ? await session.page.evaluate(pageSig).catch(() => '') : '';
          snap = await tabSnapshot(session, hasty ? 0 : 150);
          if (pipe && moves > 2) { running = { snap, n: moves, run: runInLab(lab, snap, code).catch((e) => ({ error: short(e) })) }; continue; }
          const sig = o.click !== undefined && !seq && !scrollState.each ? scrollState.sig : '';
          r = await runInLab(lab, snap, code).catch((e) => ({ error: short(e) }));
          if (hasty && (r.error || lean(r.value, results.at(-1).value))) {
            hasty = '';
            snap = await tabSnapshot(session);
            r = await runInLab(lab, snap, code).catch((e) => ({ error: short(e) }));
          }
          const watched = hid(r).length > 0;
          if (watched) hasty = '';
          if (watched) ({ snap, r } = await readCopy(session, lab, held, snap, snap.url, code, r, pace));
          loose = false;
          if (watched) pipe = false;
          add({ url: snap.url, snap, state: seq ? 'after ' + seq[k - 1] : (o.click !== undefined ? 'click ' : 'scroll ') + (moves), ...r });
          // the click sent something, the code has no new row and no list of the page got two new items: it may be an action (a step, a vote,
          // an order), not a page. Not repeated,
          // unless the caller said how many times (pages)
          const lists = watched0 && sent ? await session.page.evaluate(listsInPage).catch(() => null) : null;
          const moreItems = !!lists && !!shownItems && lists.some((l) => new Set(l.filter((x) => !shownItems.has(x))).size > 1);
          if (lists) shownItems = new Set([...(shownItems || []), ...lists.flat()]);
          if (sent && watched0 && !newRows(results) && !moreItems) { stopped = 'clicking "' + o.click.slice(0, 30) + '" sent data to the site and brought no new items to a list: not clicked again (if it turns the page, say how many with pages)'; break; }
          if (r.error && !(seq && await onlyHidden(lab, results.at(-1), code))) break;
          // the same name clicked again only put the page back as it was before the click (a tab that opens itself again): the end
          if (sig && watched && await session.page.evaluate(pageSig).catch(() => '') === sig) break;
        }
        await collect();
        // the last state read after a short wait gets the whole one
        if (hasty) {
          await session.settle(session.page, 2500, 150).catch(() => {});
          if (await stirred()) await again();
        }
        // those texts get their time now
        if (loose) {
          const y = await readCopy(session, lab, held, await tabSnapshot(session), snap.url, code).catch(() => null);
          if (y && replaces(y.r, r)) { snap = y.snap; r = y.r; add({ url: snap.url, snap, state: 'scroll ' + moves, ...r }); }
        }
        if (!seq && moves + 1 >= limit && !stopped) stopped = 'limit of ' + limit + ' states reached';
      }
      const ended = !stopped && !seq;
      const verdict = collectKey && moves && results.every((x) => !x.error) ? await session.policy.verdict(session.page) : null;
      if (verdict?.ok) session.labCollect = { key: collectKey, at: Date.now(), stamp: verdict.stamp, states: results.map((x) => ({ snap: x.snap, state: x.state })), stopped, what: o.scroll ? 'scrolled' : 'clicked', click: o.click ?? '', page: session.page,
        ...await session.page.evaluate(() => window.__cbMut || 0).then(async (mut) => ({ mut, sig: await session.page.evaluate(pageSig) })).catch(() => ({ mut: -2 })) };
      else if (collectKey) session.labCollect = null;
      leaveUnread(results);
      if (!outline) await filled(lab, results, code);
      const what = (results[0].snap?.restored ? ' · with ' + results[0].snap.restored + ' items the page removed while scrolling (back in the copy)' : '') + (fromTop ? ' · from the top' : '') + (moves ? ' · ' + (moves + 1) + ' states (' + (seq ? 'clicked ' + (moves + idle.length) + ' of ' + seq.length + ' labels' + (idle.length ? ', ' + idle.map((x) => JSON.stringify(x.slice(0, 30))).join(' and ') + ' changed nothing' : '') : o.click !== undefined ? 'clicked "' + o.click.slice(0, 30) + '" ' + moves + '×' : 'scrolled ' + moves + '×') + (ended ? ' to the end' : '') + (pagesOf(o.click) ? ', a row still there counted once)' : ', duplicates removed)') : idle.length ? ' · clicked ' + idle.map((x) => JSON.stringify(x.slice(0, 30))).join(' and ') + ', which changed nothing' : (o.scroll || o.click !== undefined) && ended && !r.error ? ' · nothing more after ' + (o.scroll ? 'scrolling' : 'clicking') : '');
      return await finish(session, lab, results, { source: 'tab ' + results[0].url + what, notice: asIs, max: o.max, outline, ignored, stopped, dedupe: moves > 0, seq: !!seq, paged: pagesOf(o.click), codeClicks: !moves && CODE_CLICK.test(code || ''), codeScrolls: !o.scroll && CODE_SCROLL.test(code || ''), codeWaits: CODE_WAIT.test(code || ''), code });
    }
    const queue = o.urls ? o.urls.map((u) => resolveTarget(session, u, tabUrl)) : [resolveTarget(session, o.url, tabUrl)];
    if (new Set(queue).size !== queue.length) throw new Error('Duplicate URL');
    const results = [];
    let stopped = '';
    // prefetch static copies, three at a time; order is kept
    const want = new Map();
    // 0.5.33: in a urls batch, once a page of a site needed its rendered copy (the static one had nothing for the code),
    // the next pages of that site are rendered directly: no static GET of each page first
    const rendersOn = new Set();
    const originOf = (u) => { try { return new URL(u).origin; } catch { return ''; } };
    const fetchSnap = (url) => {
      if (!want.has(url)) {
        const p = (async () => {
          if (!o.urls && await session.tabServes(url, o.fresh)) return tabSnapshot(session);
          // rendered at once: a static copy would lack what the tab has drawn
          if (url === again) return renderedSnapshot(session, url, o.fresh, held).catch((e) => (e?.refused || e?.outside || e?.redirect ? Promise.reject(e) : staticSnapshot(session, url, o.fresh, held).then((st) => notRendered(st, e))));
          if (o.urls && rendersOn.has(originOf(url))) return renderedSnapshot(session, url, o.fresh, held).catch((e) => (e?.refused || e?.outside || e?.redirect ? Promise.reject(e) : staticSnapshot(session, url, o.fresh, held).then((st) => notRendered(st, e))));
          const st = await staticSnapshot(session, url, o.fresh, held);
          // 0.5.34: a site whose static pages are covered until scripts run: its next pages are rendered directly
          if (o.urls && st.covered) rendersOn.add(originOf(url));
          // 0.5.32 (d2): with urls, a static copy that says "Loading…" is rendered here, three pages at a time like the copies
          if (o.urls && st.kind === 'static' && st.scripts && st.status) {
            rendersOn.add(originOf(url));
            return renderedSnapshot(session, url, o.fresh, held).catch((e) => notRendered(st, e));
          }
          return st;
        })();
        p.catch(() => {});
        want.set(url, p);
      }
      return want.get(url);
    };
    for (let i = 0; i < queue.length; i++) {
      if (Date.now() > end) { stopped = 'time limit at ' + queue[i]; break; }
      for (let j = i; j < Math.min(queue.length, i + 3); j++) fetchSnap(queue[j]);
      const url = queue[i];
      let snap;
      try { snap = await fetchSnap(url); } catch (e) {
        const m = short(e);
        if (e?.refused || e?.outside || e?.redirect || /verification|captcha|blocked|private/i.test(m) || o.urls) { results.push({ url, error: m }); if (e?.refused || /verification|captcha|blocked/i.test(m)) { stopped = m; break; } continue; }
        try { snap = await renderedSnapshot(session, url, o.fresh, held); } catch (e2) { results.push({ url, error: short(e2) }); continue; }
      }
      // a static copy that says "Loading…", or whose outline has no repeated content or table, is built by page
      // scripts: use the rendered page directly (0.5.31: the empty-outline case, e.g. a list filled on load)
      // 0.5.32: also a static copy with frames (their content is only in the rendered page); with urls, a page that says "Loading…"
      if (o.urls && snap.kind === 'static' && snap.scripts && snap.status) {
        try { snap = await renderedSnapshot(session, url, o.fresh, held); } catch (e) { snap = notRendered(snap, e); }
      }
      if (snap.kind === 'static' && (snap.scripts || snap.frames) && !o.urls && !o.next) {
        const thin = snap.scripts && !snap.status && thinOutline((await runInLab(lab, snap, null).catch(() => ({}))).outline);
        if (snap.status || thin || snap.frames) {
          try { snap = await renderedSnapshot(session, url, o.fresh, held); } catch (e) { snap = notRendered(snap, e); }
        }
      }
      // a static copy fetched ahead before its site was known to need rendering: render it now, the code would find nothing
      if (o.urls && !outline && snap.kind === 'static' && snap.scripts && rendersOn.has(originOf(url))) {
        try { snap = await renderedSnapshot(session, url, o.fresh, held); } catch (e) { snap = notRendered(snap, e); }
      }
      let r;
      ({ snap, r } = url === again && snap.kind !== 'tab' ? await readAgain(session, lab, held, snap, url, code, o.fresh, !outline)
        : await readCopy(session, lab, held, snap, url, code, undefined, undefined, !outline && snap.kind !== 'static'));
      if (r.unwaited) r.undrawn = { css: [...r.absent.keys()].filter((css) => !r.shown?.has(css)), why: 'no time left to wait for it' };
      // 0.5.34: only hidden text for a text(css): checked after the loop (verifyHidden), so no page is lost to the time it takes
      const doubt = !outline && unsettled({ ...r, snap });
      // static HTML whose content is built by page scripts: render it once in the background
      let render = null;
      if (!outline && !doubt && snap.kind === 'static' && snap.scripts && !o.next && (r.error || isEmpty(r.value))) {
        try {
          const { snap: snap2, r: r2 } = await readCopy(session, lab, held, await renderedSnapshot(session, url, o.fresh, held), url, code, undefined, undefined, true);
          render = r2.error ? { error: r2.error } : { empty: isEmpty(r2.value) };
          if ((!r2.error && !isEmpty(r2.value)) || unsettled({ ...r2, snap: snap2 })) {
            snap = snap2; r = r2; render = null;
            if (o.urls) rendersOn.add(originOf(url));
          }
        } catch (e) { render = { failed: short(e) }; }
      }
      results.push({ url, snap, ...r, render });
      if (o.next && (!r.error || doubt) && results.length < pages) {
        const n = await lab.evaluate(nextInPage, o.next).catch(() => ({ missing: true }));
        if (n.href) {
          let target;
          try { target = resolveTarget(session, n.href, url); } catch (e) { stopped = 'next link refused: ' + short(e); break; }
          if (new URL(target).origin !== new URL(url).origin) { stopped = 'next link leaves the site'; break; }
          if (queue.includes(target)) { stopped = 'pagination loop'; break; }
          queue.push(target);
        } else if (n.ambiguous) { stopped = 'next "' + o.next.slice(0, 40) + '" matched several links: ' + n.ambiguous.join(' '); }
        else if (i === 0) stopped = 'next "' + o.next.slice(0, 40) + '" matched no link on the first page' +
          (n.buttons?.length ? '; buttons there: ' + n.buttons.map((b) => JSON.stringify(b)).join(', ') + ' (none was clicked: a click may be an action; only if one of them turns the page, use url + click with its exact name)'
            : snap.kind === 'static' && snap.scripts ? ' (static copy, page scripts did not run): a pager drawn by scripts works with url + click:"<button label>"' : '');
      } else if (o.next && results.length >= pages) {
        const n = await lab.evaluate(nextInPage, o.next).catch(() => ({ missing: true }));
        if (n.href) stopped = 'page limit ' + pages + '; next page: ' + n.href;
      }
    }
    // 0.5.34: pages of a batch copied before their site turned out to need its scripts, and in which the code found no value at all: rendered
    // now, so the answer does not depend on the order of the pages
    if (!outline && o.urls) {
      const blank = results.filter((r) => !r.error && !r.render && r.snap?.kind === 'static' && r.snap.scripts && !r.snap.failed && rendersOn.has(originOf(r.url)) && isBlank(r.value) && !unsettled(r));
      const jobs = [];
      for (let i = 0; i < blank.length && Date.now() < end; i++) {
        for (let j = i; j < Math.min(blank.length, i + 3); j++) if (!jobs[j]) (jobs[j] = renderedSnapshot(session, blank[j].url, o.fresh, held)).catch(() => {});
        try {
          const { snap, r } = await readCopy(session, lab, held, await jobs[i], blank[i].url, code);
          if (r.error || (isBlank(r.value) && !r.hidden)) continue;
          for (const k of ['error', 'undef']) delete blank[i][k];
          Object.assign(blank[i], r, { snap });
        } catch (e) { blank[i].snap = notRendered(blank[i].snap, e); if (e?.refused || e?.outside || e?.challenge) break; }
      }
    }
    if (!outline) await verifyAbsent(session, lab, results, code, { fresh: o.fresh, end, held });
    if (!outline) await verifyHidden(session, lab, results, code, { fresh: o.fresh, end, held });
    const kinds = [...new Set(results.filter((r) => r.snap).map((r) => r.snap.kind))];
    const s0 = results[0].snap;
    const reused = results.length === 1 && s0?.reused !== undefined ? ' (rendered ' + s0.reused + ' s ago, reused; fresh:true reloads)'
      : results.length === 1 && s0?.cached !== undefined ? ' (copied ' + s0.cached + ' s ago, reused)' : '';
    const nReused = results.filter((r) => r.snap && (r.snap.reused !== undefined || r.snap.cached !== undefined)).length;
    const label = results.length === 1 ? (kinds[0] === 'tab' ? 'tab ' : kinds[0] === 'rendered' ? 'rendered page ' : 'static HTML ') + results[0].url + reused
      : results.length + ' pages (' + kinds.join('+') + (nReused ? ', ' + nReused + ' reused' : '') + ')';
    // 0.5.34 (Codex, 21/12): the tab's own address after an action, read from the address: said, as in the text modes
    const notice = results.length === 1 && !followed && kinds[0] !== 'tab' && session.actedOn(results[0].url) ? session.bypassNote(!!o.fresh) : s0?.gap || links?.snap?.gap ? session.gapNote() : '';
    return await finish(session, lab, results, { source: (followed ? followed + ' · ' : '') + label, notice, links, max: o.max, outline, stopped, ignored, codeClicks: CODE_CLICK.test(code || ''), codeScrolls: CODE_SCROLL.test(code || ''), codeWaits: CODE_WAIT.test(code || ''), code });
  } finally {
    off?.();
    // pages waiting to be read are closed, and so are the ones still loading (a time limit, a stop): the next call finds the slots free
    held.done = true;
    const loading = [...held.pages].filter((p) => !held.live.has(p) && !p.isClosed());
    for (const p of loading) p.close().catch(() => {});
    await Promise.all([...held.live].map((p) => { held.live.delete(p); return session.bgClose(p); }));
    if (loading.length) await new Promise((ok) => setTimeout(ok, 50));
    await session.bgClose(lab);
  }
}

// 0.5.32: one move of the live tab between two runs of the caller's code. true = moved; { reason } = stop (reason '' = normal end).
// (0.6.0: with the shown text of open shadow roots, that innerText leaves out; not of frames, whose text often changes by itself)
const pageSig = () => {
  let h = 0, size = 0, count = 0;
  const add = (t) => { size += t.length; for (let i = 0; i < t.length; i++) h = (h * 31 + t.charCodeAt(i)) | 0; };
  const enter = (root, depth) => {
    const all = root.querySelectorAll('*');
    count += all.length;
    if (depth < 8) for (const e of all) {
      if (e.shadowRoot) { for (const k of e.shadowRoot.children) if (!/^(style|script|template|link)$/i.test(k.localName) && k.checkVisibility?.({ visibilityProperty: true }) !== false) add(k.innerText ?? k.textContent ?? ''); enter(e.shadowRoot, depth + 1); }
    }
  };
  add(document.body ? document.body.innerText : '');
  enter(document, 0);
  return size + ':' + h + ':' + count;
};

// 0.5.32 (d5): polled every 100 ms; returns the time the change took (ms, at least 1) or 0
async function changed(tab, before, ms) {
  const t0 = Date.now(), stop = t0 + ms;
  while (Date.now() < stop) {
    // the page says when something moves: the signature is read then, and every 100 ms in any case
    await tab.evaluate((most) => new Promise((ok) => {
      let o = null;
      const end = () => { o?.disconnect(); ok(); };
      const t = setTimeout(end, most);
      o = new MutationObserver(() => { clearTimeout(t); setTimeout(end, 8); });
      o.observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
    }), Math.max(1, Math.min(100, stop - Date.now()))).catch(() => new Promise((r) => setTimeout(r, 50)));
    const now = await tab.evaluate(pageSig).catch(() => before);
    if (now !== before) return Math.max(1, Date.now() - t0);
  }
  return 0;
}

// the labels of click:"A|B|C", each clicked once; a page number is one too ("9"): clicking it again would change nothing
const labelsOf = (click) => (click === undefined ? null : click.includes('|') ? click.split('|').map((x) => x.trim()).filter(Boolean) : /^\d{1,4}$/.test(click.trim()) ? [click.trim()] : null);

const siteName = (u) => { const l = new URL(u).hostname.split('.'); return l.slice(/^[a-z]{2}$/.test(l.at(-1)) && /^(co|com|org|net|gov|ac|edu|or|ne|go)$/.test(l.at(-2) || '') ? -3 : -2).join('.'); };
const sameSite = (a, b) => { try { return siteName(a) === siteName(b); } catch { return false; } };
// Runs in the page: its lists, each as the texts of its items. A list is the elements of one kind side by side (li, tr, article, web
// components, or anything with a class), in open shadow roots and same-site frames too. Menus, the fields of a form and the answers of one question are
// left out; a product with a quantity or a row with a checkbox is an item.
const listsInPage = () => {
  const out = [];
  let left = 20000;
  const clean = (t) => (t || '').replace(/\s+/g, ' ').trim();
  const says = (e) => {
    const inner = e.shadowRoot ? [...e.shadowRoot.children].filter((c) => !/^(style|script|link)$/i.test(c.localName)).map((c) => c.textContent).join(' ') : '';
    const pics = [...e.querySelectorAll('img')].slice(0, 3).map((g) => (g.alt || '') + ' ' + (g.currentSrc || g.src || '').slice(-80)).join(' ');
    return (clean(e.innerText).slice(0, 200) + ' ' + clean(inner).slice(0, 200) + ' ' + (e.localName === 'img' ? (e.alt || '') + ' ' + (e.src || '').slice(-80) : pics)).trim();
  };
  const FIELD = 'input:not([type=hidden]):not([type=button]):not([type=submit]),select,textarea';
  const asks = (e, next) => {
    const radio = e.querySelector('input[type=radio]');
    if (radio && next && next !== e && [...next.querySelectorAll('input[type=radio]')].some((r) => r.name === radio.name)) return true;
    if (e.querySelector('[role=radio],[role=option]') || e.parentElement?.closest('[role=radiogroup],[role=listbox]')) return true;
    if (!e.querySelector(FIELD)) return false;
    let t = clean(e.innerText);
    for (const x of e.querySelectorAll('label,legend,select,button')) t = t.replace(clean(x.innerText), ' ');
    return !/[\p{L}\p{N}]/u.test(t);
  };
  const walk = (root) => {
    for (const box of root.querySelectorAll('*')) {
      if (left <= 0) return;
      if (box.shadowRoot) walk(box.shadowRoot);
      if (box.localName === 'iframe') { try { if (box.contentDocument?.body) walk(box.contentDocument); } catch { } continue; }
      if (box.childElementCount) one(box);
    }
    if (root.host && root.childElementCount) one(root);
  };
  const one = (box) => {
    if (/^(tr|select|datalist|svg|g|head|picture|video|audio)$/i.test(box.localName || '') || box.closest?.('nav,header,footer,svg')) return;
    const kinds = new Map();
    for (const c of box.children) {
      const named = /^(li|tr|article)$/i.test(c.localName);
      if (!named && !c.localName.includes('-') && !c.classList.length || /^(script|style|link|button|option|input|select|textarea|label|br|hr|template|nav|header|footer|iframe)$/i.test(c.localName)) continue;
      const k = named ? c.localName : c.localName + '.' + c.classList[0];
      kinds.has(k) ? kinds.get(k).push(c) : kinds.set(k, [c]);
    }
    for (const l of kinds.values()) {
      // one alone is no list yet, but it is remembered: when a second one comes, only that one is new
      if (l.length < 2 && l[0].textContent.length > 400) continue;
      const items = [];
      for (const [i, e] of l.entries()) {
        if (left-- <= 0) break;
        if (e.checkVisibility && !e.checkVisibility() || asks(e, l[(i + 1) % l.length])) continue;
        const t = says(e);
        if (t) items.push(t);
      }
      if (items.length) out.push(items);
    }
  };
  walk(document);
  return out;
};
// a GraphQL request whose body has only queries reads: by the standard, only a mutation changes something
const onlyReads = (q) => { try { const l = [JSON.parse(q.postData())].flat(); return l.length > 0 && l.every((x) => typeof x?.query === 'string' && /^\s*(query\b|\{|fragment\b|#)/.test(x.query) && !/\bmutation\b/.test(x.query)); } catch { return false; } };
// does the last state have, in a list, a row that no state before it had?
const newRows = (results) => { const before = new Set(results.slice(0, -1).flatMap((x) => rowsOf(x.value).map((y) => JSON.stringify(y)))); return rowsOf(results.at(-1).value).some((y) => !before.has(JSON.stringify(y))); };

// is the page waiting for something that may change its text? (pictures, fonts and styles do not)
const asking = (session, tab) => [...session.net?.get(tab)?.keys() || []].some((q) => /^(xhr|fetch|script|document|eventsource)$/.test(q.resourceType()));

// the short names of the visible buttons and links, so that the next call can name one
const shortLabels = (tab) => tab.evaluate(() => Array.from(document.querySelectorAll('button,[role=button],a[href],[role=tab]'))
      .filter((e) => e.checkVisibility ? e.checkVisibility() : e.getClientRects().length)
      .map((e) => (e.innerText || e.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim()).filter((t) => t && t.length <= 12)
      .filter((t, i, a) => a.indexOf(t) === i).slice(0, 10)).catch(() => []);

// 0.5.32 (d2): a label on many elements (a "Specs" tab or a "Show more" button in every card) clicks each of them once, in page
// order; a label on one or two elements (a pager's "Next", maybe repeated at the bottom) is clicked again until it stops working
async function clickInTab(session, label, state = {}) {
  const tab = session.page;
  if (!tab || tab.isClosed()) return { reason: 'the tab was closed' };
  if (UNSAFE.test(label) || actionWord(label, false)) return { refused: 'click "' + label + '" refused: browse_read clicks only paging buttons, tabs and "more" buttons; actions with effects (buy, delete, like, send, log out…) go through browse_do' };
  const find = async () => {
    let loc = (state.links ? tab.getByRole('link', { name: label, exact: true }) : tab.getByRole('button', { name: label, exact: true }).or(tab.getByRole('link', { name: label, exact: true })).or(tab.getByRole('tab', { name: label, exact: true }))).filter({ visible: true });
    if (!(await loc.count().catch(() => 0)) && /^[.#[]|^[a-z]+[.#[:]/i.test(label)) loc = tab.locator(label).filter({ visible: true });
    return loc;
  };
  let loc = await find();
  const n = await loc.count().catch(() => 0);
  if (!n) {
    if (state.i !== undefined || state.done) return { reason: '' };
    // 0.5.34: never found: the short labels of the visible buttons and links, so the next call can name one
    const labels = await shortLabels(tab);
    return { reason: '', notFound: true, labels };
  }
  state.done = true;
  if (state.each === undefined) {
    const marked = n > 1 && await loc.evaluateAll((es) => es.every((e) => e.getAttribute('role') === 'tab' || e.hasAttribute('aria-expanded') || e.hasAttribute('aria-controls'))).catch(() => false);
    state.each = n >= 3 || marked ? n : 0;
    state.i = 0;
  }
  for (;;) {
    let el;
    if (state.each) {
      if (state.i >= state.each) return { reason: '' };
      loc = await find();
      if (state.i >= await loc.count().catch(() => 0)) return { reason: '' };
      el = loc.nth(state.i++);
    } else el = loc.first();
    // next: only a link to another page is followed ("#", javascript: and buttons are not links to a page)
    if (state.links && !(await el.evaluate((e) => { const a = e.closest('a[href]'); return !!a && /^https?:$/.test(a.protocol) && a.href.split('#')[0] !== location.href.split('#')[0]; }).catch(() => false)))
      return state.i === undefined || !state.moved ? { reason: '', notFound: true, labels: await shortLabels(tab) } : { reason: '' };
    const st = await el.evaluate((e) => {
      const a = e.closest('a[href]');
      return { off: e.disabled || e.getAttribute('aria-disabled') === 'true', on: e.getAttribute('aria-selected') === 'true' || e.getAttribute('aria-expanded') === 'true',
        submit: (e.type === 'submit' || (e.localName === 'button' && !e.getAttribute('type'))) && !!e.form,
        name: ((e.innerText || '') + ' ' + (e.value || '') + ' ' + (e.getAttribute('aria-label') || '') + ' ' + (e.getAttribute('title') || '')).trim().slice(0, 120),
        tab: e.getAttribute('role') === 'tab', download: !!(a && a.hasAttribute('download')),
        away: !!(a && /^https?:/.test(a.href) && new URL(a.href).origin !== location.origin) };
    }).catch(() => ({}));
    if (st.submit) return { refused: 'click "' + label + '" refused: it submits a form (use browse_do)' };
    // 0.5.33: the element found is checked by its own name, also when the label is a CSS selector
    if (actionWord(st.name, st.tab)) return { refused: 'click "' + label + '" refused: "' + (st.name || '').replace(/\s+/g, ' ').slice(0, 40) + '" looks like an action with effects; browse_read clicks only paging buttons, tabs and "more" buttons (use browse_do)' };
    if (st.download || st.away) return { refused: 'click "' + label + '" refused: the link ' + (st.download ? 'downloads a file' : 'leaves the site') + ' (use browse_open)' };
    if (st.off || (state.each && st.on)) { if (state.each) continue; return { reason: '' }; }
    const before = state.sig = await tab.evaluate(pageSig).catch(() => '');
    await el.click({ timeout: 5000 });
    const took = await changed(tab, before, state.each ? 2500 : 6000);
    if (!took) { if (state.each) continue; return { reason: 'clicking "' + label + '" changed nothing' }; }
    // A page that has drawn its first two changes at one stroke is copied at once from the third on (state.quick). The caller checks what it
    // gives: fewer rows, more empty texts, a request for data under way or a change after the copy mean the full wait and a new read.
    state.at = Date.now();
    if (state.quick >= 2 && !asking(session, tab)) return true;
    const first = await tab.evaluate(pageSig).catch(() => '');
    await session.settle(tab, 2500, 150).catch(() => {});
    if (!(state.quick >= 2)) state.quick = first && first === await tab.evaluate(pageSig).catch(() => null) ? (state.quick || 0) + 1 : -99;
    return true;
  }
}

// 0.5.32 (d2): a list that grows at the end (infinite scroll, also when old items are dropped from the top) is followed by jumping
// to the bottom: one move per batch instead of one per screen. A page whose content changes in place without growing (windowed
// lists, sections drawn when seen) would lose the middle with a jump: from the first such move on, it is read screen by screen.
async function scrollInTab(session, state = {}) {
  const tab = session.page;
  if (!tab || tab.isClosed()) return { reason: 'the tab was closed' };
  const move = (jump) => {
    const doc = document.scrollingElement || document.documentElement;
    let box = doc.scrollHeight > innerHeight + 40 ? null : [...document.querySelectorAll('div,section,ul,ol,main,tbody')]
      .filter((e) => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0];
    const el = box || doc, view = box ? box.clientHeight : innerHeight;
    const y0 = el.scrollTop, h0 = el.scrollHeight;
    el.scrollTop = jump ? h0 : y0 + Math.round(view * 0.8);
    if (!box) window.dispatchEvent(new Event('scroll'));
    return { moved: el.scrollTop > y0, bottom: el.scrollTop + view >= el.scrollHeight - 4, y0, h0, far: el.scrollTop - y0 > view * 1.5 };
  };
  const height = () => { const d = document.scrollingElement || document.documentElement; return d.scrollHeight > innerHeight + 40 ? d.scrollHeight : Math.max(0, ...[...document.querySelectorAll('div,section,ul,ol,main,tbody')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).map((e) => e.scrollHeight)); };
  const back = (y) => { const d = document.scrollingElement || document.documentElement; const box = d.scrollHeight > innerHeight + 40 ? null : [...document.querySelectorAll('div,section,ul,ol,main,tbody')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)).sort((a, b) => b.clientHeight - a.clientHeight)[0]; (box || d).scrollTop = y; };
  // screens that bring nothing new are passed without a new run of the code (the page is the same as at the last run)
  for (let i = 0; i < 40; i++) {
    const jump = state.mode !== 'step';
    const before = await tab.evaluate(pageSig).catch(() => '');
    const m = await tab.evaluate(move, jump).catch(() => ({}));
    // at the bottom, the wait for more is 3 s until the page has shown how fast it loads, then 3× its slowest load
    // (at least 1.2 s), and longer while requests are still pending
    const wait = !m.bottom ? 600 : state.slowest ? Math.min(3000, Math.max(1200, state.slowest * 3)) : 3000;
    let grew = await changed(tab, before, wait);
    if (!grew && m.bottom && wait < 3000 && session.net?.get(tab)?.size) grew = await changed(tab, before, 3000 - wait);
    if (!grew) {
      if (jump || !m.moved) return { reason: '' };
      continue;
    }
    if (m.bottom) state.slowest = Math.max(state.slowest || 0, grew);
    if (jump) {
      const h1 = await tab.evaluate(height).catch(() => 0);
      if (h1 > m.h0) state.grows = true;
      else if (!state.grows && m.far) {
        state.mode = 'step';
        await tab.evaluate(back, m.y0).catch(() => {});
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
    }
    await session.settle(tab, 1500, 100).catch(() => {});
    return true;
  }
  return { reason: '' };
}

// No repeated content group (navigation lists aside) and no table: the static copy probably lacks the page's data.
function thinOutline(text) {
  if (typeof text !== 'string') return false;
  return !text.split('\n').some((l) => /^table /.test(l) || (/ ×\d+/.test(l) && !/\[nav\]/.test(l)));
}

// 0.5.34: what text(css) did not show, said outside the JSON: one line for each kind, selectors only, never the hidden text
function hiddenNotes(results, { states, seq, label = '' } = {}) {
  // states of one tab: after "Next" or a scroll the rows are others, so what any state leaves hidden is said; among labels, what a state
  // has that no state showed, and what was not given the whole time to appear
  const left = new Set(!states ? [] : results.flatMap((r) => (!seq || r.rushed ? (r.hidden || []).filter((h) => h.kind === 'd').map((h) => h.css) : unread(r, results))));
  const d = new Map(), v = new Map(), lost = new Map(), unsure = new Map(), total = results.length;
  const add = (m, css, url) => { if (!m.has(css)) m.set(css, []); m.get(css).push(url); };
  const because = (reason) => {
    const k = reason.replace(/^page\.\w+: /, '').replace(/\.$/, '').slice(0, 200);
    if (!unsure.has(k)) unsure.set(k, new Map());
    return unsure.get(k);
  };
  for (const r of results) {
    // a check that failed, or a page still loading when it was read: the empty value is unknown, not absent
    const status = r.status ?? r.snap?.status, open = r.unverified || (status ? 'the page still shows "' + status + '"' : '');
    for (const h of r.gone || []) add(because('the rendered page no longer has it'), h.css, r.url);
    for (const css of r.lost || []) add(lost, css, r.url);
    for (const h of r.hidden || []) add(open && (r.unverified || h.kind === 'd') ? because(open) : h.kind === 'v' ? v : d, h.css, r.url);
  }
  const list = (m) => {
    // in the states of one tab, a text hidden in one and shown in another has been read
    const all = [...m].filter(([css, at]) => !states || at.length >= total || left.has(css) || !results.some((r) => r.shown?.has(css)));
    if (!all.length) return '';
    const on = [...new Set(all.flatMap(([, at]) => at))].map((u) => { try { const x = new URL(u); return (x.pathname + x.search).slice(0, 60); } catch { return u; } });
    return all.slice(0, 4).map(([c]) => 'text(' + JSON.stringify(c.length > 48 ? c.slice(0, 47) + '…' : c) + ')').join(', ') + (all.length > 4 ? ' and ' + (all.length - 4) + ' more' : '') +
      (states ? (all.some(([, at]) => at.length < total) ? ' in some states' : '') : total < 2 ? '' : on.length === total ? ' on all ' + total + ' pages' : ' on ' + on.slice(0, 3).join(', ') + (on.length > 3 ? ' and ' + (on.length - 3) + ' more' : ''));
  };
  const out = [], say = (kind, m, after) => { const l = list(m); if (l) out.push('[' + kind + label + ': ' + l + after + ']'); };
  say('hidden', d, ' matched only text that was not shown when the page was read: "". Open the tab or section first, or read it as it is with text($("css"))');
  for (const [reason, m] of [...unsure].slice(0, 3)) say('not verified', m, ' matched only hidden text and ' + reason + ': an empty value here means unknown, not absent');
  // fields that the static copy lacks and that could not be read from the rendered page: which ones, and on which pages, one by one
  const lacking = new Map(), whole = results.length;
  results.forEach((r, i) => { if (!r.undrawn) return; const k = r.undrawn.why ? 'rendering the page to look for it did not settle it (' + r.undrawn.why.slice(0, 190) + ')' : 'it is drawn by the page scripts, and the rendered page lacked other texts read here'; for (const css of r.undrawn.css) { const at = css + '\n' + k; if (!lacking.has(at)) lacking.set(at, []); lacking.get(at).push(i + 1); } });
  const ranges = (l) => l.reduce((o, n) => { const z = o.at(-1); if (z && z[1] === n - 1) z[1] = n; else o.push([n, n]); return o; }, []).map(([x, y]) => (x === y ? x : x + '–' + y)).join(', ');
  for (const [at, l] of [...lacking].slice(0, 8)) { const [css, k] = at.split('\n'); out.push('[not in the static copy: text(' + JSON.stringify(css.slice(0, 48)) + ')' + (whole > 1 ? ' on page' + (l.length > 1 ? 's ' : ' ') + ranges(l) + ' of ' + whole : '') + '; ' + k + ': an empty value there means unknown, not absent]'); }
  if (lacking.size > 8) out.push('[not in the static copy: ' + (lacking.size - 8) + ' more fields, not settled either]');
  const others = new Set([...unsure].slice(3).flatMap(([, m]) => [...m.values()].flat())).size;
  if (others) out.push('[not verified' + label + ': ' + others + ' more page' + (others > 1 ? 's' : '') + ', for other reasons: an empty value there means unknown, not absent]');
  if (!states) say('not in the rendered page', lost, ' had text only in the static copy; this answer comes from the rendered page');
  const cut = states ? [] : results.filter((x) => x.fewer?.length);
  for (const r of cut.slice(0, 3))
    out.push('[fewer items in the rendered page' + label + (total > 1 ? ' ' + new URL(r.url).pathname.slice(0, 60) : '') + ': ' + r.fewer.slice(0, 3).join(', ') + ' in the static copy; this answer comes from the rendered page]');
  if (cut.length > 3) out.push('[fewer items in the rendered page' + label + ': on ' + (cut.length - 3) + ' more pages]');
  say('not shown yet', v, ' is hidden by visibility (a cover, a menu or an entrance animation): read anyway');
  for (const t of [...new Set(results.flatMap((r) => r.parts || []))].slice(0, 6)) out.push('[' + t + ']');
  return out.length ? '\n' + out.join('\n') : '';
}

async function finish(session, lab, results, meta) {
  if (meta.outline) {
    const parts = results.map((r) => (results.length > 1 ? r.url + '\n' : '') + (r.error ? 'error: ' + r.error : r.outline));
    if (results.every((r) => r.error)) throw new Error(results.length === 1 ? results[0].error : 'every page failed: ' + results[0].error);
    // 0.5.31: a page still loading says so, as in the js header (counts in the outline may still grow)
    const st = [...new Set(results.map((r) => r.snap?.status).filter(Boolean))];
    return `[outline · ${meta.source}${st.length ? ' · page shows "' + st[0] + '"' : ''}${meta.ignored?.length ? ' · ' + meta.ignored.join(', ') + ' ignored' + (meta.ignored.some((x) => /^(selector|find|table|query)$/.test(x)) ? ' (outline covers the whole page)' : '') : ''}]\n` + (meta.notice ? meta.notice + '\n' : '') + parts.join('\n\n') + '\nNext: browse_read with js, e.g. return $$("css").filter(e=>/word/i.test(text(".x",e))).map(e=>({a:text(".x",e),b:attr("a","href",e)})) (filter: what the request asks; none if it wants every item)';
  }
  let tail = meta.stopped ? '\n[stopped: ' + meta.stopped + ']' : '';
  // 0.5.32 (d2): the code clicked or dispatched events in the copy, where page scripts do not run
  if (meta.codeClicks) tail += '\n' + CLICK_NOTE;
  if (meta.codeScrolls) tail += '\n' + SCROLL_NOTE;
  if (meta.codeWaits) tail += '\n' + WAIT_NOTE;
  // 0.7.0: a long list that the code did not narrow: rows chosen by eye are the most common error
  const listed = results.reduce((n, r) => n + (Array.isArray(r.value) ? r.value.length : 0), 0);
  if (listed >= PICK_MIN && meta.code && !/\.filter\(|\.find\(|\.test\(|\.includes\(|\.match\(|\bif\s*\(/.test(meta.code)) tail += '\n[' + listed + ' items: if the request wants only some of them, select those in the js, not by eye]';
  const hidden = hiddenNotes(results, { states: meta.dedupe, seq: meta.seq }) + (meta.links ? hiddenNotes([meta.links], { label: ' (follow)' }) : '');
  const ok = results.filter((r) => !r.error);
  const empty = !ok.length || ok.every((r) => isEmpty(r.value));
  const undef = ok.some((r) => r.undef);
  if (undef) tail += '\n[the code returned undefined: end it with return …]';
  if (results.length === 1 && results[0].error) {
    const r = results[0];
    // 0.5.34: a page that could not be loaded (HTTP 403/429, a redirect outside the allowed domains…) is not a code error
    const err = new Error((r.snap ? 'js error: ' : '') + r.error + (meta.codeScrolls ? ' ' + SCROLL_NOTE : '') + (meta.codeClicks ? ' ' + CLICK_NOTE : ''));
    if (r.snap) err.detail = (hidden ? hidden.slice(1) + '\n' : '') + 'Page outline:\n' + await lab.evaluate(outlineInPage, 1600).catch(() => '');
    throw err;
  }
  if (empty && ok.length) {
    // the outline of the first page that returned nothing, to fix the selectors in one more call
    const first = ok.find((r) => r.snap);
    if (first) {
      await lab.setContent(first.snap.html, { waitUntil: 'domcontentloaded', timeout: 15000 }).catch(() => {});
      // 0.5.34: only what was actually tried and seen
      const tried = first.render;
      const what = first.snap.kind === 'rendered' ? ' in the rendered page' : first.snap.kind === 'tab' ? ' in the tab' :
        tried?.failed ? ' in the static copy; rendering the page failed: ' + tried.failed :
        tried?.error ? ' in the static copy; in the rendered page the code failed: ' + tried.error :
        tried ? ' in the static copy nor in the rendered page' :
        first.snap.scripts ? ' in the static copy (page scripts did not run; the rendered page was not tried)' : ' in the static copy';
      tail += '\n[nothing ' + (first.hidden ? 'visible ' : '') + 'found' + what + '] Page outline:\n' +
        await lab.evaluate(outlineInPage, 1600).catch(() => '');
    }
  }
  return render(results, { ...meta, tail: hidden + tail });
}

// 0.5.31: the ordinary read suggests a copyable js call instead of the JSON rows example of 0.5.29/0.5.30.
export function labHint(out) {
  return out.replace(/^JSON rows (\{.*\})$/m, (line, json) => {
    try {
      const { selector, fields } = JSON.parse(json);
      const q = (x) => "'" + String(x).replace(/\\/g, '\\\\').replace(/'/g, "\\'") + "'";
      const parts = Object.entries(fields).map(([k, v]) => {
        const m = /^(.*?)@([\w-]+)$/.exec(v);
        const key = /^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k);
        if (!m) return key + ':text(' + q(v) + ',e)';
        return key + ':' + (m[1].trim() ? 'attr(' + q(m[1].trim()) + ',' + q(m[2]) + ',e)' : 'attr(e,' + q(m[2]) + ')');
      });
      return 'js example: return $$(' + q(selector) + ').map(e=>({' + parts.join(',') + '}))';
    } catch { return line; }
  });
}
