// Funzioni eseguite DENTRO la pagina. Playwright le serializza con toString(),
// quindi devono essere autosufficienti (nessun riferimento a variabili esterne).

/**
 * Raccoglie gli elementi interattivi visibili, assegna id stabili (ref) e
 * restituisce una struttura compatta. Nessuna modifica al DOM della pagina:
 * gli id vivono in window.__cb (WeakMap elemento -> id).
 */
export function collectInPage(opts) {
  const prefix = (opts && opts.prefix) || '';
  // numerazione globale per sessione: un documento nuovo riparte da start, cosi' un ref vecchio non puo' mai indicare un elemento diverso
  const S = (window.__cb = window.__cb || { n: (opts && opts.start) || 0, byEl: new WeakMap(), byId: new Map(), bySig: new Map(), seen: false });
  const fresh = !S.seen;
  S.seen = true;

  const STRICT =
    'a[href],button,input:not([type=hidden]),select,textarea,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=tab],[role=menuitem],[role=menuitemcheckbox],[role=menuitemradio],[role=option],[role=switch],[role=combobox],[role=listbox][aria-haspopup]:not([aria-haspopup=false]),[role=textbox],[role=searchbox],[role=slider],[role=treeitem],[contenteditable=""],[contenteditable="true"]';
  const SEL = STRICT + ',[onclick],[tabindex]:not([tabindex="-1"])';
  const CONTAINER = 'a[href],button,[role=button],[role=link],[role=tab],[role=menuitem],[role=option],summary';
  const REGION_SEL =
    'form,dialog,[role=dialog],[role=alertdialog],nav,[role=navigation],header,[role=banner],footer,[role=contentinfo],aside,[role=complementary],fieldset,table,[role=table],[role=grid],[role=menu],[role=toolbar],[role=tablist]';

  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const cut = (s, n) => {
    s = norm(s);
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };
  // confronto multilingue: minuscole e senza accenti (contraseña -> contrasena, bestätigen -> bestatigen)
  const fold = (s) => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // textContent e' molto piu' veloce di innerText; innerText solo se servono gli spazi tra blocchi annidati
  const txt = (e) => (!e ? '' : e.childElementCount === 0 ? e.textContent || '' : e.innerText || e.textContent || '');
  const hasCV = typeof Element.prototype.checkVisibility === 'function';

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    if (hasCV) {
      if (!el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: true })) return false;
    } else {
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || st.visibility === 'collapse') return false;
    }
    const r = el.getBoundingClientRect();
    if (r.width < 1 && r.height < 1) return false;
    if (el.closest && el.closest('[aria-hidden="true"],[inert]')) return false;
    return true;
  };
  const hiddenInputOk = (el) =>
    el.tagName === 'INPUT' && /^(checkbox|radio|file)$/.test(el.type) && el.labels && el.labels[0] && isVisible(el.labels[0]);

  function roleOf(el) {
    const tag = el.tagName.toLowerCase();
    const r = (el.getAttribute('role') || '').toLowerCase();
    if (tag === 'input' && r === 'combobox') return 'combo';
    // menu a tendina disegnato (Choices.js, select personalizzati): div role=listbox che apre l'elenco
    if (r === 'listbox' && el.getAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') return 'combo';
    if (tag === 'input' && r === 'spinbutton') return 'num';
    if (tag === 'input') {
      const t = (el.type || 'text').toLowerCase();
      const m = { checkbox: 'chk', radio: 'rad', password: 'pwd', file: 'file', submit: 'btn', button: 'btn', reset: 'btn', image: 'btn', date: 'date', 'datetime-local': 'date', time: 'date', month: 'date', week: 'date', number: 'num', range: 'range', color: 'color' };
      return m[t] || 'text';
    }
    if (tag === 'select') return 'sel';
    if (tag === 'textarea') return 'area';
    if (tag === 'button') return 'btn';
    if (tag === 'a') return r === 'button' ? 'btn' : 'link';
    if (tag === 'summary') return 'disc';
    const rm = { button: 'btn', link: 'link', checkbox: 'chk', radio: 'rad', tab: 'tab', menuitem: 'menu', menuitemcheckbox: 'menu', menuitemradio: 'menu', option: 'opt', switch: 'sw', combobox: 'combo', textbox: 'text', searchbox: 'text', slider: 'range', treeitem: 'tree' };
    if (rm[r]) return rm[r];
    if (el.isContentEditable) return 'edit';
    return 'clk';
  }

  // id cercato nella stessa radice (shadow DOM) e poi nel documento: alcuni framework (Salesforce Lightning/LWC,
  // Locker) vietano getElementById o querySelector sulle ShadowRoot e lanciano un'eccezione
  function byIdNear(el, id) {
    let root = null;
    try {
      root = el.getRootNode();
    } catch {}
    if (root && root !== document) {
      try {
        if (root.getElementById) return root.getElementById(id);
      } catch {}
      try {
        return root.querySelector('#' + CSS.escape(id));
      } catch {}
    }
    try {
      return document.getElementById(id);
    } catch {
      return null;
    }
  }

  function nameOf(el) {
    const tag = el.tagName.toLowerCase();
    let n = el.getAttribute('aria-label');
    if (!norm(n)) {
      const lb = el.getAttribute('aria-labelledby');
      if (lb) {
        n = lb
          .split(/\s+/)
          .map((i) => txt(byIdNear(el, i)))
          .join(' ');
      }
    }
    if (!norm(n) && el.labels && el.labels.length) n = [...el.labels].map(txt).join(' ');
    // widget che sostituisce un <select> nascosto (Choices.js, select2): etichetta, aria-label o segnaposto del select
    if (!norm(n) && tag !== 'input' && /^(combobox|listbox)$/.test(el.getAttribute('role') || '')) {
      const s = el.querySelector('select');
      if (s) n = (s.labels && s.labels.length ? [...s.labels].map(txt).join(' ') : '') || s.getAttribute('aria-label') || s.getAttribute('placeholder') || '';
    }
    // campo senza etichetta collegata: testo che lo precede nel layout (colonna "Email" accanto al campo) o segnaposto
    // del widget (react-select "Select State"). Con piu' campi nella stessa riga ("Name": nome e cognome) vince il segnaposto.
    // casella o radio senza etichetta: il testo che la segue ("☐ Checkbox 1"), mai quello prima (e' dell'opzione precedente)
    if (!norm(n) && tag === 'input' && /^(checkbox|radio)$/.test(el.type)) n = followText(el);
    else if (!norm(n) && isField(el) && !norm(el.getAttribute('title'))) {
      const v = besideLabel(el, false);
      const ph = norm(el.getAttribute('placeholder') || widgetPlaceholder(el));
      if (v && !(v.shared && ph)) n = ph && !fold(v.text).includes(fold(ph)) && !fold(ph).includes(fold(v.text)) ? cut(v.text, 40) + ' (' + ph + ')' : v.text;
      else if (ph) n = ph;
    }
    if (!norm(n) && tag === 'input' && /^(submit|button|reset)$/.test(el.type)) n = el.value;
    if (!norm(n) && tag === 'input' && el.type === 'image') n = el.alt;
    if (!norm(n) && !/^(input|select|textarea)$/.test(tag)) n = txt(el);
    if (!norm(n) && el.querySelector) {
      const im = el.querySelector('img[alt]');
      if (im) n = im.getAttribute('alt');
    }
    if (!norm(n)) n = el.getAttribute('title') || el.getAttribute('placeholder') || el.getAttribute('alt') || '';
    if (!norm(n) && el.querySelector) n = txt(el.querySelector('svg title')) || '';
    if (!norm(n) && !/^(input|select|textarea)$/.test(tag)) n = el.getAttribute('mattooltip') || el.getAttribute('ng-reflect-message') || el.getAttribute('data-tooltip') || el.getAttribute('data-original-title') || '';
    if (!norm(n) && !/^(input|select|textarea)$/.test(tag)) n = iconName(el);
    else if (norm(n) && !/^(input|select|textarea)$/.test(tag)) {
      // pulsante con sola icona Material: il testo e' la legatura ("expand_more", "delete")
      const lig = ligName(el, n);
      const tip = lig && lig[0] === '~' && (el.getAttribute('mattooltip') || el.getAttribute('ng-reflect-message') || el.getAttribute('title'));
      if (tip) n = tip;
      else if (lig) n = lig;
    }
    if (!norm(n) || (/^(input|select|textarea)$/.test(tag) && /^[\w$-]+(\.[\w$\[\]-]+)+$/.test(norm(n)))) {
      const c = cellLabel(el);
      if (c) n = c;
    }
    if (!norm(n)) n = humanBinding(el.getAttribute('name') || el.getAttribute('id') || '');
    const full = norm(n).replace(/^[\s*:]+|[\s*:]+$/g, '');
    // nome lungo con numeri nella parte che si perderebbe (CAP, prezzo, anno in fondo a un indirizzo o a un titolo):
    // si tiene l'inizio e la fine ("Castle dell'Ovo, Piazzetta Marinari, … Campania, 80132, Italia")
    if (full.length > 60 && /\d/.test(full.slice(59))) {
      const tail = full.slice(-22).replace(/^\S*\s/, '');
      return (full.slice(0, 58 - tail.length).trimEnd() + ' … ' + tail).replace(/"/g, "'");
    }
    return cut(full, 60).replace(/"/g, "'");
  }
  // etichetta completa (non troncata) per l'abbinamento dei parametri
  function nameFull(el) {
    const n = el.getAttribute('aria-label') || (el.labels && el.labels.length ? [...el.labels].map(txt).join(' ') : '') || el.getAttribute('title') || '';
    return norm(n).replace(/^[\s*:]+|[\s*:]+$/g, '').replace(/"/g, "'");
  }

  // ---- etichette visive (campi senza <label for>, layout a colonne di Bootstrap/React) ----
  const FIELD_SEL = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]),select,textarea,[role=combobox],[role=listbox][aria-haspopup]:not([aria-haspopup=false]),[role=textbox],[role=searchbox],[contenteditable=""],[contenteditable="true"]';
  const isField = (el) => !!(el.matches && el.matches(FIELD_SEL));
  const shown = (c) => c.getClientRects().length > 0 || hiddenInputOk(c);
  // testo breve che precede il campo (o il suo gruppo di opzioni) risalendo il layout; null se prima c'e' un altro campo
  function followText(el) {
    for (let s = el.nextSibling, k = 0; s && k < 4; s = s.nextSibling) {
      if (s.nodeType === 3) {
        const t = norm(s.textContent);
        if (t) return t.length <= 60 ? t : '';
        continue;
      }
      if (s.nodeType !== 1) continue;
      k++;
      if (/^(BR|HR|INPUT|SELECT|TEXTAREA|BUTTON|DIV|P|LI|TR|TD|TABLE|UL|OL|SECTION)$/.test(s.tagName) || s.querySelector(FIELD_SEL)) return '';
      const t = norm(txt(s));
      if (t) return t.length <= 60 ? t : '';
    }
    return '';
  }
  // contenitore delle opzioni di un gruppo (il piu' piccolo con almeno due caselle dello stesso tipo e nome)
  function groupBox(el) {
    let sel = 'input[type=' + el.type + ']';
    try {
      if (el.name) sel += '[name="' + CSS.escape(el.name) + '"]';
    } catch {}
    for (let a = el.parentElement, k = 0; a && k < 5; a = a.parentElement, k++) if (a.querySelectorAll(sel).length >= 2) return a;
    return null;
  }
  function besideLabel(el, group, start) {
    let n = start || (group ? el.closest('label') || el : el);
    const same = (c) => group && c.tagName === 'INPUT' && c.type === el.type;
    for (let lv = 0; n && lv < 6; lv++) {
      if (n.matches && n.matches('form,fieldset,body,dialog,[role=dialog],[role=radiogroup],[role=group]')) break;
      for (let s = n.previousSibling, k = 0; s && k < 4; s = s.previousSibling) {
        if (s.nodeType === 3) {
          const t = norm(s.textContent);
          if (!t) continue;
          if (t.length > 60 || t.split(' ').length > 8) return null;
          return mkBeside(t, n.parentElement, el, group);
        }
        if (s.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|BR|HR|NOSCRIPT)$/.test(s.tagName)) continue;
        // segnaposto e valore disegnati dal widget stesso (react-select): non sono l'etichetta
        if (/placeholder|single-?value|multi-?value/i.test(clsOf(s))) continue;
        k++;
        const ctl = (s.matches(FIELD_SEL) ? [s] : [...s.querySelectorAll(FIELD_SEL)]).filter(shown);
        if (ctl.length) {
          if (ctl.every(same)) continue;
          return null;
        }
        if (s.tagName === 'LABEL' && s.htmlFor) {
          const c = byIdNear(el, s.htmlFor);
          if (c && c !== el && !same(c)) return null;
          if (c && (c === el || same(c))) continue;
        }
        if (!isVisible(s)) continue;
        const t = norm(txt(s));
        if (!t) continue;
        if (t.length > 60 || t.split(' ').length > 8) return null;
        return mkBeside(t, n.parentElement, el, group);
      }
      n = n.parentElement;
    }
    return null;
  }
  function mkBeside(t, row, el, group) {
    const text = t.replace(/^[\s*:]+|[\s*:]+$/g, '');
    if (!text) return null;
    let others = 0;
    if (row) for (const c of row.querySelectorAll(FIELD_SEL)) if (c !== el && shown(c) && !(group && c.tagName === 'INPUT' && c.type === el.type) && !(c.closest('[class*=select i],[class*=picker i]') && c.closest('[class*=select i],[class*=picker i]').contains(el))) others++;
    return { text, shared: others > 0 };
  }
  // segnaposto disegnato dal widget (react-select, vue-select): elemento con classe "placeholder" vicino al campo
  function widgetPlaceholder(el) {
    if (!/^(combobox)$/.test(el.getAttribute('role') || '') && !el.getAttribute('aria-autocomplete')) return '';
    for (let a = el.parentElement, k = 0; a && k < 4; a = a.parentElement, k++) {
      const p = [...a.querySelectorAll('[class*=placeholder i]')].find((x) => !x.contains(el) && x.childElementCount === 0 && isVisible(x));
      if (p) return cut(txt(p), 40);
    }
    return '';
  }
  // valore mostrato da un widget di scelta (react-select singolo o multiplo, select2) quando l'input e' vuoto
  function widgetValue(el) {
    const VAL = '[class*=singleValue],[class*=single-value],[class*=multi-value__label],[class*=multiValue__label],.select2-selection__rendered,.select2-selection__choice,.choices__item[data-item]';
    if (el.tagName !== 'INPUT') {
      const own = [...el.querySelectorAll(VAL)].filter(isVisible);
      if (own.length) return own.map((x) => norm(txt(x))).filter(Boolean).join(', ');
    }
    for (let a = el.parentElement, k = 0; a && k < 4; a = a.parentElement, k++) {
      const v = [...a.querySelectorAll(VAL)].filter(isVisible);
      if (v.length) return v.map((x) => norm(txt(x))).filter(Boolean).join(', ');
      if (a.querySelector('[class*=placeholder i]')) break;
    }
    return '';
  }
  const isMulti = (el) => {
    for (let a = el.parentElement, k = 0; a && k < 4; a = a.parentElement, k++) if (/(^|[\s_-])(is-)?multi($|[\s_-]|ple)/i.test(clsOf(a)) || a.getAttribute('aria-multiselectable') === 'true') return true;
    return false;
  };

  // pulsanti con sola icona: nome dedotto dalle classi (marcato con ~ perche' e' una stima)
  const ICONS = [['trash', 'elimina'], ['delete', 'elimina'], ['bin', 'elimina'], ['remove', 'rimuovi'], ['close', 'chiudi'], ['times', 'chiudi'], ['xmark', 'chiudi'],
    ['edit', 'modifica'], ['pencil', 'modifica'], ['search', 'cerca'], ['magnif', 'cerca'], ['download', 'scarica'], ['upload', 'carica'], ['print', 'stampa'],
    ['plus', 'aggiungi'], ['add', 'aggiungi'], ['save', 'salva'], ['floppy', 'salva'], ['eye', 'visualizza'], ['view', 'visualizza'], ['settings', 'impostazioni'],
    ['gear', 'impostazioni'], ['cog', 'impostazioni'], ['bars', 'menu'], ['hamburger', 'menu'], ['menu', 'menu'], ['user', 'utente'], ['info', 'info'],
    ['help', 'aiuto'], ['question', 'aiuto'], ['home', 'home'], ['arrow-left', 'indietro'], ['chevron-left', 'indietro'], ['arrow-right', 'avanti'],
    ['chevron-right', 'avanti'], ['paper-plane', 'invia'], ['send', 'invia'], ['refresh', 'aggiorna'], ['sync', 'aggiorna'], ['filter', 'filtra'],
    ['calendar', 'calendario'], ['copy', 'copia'], ['share', 'condividi'], ['logout', 'esci'], ['sign-out', 'esci'], ['check', 'conferma']];
  function iconName(el) {
    const parts = [el, ...(el.querySelectorAll ? el.querySelectorAll('svg,i,span,use,img,mat-icon') : [])].slice(0, 6);
    const cls = parts.map((e) => [e.getAttribute('class'), e.getAttribute('href'), e.getAttribute('xlink:href'), e.getAttribute('data-icon'), e.getAttribute('src'), e.getAttribute('svgicon'), e.getAttribute('data-mat-icon-name'), e.getAttribute('fonticon')].join(' ')).join(' ').toLowerCase();
    for (const [k, v] of ICONS) if (new RegExp('(^|[^a-z])' + k).test(cls)) return '~' + v;
    return '';
  }
  // legature Material Icons / Symbols: testo dell'icona tradotto in un nome leggibile
  const LIG = { expand_more: 'espandi', expand_less: 'comprimi', keyboard_arrow_down: 'espandi', keyboard_arrow_up: 'comprimi', keyboard_arrow_right: 'espandi',
    chevron_right: 'avanti', chevron_left: 'indietro', arrow_drop_down: 'apri', more_vert: 'altre azioni', more_horiz: 'altre azioni', delete: 'elimina',
    delete_outline: 'elimina', edit: 'modifica', create: 'modifica', visibility: 'visualizza', remove_red_eye: 'visualizza', search: 'cerca', close: 'chiudi',
    clear: 'chiudi', add: 'aggiungi', add_circle: 'aggiungi', remove: 'rimuovi', file_download: 'scarica', download: 'scarica', get_app: 'scarica',
    file_upload: 'carica', upload: 'carica', attach_file: 'allega', print: 'stampa', info: 'info', help: 'aiuto', save: 'salva', send: 'invia',
    refresh: 'aggiorna', filter_list: 'filtra', content_copy: 'copia', menu: 'menu', home: 'home', settings: 'impostazioni', logout: 'esci',
    check: 'conferma', done: 'conferma', open_in_new: 'apri in nuova scheda', description: 'documento', picture_as_pdf: 'pdf', list: 'elenco', history: 'storico' };
  function ligName(el, n) {
    const t = norm(n);
    if (!/^[a-z][a-z0-9]*(_[a-z0-9]+)*( [a-z][a-z0-9]*(_[a-z0-9]+)*)?$/.test(t) || !el.querySelector) return '';
    const ic = el.querySelector('mat-icon,.mat-icon,.material-icons,.material-icons-outlined,.material-symbols-outlined,.material-symbols-rounded');
    if (!ic) return '';
    const rest = norm(txt(el).replace(norm(txt(ic)), ''));
    if (rest) return rest;
    const k = norm(txt(ic));
    return LIG[k] ? '~' + LIG[k] : '~' + k.replace(/_/g, ' ');
  }
  // binding Angular/JSF come nome ("ricercaAttivitaViewComponent.idPiano"): ultima parte resa leggibile
  function humanBinding(s) {
    s = norm(s);
    if (!/^[\w$-]+([.:][\w$\[\]-]+)+$/.test(s)) return s;
    const last = s.split(/[.:]/).pop().replace(/\[\d*\]/g, '');
    return last.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
  }
  // campo in una tabella senza <label>: testo della cella a sinistra o dell'intestazione della stessa colonna
  function cellLabel(el) {
    const td = el.closest && el.closest('td,th,[role=gridcell],[role=cell],mat-cell');
    if (!td) return '';
    for (let s = td.previousElementSibling, k = 0; s && k < 2; s = s.previousElementSibling, k++) {
      if (s.querySelector('input,select,textarea,button')) break;
      const t = norm(txt(s));
      if (t) return cut(t.replace(/[\s*:]+$/, ''), 40);
    }
    const own = [...td.childNodes].filter((c) => c.nodeType === 3).map((c) => norm(c.textContent)).join(' ');
    if (norm(own)) return cut(norm(own).replace(/[\s*:]+$/, ''), 40);
    const tr = td.parentElement;
    const tb = tr && tr.closest('table');
    if (tb && td.cellIndex >= 0) {
      const head = tb.querySelector('thead tr') || (tr.previousElementSibling && tr.previousElementSibling.tagName === 'TR' ? tr.previousElementSibling : null);
      const h = head && head !== tr && head.cells[td.cellIndex];
      if (h && !h.querySelector('input,select,textarea')) {
        const t = norm(txt(h));
        if (t) return cut(t.replace(/[\s*:]+$/, ''), 40);
      }
    }
    return '';
  }

  // regioni (form, dialog, nav, tabelle...) per raggruppare le righe
  const regionMap = new Map();
  const regions = [];
  const KIND = { form: 'form', dialog: 'dlg', nav: 'nav', header: 'hdr', footer: 'ftr', aside: 'aside', fieldset: 'fs', table: 'tbl' };
  const ROLEKIND = { dialog: 'dlg', alertdialog: 'dlg', navigation: 'nav', banner: 'hdr', contentinfo: 'ftr', complementary: 'aside', table: 'tbl', grid: 'tbl', menu: 'menu', toolbar: 'tools', tablist: 'tabs', search: 'search' };
  const LOW_SEL = 'nav,header,footer,aside,[role=navigation],[role=banner],[role=contentinfo],[role=complementary]';
  function closestRegion(el) {
    let n = el;
    while (n) {
      const r = n.closest && n.closest(REGION_SEL);
      if (r) return r;
      const root = n.getRootNode && n.getRootNode();
      n = root && root.host ? root.host : null;
    }
    return null;
  }
  function regionIdx(el) {
    const r = closestRegion(el);
    if (!r) return -1;
    if (regionMap.has(r)) return regionMap.get(r);
    const tag = r.tagName.toLowerCase();
    const role = (r.getAttribute('role') || '').toLowerCase();
    const kind = ROLEKIND[role] || KIND[tag] || tag;
    const lb = r.getAttribute('aria-labelledby');
    let nm = r.getAttribute('aria-label') || (lb ? txt(document.getElementById(lb)) : '');
    if (!nm && tag === 'fieldset') nm = txt(r.querySelector('legend'));
    if (!nm && tag === 'form') nm = r.getAttribute('name') || r.getAttribute('id') || '';
    if (!nm && (tag === 'dialog' || /dialog/.test(role))) nm = txt(r.querySelector('h1,h2,h3,[role=heading]'));
    const i = regions.length;
    const inMain = !!r.closest('main,[role=main]');
    regions.push({ kind, name: cut(nm, 30).replace(/"/g, "'"), low: !inMain && !!r.closest(LOW_SEL) });
    regionMap.set(r, i);
    return i;
  }

  const all = [];
  const seen = new Set();
  (function gather(root) {
    let found, kids;
    try {
      found = root.querySelectorAll(SEL);
      kids = root.querySelectorAll('*');
    } catch {
      return; // ShadowRoot con metodi vietati (Locker/LWC): si salta solo quel ramo
    }
    // con lo shadow DOM "sintetico" (LWC) lo stesso nodo puo' comparire sia nel documento sia nella ShadowRoot
    found.forEach((e) => {
      if (!seen.has(e)) {
        seen.add(e);
        all.push(e);
      }
    });
    kids.forEach((e) => {
      let sr = null;
      try {
        sr = e.shadowRoot;
      } catch {}
      if (sr) gather(sr);
    });
  })(document);
  const inc = new Set(all);

  // riquadri interni scorsi dalla pagina (scrollTop alto: catalogo ad albero aperto sul nodo scelto): gli elementi
  // sopra la parte in vista si segnano (up) e la vista li mette dopo
  const scrolled = [];
  {
    const cs = document.querySelectorAll('div,section,ul,nav,aside,main,article');
    for (let i = 0; i < Math.min(cs.length, 4000) && scrolled.length < 5; i++) {
      const c = cs[i];
      if (c.scrollTop > 300 && c.scrollHeight > c.clientHeight + 50) scrolled.push({ c, top: c.getBoundingClientRect().top });
    }
  }
  const upOf = (el) => {
    if (!scrolled.length) return 0;
    for (const x of scrolled) if (x.c.contains(el)) return el.getBoundingClientRect().bottom < x.top - 4 ? 1 : 0;
    return 0;
  };

  // <a class="btn">More</a> senza href ne' ruolo, con un gestore JS: e' un comando, prima non era elencato
  {
    const cand = document.querySelectorAll('a:not([href])');
    for (let i = 0; i < Math.min(cand.length, 400); i++) {
      const e = cand[i];
      if (inc.has(e) || (e.parentElement && e.parentElement.closest(STRICT))) continue;
      const t = (e.innerText || '').trim();
      if (!t || t.length > 60) continue;
      if (!/\b(btn|button)\b/i.test(e.getAttribute('class') || '') && getComputedStyle(e).cursor !== 'pointer') continue;
      if (!isVisible(e)) continue;
      seen.add(e);
      all.push(e);
      inc.add(e);
    }
  }

  // righe e celle cliccabili senza ruolo (tabelle Angular Material/PrimeNG: si clicca la riga per espanderla)
  const rowsC = new Set();
  {
    const ROWISH = /^(TR|MAT-ROW|TD|MAT-CELL|MAT-ICON|MAT-EXPANSION-PANEL-HEADER)$/;
    const cand = document.querySelectorAll('tr,[role=row],mat-row,.mat-row,.mat-mdc-row,td,[role=gridcell],mat-cell,mat-icon,.mat-icon,.material-icons,mat-expansion-panel-header,[aria-expanded]');
    const lim = Math.min(cand.length, 1500);
    const found = [];
    for (let i = 0; i < lim; i++) {
      const e = cand[i];
      if (inc.has(e) || (e.parentElement && e.parentElement.closest(STRICT))) continue;
      const exp = e.hasAttribute('aria-expanded');
      let ptr = false;
      if (!exp) {
        const cs = getComputedStyle(e);
        ptr = cs.cursor === 'pointer' && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer');
        if (!ptr) continue;
      }
      if (!ROWISH.test(e.tagName) && !/row|cell|icon/i.test(e.getAttribute('role') || e.getAttribute('class') || '') && !exp) continue;
      if (exp && !ROWISH.test(e.tagName) && e.querySelector(STRICT)) continue;
      if (!isVisible(e)) continue;
      found.push(e);
    }
    // piu' celle cliccabili nella stessa riga: un solo ref per la riga
    const byTr = new Map();
    for (const e of found) if (e.tagName === 'TD' || e.tagName === 'MAT-CELL') {
      const tr = e.parentElement;
      if (tr) byTr.set(tr, (byTr.get(tr) || 0) + 1);
    }
    for (const [tr, n] of byTr) if (n >= 2 && !inc.has(tr)) {
      for (let i = found.length - 1; i >= 0; i--) if (found[i].parentElement === tr && /^(TD|MAT-CELL)$/.test(found[i].tagName)) found.splice(i, 1);
      found.push(tr);
    }
    for (const e of found) if (!found.some((o) => o !== e && o.contains(e))) {
      rowsC.add(e);
      seen.add(e);
      all.push(e);
      inc.add(e);
    }
  }
  function rowName(el) {
    if (el.tagName === 'TR' || el.tagName === 'MAT-ROW' || el.getAttribute('role') === 'row' || /(^|\s)mat(-mdc)?-row/.test(el.getAttribute('class') || '')) {
      const cells = [...el.querySelectorAll('td,th,[role=cell],[role=gridcell],mat-cell')].filter((c) => !c.querySelector('input,select,textarea,button'));
      const parts = cells.map((c) => {
        const t = norm(txt(c));
        const ic = c.querySelector('mat-icon,.mat-icon,.material-icons');
        return ic && norm(txt(ic)) === t ? '' : t;
      }).filter(Boolean);
      if (parts.length) return cut(parts.slice(0, 4).join(' · '), 60).replace(/"/g, "'");
    }
    const ic = el.matches('mat-icon,.mat-icon,.material-icons') ? el : null;
    if (ic) {
      const k = norm(txt(ic));
      return ic.getAttribute('aria-label') || ic.getAttribute('mattooltip') || (LIG[k] ? '~' + LIG[k] : k ? '~' + k.replace(/_/g, ' ') : '') || iconName(ic);
    }
    return nameOf(el);
  }
  // modale: se presente, mostriamo solo i suoi elementi
  let modalEl = null;
  let modalLabel = '';
  document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal="true"]').forEach((d) => {
    if (!isVisible(d)) return;
    let modal = false;
    try {
      modal = d.matches(':modal');
    } catch (e) {}
    if (!modal && d.getAttribute('aria-modal') === 'true') modal = true;
    if (!modal) {
      const st = getComputedStyle(d);
      const r = d.getBoundingClientRect();
      if (st.position === 'fixed' && r.width * r.height > 0.25 * innerWidth * innerHeight) modal = true;
    }
    // pubblicita' a tutto schermo (Google "rewarded"/"vignette"): non e' una finestra della pagina, gli elementi restano
    if (modal && (/#goog_rewarded|#google_vignette/.test(location.hash) || /^(advertisement|annuncio|pubblicit|anzeige|publicit|sponsor)/i.test((d.getAttribute('aria-label') || '').trim()) || d.querySelector('iframe[src*="googlesyndication"],iframe[src*="doubleclick"],iframe[id^="aswift"]'))) modal = false;
    if (modal) {
      modalEl = d;
      modalLabel = cut(d.getAttribute('aria-label') || txt(d.querySelector('h1,h2,h3,[role=heading]')), 40);
    }
  });

  // azioni con effetti: parole forti ovunque nel nome, oppure submit non di navigazione/ricerca
  // regole applicate a testo senza accenti: it, en, fr, es, de, pt
  const STRONG = /(invi[ao]\b|invio|inoltr|trasmett|protocoll|conferm|\bpaga|pagament|acquist|elimin|cancell|rimuov|pubblic|\bfirm[ao]\b|\bsalva|approv|autorizz|submit|\bsend\b|confirm|\bpay\b|purchase|\bbuy\b|checkout|delete|remove|publish|\bsign\b|\bsave\b|place order|\btrash\b|envoyer|soumettre|confirmer|valider|supprimer|payer|acheter|commander|enregistrer|publier|signer|enviar|confirmar|eliminar|borrar|pagar|comprar|guardar|publicar|firmar|excluir|apagar|assinar|absenden|\bsenden|bestatigen|loschen|entfernen|bezahlen|zahlungspflichtig|kaufen|bestellen|speichern|veroffentlichen|unterschreiben|einreichen)/;
  const ACC = /^(accett|accept|agree|acconsent|j.?accepte|accepter|acepto|aceptar|aceito|aceitar|akzeptier|zustimm|einverstanden|ich stimme)/;
  const NAVW = /^(avanti|continua|prosegui|successiv|next|cerca|ricerca|search|filtra|applica|vai\b|go\b|calcol|calcul|comput|convert|berechn|umrechn|encrypt|decrypt|encode|decode|cipher|decipher|cifra|decifra|codifica|decodifica|translate|traduci|solve|risolvi|simplify|semplifica|beautify|minify|format(ta)?\b|mostra|visualizza|indietro|back|precedente|accedi|login|log in|sign in|entra|ok\b|suivant|continuer|rechercher|chercher|retour|precedent|connexion|se connecter|siguiente|continuar|buscar|atras|anterior|iniciar sesion|entrar|proximo|seguinte|pesquisar|voltar|weiter|fortfahren|suchen|zuruck|anmelden|einloggen)/;
  const LOGIN = /^(sign in|log in|signin|login|accedi|anmelden|se connecter|iniciar sesion|entrar)\b/;
  const TERMS = /(accett|accept|agree|acconsent|consens|consent|dichiar|termini|condizioni|privacy|trattamento|conditions|declare|acepto|terminos|condiciones|consentimiento|datenschutz|einwillig|zustimm|akzeptier|bedingungen|aceito|termos|declaro|je declare|ich bestatige|erklare|rgpd|gdpr|dsgvo)/;
  // modulo di ricerca, oppure modulo GET dichiarato (calcolatori, filtri, conversioni): l'invio legge, non modifica nulla
  const isSearchForm = (f) => !!f && (f.getAttribute('role') === 'search' || !!f.querySelector('input[type=search]') || /cerca|ricerca|search|filtr|recherch|buscar|such|pesquis/.test(fold(f.getAttribute('aria-label'))) || (f.getAttribute('method') || '').trim().toLowerCase() === 'get');

  // gruppi (righe di tabella, elementi di lista, card) per dare contesto ai nomi ripetuti
  const grpMap = new Map();
  const groups = [];
  const GROUP_STOP = /^(FORM|FIELDSET|MAIN|BODY|HTML|NAV|HEADER|FOOTER|TABLE|TBODY|UL|OL)$/;
  // link/pulsanti generici ripetuti nelle card ("Leggi tutto", "Dettagli"): il titolo della card li distingue
  const GENERIC_ACT = /^(leggi( tutto| di piu| l'articolo| altro)?|continua( a leggere)?|dettagli|dettaglio|vedi( tutto| dettagli| di piu| offerta)?|scopri( di piu)?|visualizza|apri|modifica|mostra|more|read more|details?|view( details| more)?|see more|learn more|edit|open|show|mehr( lesen)?|details anzeigen|en savoir plus|lire la suite|voir|ver mas|leer mas|saiba mais|ver detalhes)$/;
  const CARD_TITLE = 'h2,h3,h4,h5,h6,[role=heading],[class*="title" i],[class*="titolo" i],[class*="name" i],strong,b';
  function cardOf(el) {
    let a = el.parentElement;
    for (let k = 0; a && k < 6 && !GROUP_STOP.test(a.tagName); k++, a = a.parentElement) {
      const n = a.querySelectorAll(SEL).length;
      if (n > 8) return null;
      const h = [...a.querySelectorAll(CARD_TITLE)].find((t) => !t.contains(el) && !el.contains(t) && norm(txt(t)).length >= 3);
      if (h) return { g: a, h };
    }
    return null;
  }
  // contesto di sezione di un campo: legend del fieldset, gruppo con aria-labelledby/aria-label, oppure il titolo
  // h1-h4 che lo precede (solo se la pagina ha piu' sezioni). Risale anche fuori dallo Shadow DOM.
  const upEl = (e) => e.parentElement || (e.parentNode && e.parentNode.host) || null;
  const topOf = (e) => {
    let r = e;
    for (let k = 0; k < 10; k++) {
      const root = r.getRootNode && r.getRootNode();
      if (!root || root === document || !root.host) break;
      r = root.host;
    }
    return r;
  };
  let HEADS = null;
  function sectionOf(el) {
    for (let a = upEl(el), k = 0; a && k < 15 && a !== document.body; a = upEl(a), k++) {
      if (a.tagName === 'FIELDSET') {
        const l = [...a.children].find((c) => c.tagName === 'LEGEND');
        if (l && norm(txt(l))) return txt(l);
      }
      const r = a.getAttribute && a.getAttribute('role');
      if (r === 'group' || r === 'region' || a.tagName === 'SECTION' || a.tagName === 'FIELDSET') {
        const lb = a.getAttribute('aria-labelledby');
        if (lb) {
          const root = a.getRootNode();
          const t = norm(lb.split(/\s+/).map((id) => { const n = root.getElementById ? root.getElementById(id) : document.getElementById(id); return n ? txt(n) : ''; }).join(' '));
          if (t) return t;
        }
        const al = norm(a.getAttribute('aria-label'));
        if (al) return al;
      }
    }
    if (!HEADS) HEADS = [...document.querySelectorAll('h1,h2,h3,h4,[role=heading]')].filter((h) => norm(txt(h)));
    if (HEADS.length < 2) return '';
    const t = topOf(el);
    let best = null;
    for (const h of HEADS) {
      if (h.contains(t)) continue;
      if (h.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING) best = h;
      else break;
    }
    return best ? txt(best) : '';
  }
  function groupOf(el, generic) {
    let g = el.closest && el.closest('tr,[role=row],li,article');
    let head = null;
    if (!g) {
      let a = el.parentElement;
      for (let k = 0; a && k < 4 && !GROUP_STOP.test(a.tagName); k++, a = a.parentElement) {
        if (a.querySelector('h2,h3,h4,h5,h6,[role=heading]') && a.querySelectorAll(SEL).length <= 6) {
          g = a;
          break;
        }
      }
    }
    if (!g && generic) {
      const c = cardOf(el);
      if (c) {
        g = c.g;
        head = c.h;
      }
    }
    if (!g || g === el) return -1;
    if (grpMap.has(g)) return grpMap.get(g);
    let label;
    if (g.tagName === 'TR' || g.getAttribute('role') === 'row') {
      const cells = [...g.querySelectorAll('td,th,[role=cell],[role=gridcell]')].filter((c) => !c.querySelector(SEL));
      label = cells.slice(0, 4).map((c) => norm(txt(c))).filter(Boolean).join(' · ');
    } else {
      const h = head || g.querySelector('h2,h3,h4,h5,h6,[role=heading]');
      label = h ? txt(h) : txt(g);
    }
    const i = groups.length;
    groups.push(cut(label, 70).replace(/"/g, "'"));
    grpMap.set(g, i);
    return i;
  }
  const CRED_AC = /(cc-(number|csc|exp|name)|one-time-code|current-password|new-password)/;
  const CRED_ID = /(passw|pwd|kennwort|contrasena|mot.?de.?passe|senha|\bclave\b|cvv|cvc|\bcsc\b|prufziffer|iban|\botp\b|\bpin\b|\btan\b|card.?(number|no)|numero.?carta|numero.?de.?tarjeta|numero.?de.?carte|kartennummer|numero.?do.?cartao|codice.?di.?sicurezza|security.?code)/;
  const PII_ID = /(codice.?fiscale|fiscal.?code|tax.?id|\bssn\b|passport|passaporto|carta.?d.?identit|\bdni\b|\bnie\b|\bnif\b|\bcpf\b|steuer.?id|steuernummer|personalausweis|reisepass|pasaporte|passeport|carte.?d.?identite|numero.?fiscal|securite.?sociale|sozialversicherung)/;
  // esito di un campo come lo vede l'utente (bordo verde/rosso, "codice applicato"): classi del campo o dei contenitori
  // vicini e messaggio collegato. I suggerimenti fissi ("formato gg/mm") non vengono riportati.
  const OKC = /(^|[\s_-])(is-|has-)?(valid|success|succeeded|applied|verified|accepted)($|[\s_-])/i;
  const BADC = /(^|[\s_-])(is-|has-)?(invalid|error|danger|failed)($|[\s_-])/i;
  const STATEC = /(error|invalid|success|valid|danger|applied|feedback)/i;
  const clsOf = (n) => (typeof n.className === 'string' ? n.className : '');
  function fieldState(el) {
    let ok = false;
    let bad = false;
    for (let n = el, k = 0; n && k < 3; n = n.parentElement, k++) {
      const c = clsOf(n);
      if (BADC.test(c)) {
        bad = true;
        break;
      }
      if (OKC.test(c)) {
        ok = true;
        break;
      }
      if (n.matches('form,fieldset')) break;
    }
    let msg = '';
    let mcls = '';
    const take = (m, strict) => {
      if (msg || !m || !isVisible(m)) return;
      if (strict && !(ok || bad || STATEC.test(clsOf(m)) || m.matches('[role=alert],[role=status],[aria-live]'))) return;
      msg = norm(txt(m));
      mcls = clsOf(m) + (m.matches('[role=alert]') ? ' error' : '');
    };
    for (const id of ((el.getAttribute('aria-errormessage') || '') + ' ' + (el.getAttribute('aria-describedby') || '')).split(/\s+/)) if (id) take(document.getElementById(id), true);
    for (let n = el, k = 0; n && k < 3 && !msg; n = n.parentElement, k++) {
      for (let s = n.nextElementSibling, j = 0; s && j < 2 && !msg; s = s.nextElementSibling, j++) {
        if (s.matches(SEL) || s.querySelector(SEL)) break;
        if (STATEC.test(clsOf(s)) || s.matches('[role=alert],[role=status],[aria-live]')) take(s, true);
      }
      if (n.matches('form,fieldset')) break;
    }
    if (msg && !ok && !bad) {
      if (/(error|invalid|danger)/i.test(mcls)) bad = true;
      else if (/(success|valid|applied)/i.test(mcls)) ok = true;
    }
    return { ok, bad, msg: cut(msg, 80).replace(/"/g, "'") };
  }

  // etichetta di un gruppo di radio: testo che precede la prima opzione del gruppo (es. "Ruolo *") o la legenda
  function radioGroupLabel(el) {
    const fs = el.closest && el.closest('fieldset,[role=radiogroup]');
    if (fs && fs.getAttribute('role') === 'radiogroup') return cut(fs.getAttribute('aria-label') || '', 40);
    let n = el.closest('label') || el;
    for (let k = 0; n && k < 6; k++) {
      n = n.previousElementSibling;
      if (!n) break;
      if (n.matches('label') && n.querySelector('input[type=radio]')) continue;
      if (n.matches('input[type=radio]')) continue;
      const t = norm(n.textContent);
      if (t && !n.querySelector('input,select,textarea')) return cut(t.replace(/[\s*:]+$/, ''), 40);
    }
    return fs ? cut(txt(fs.querySelector('legend')), 40) : '';
  }
  // etichetta di un gruppo di campi (es. "Data di partenza" sopra i menu giorno / mese / anno)
  function partGroupLabel(el) {
    const g = el.closest && el.closest('[role=group]');
    if (g && g.getAttribute('aria-label')) return cut(g.getAttribute('aria-label'), 40);
    let n = el;
    for (let lv = 0; n && lv < 3; lv++, n = n.parentElement) {
      let s = n.previousElementSibling;
      for (let k = 0; s && k < 5; k++, s = s.previousElementSibling) {
        if (s.matches('input,select,textarea,button')) continue;
        if (s.querySelector('input,select,textarea')) break;
        const t = norm(s.textContent);
        if (t) return cut(t.replace(/[\s*:]+$/, ''), 40);
      }
    }
    return '';
  }
  // elemento coperto da un overlay fisso (banner, barra, maschera): segnalato come "cop"
  const vw = innerWidth;
  const vh = innerHeight;
  function deepHit(x, y) {
    let h = document.elementFromPoint(x, y);
    while (h && h.shadowRoot) {
      const inner = h.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === h) break;
      h = inner;
    }
    return h;
  }
  function covered(el, r) {
    if (r.bottom <= 0 || r.top >= vh || r.right <= 0 || r.left >= vw || r.width < 2 || r.height < 2) return false;
    const h = deepHit(Math.min(vw - 1, Math.max(0, r.left + r.width / 2)), Math.min(vh - 1, Math.max(0, r.top + r.height / 2)));
    if (!h || h === el || el.contains(h) || h.contains(el)) return false;
    if (h.tagName === 'LABEL' && h.control === el) return false;
    for (let a = h, k = 0; a && k < 8; a = a.parentElement, k++) {
      const pos = getComputedStyle(a).position;
      if (pos === 'fixed' || pos === 'sticky') return true;
    }
    return false;
  }

  // input file nascosto dietro un'area "trascina qui": il ref va all'input, il nome viene dall'area visibile
  const big = (r) => r.width * r.height > 0.6 * vw * vh;
  function dropZoneOf(el) {
    if (el.tagName !== 'INPUT' || el.type !== 'file' || isVisible(el)) return null;
    for (let a = el.parentElement, k = 0; a && k < 6 && a !== document.body; a = a.parentElement, k++) {
      if (!isVisible(a)) continue;
      const r = a.getBoundingClientRect();
      if (r.width >= 40 && r.height >= 20 && !big(r)) return a;
    }
    return null;
  }

  // aree cliccabili senza ref (cursore a mano, zone di trascinamento): cercate solo su richiesta, poi ricordate
  const areas = S.areas || (S.areas = new Set());
  for (const e of areas) if (!e.isConnected) areas.delete(e);
  if (opts && opts.areas) {
    const els = document.body ? document.body.getElementsByTagName('*') : [];
    const lim = Math.min(els.length, 8000);
    const found = [];
    const visCtl = (e) => [...e.querySelectorAll(STRICT)].some((c) => isVisible(c) && !(c.tagName === 'INPUT' && c.type === 'file'));
    for (let i = 0; i < lim; i++) {
      const e = els[i];
      if (inc.has(e) || areas.has(e) || /^(SCRIPT|STYLE|NOSCRIPT|LABEL|OPTION|svg|path|g|use)$/.test(e.tagName)) continue;
      const cs = getComputedStyle(e);
      const pointer = cs.cursor === 'pointer' && !(e.parentElement && getComputedStyle(e.parentElement).cursor === 'pointer');
      const cls = (typeof e.className === 'string' ? e.className : e.getAttribute('class') || '') + ' ' + (e.id || '');
      const drop = /drop.?zone|drag.?(and.?|n.?|&.?)?drop|file.?drop|drop.?area|upload.?(area|zone|box)|uploader/i.test(cls) || e.hasAttribute('ondrop');
      const canv = e.tagName === 'CANVAS';
      if (!pointer && !drop && !canv) continue;
      if (!isVisible(e) || e.closest(STRICT) || visCtl(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width < 12 || r.height < 12 || (big(r) && !canv) || ((drop || canv) && !pointer && (r.width < 60 || r.height < 30))) continue;
      found.push(e);
    }
    for (const e of found) if (!found.some((o) => o !== e && o.contains(e))) areas.add(e);
    for (const e of areas) if (!seen.has(e)) {
      seen.add(e);
      all.push(e);
    }
  } else for (const e of areas) if (e.isConnected && !seen.has(e)) {
    seen.add(e);
    all.push(e);
  }
  function areaName(el) {
    let n = nameOf(el);
    if (n && n !== el.id) return n;
    const im = el.querySelector('img');
    const src = im && (im.getAttribute('src') || '').split(/[?#]/)[0].split('/').pop();
    const bg = getComputedStyle(el).backgroundImage;
    const bgf = bg && bg !== 'none' && (bg.match(/url\("?([^")]+)/) || [])[1];
    const hint = el.tagName === 'CANVAS' ? 'canvas' : (src || (bgf || '').split(/[?#]/)[0].split('/').pop() || '').slice(0, 40);
    const r = el.getBoundingClientRect();
    const pos = `${Math.round(r.width)}x${Math.round(r.height)} @${(Math.min(1, Math.max(0, (r.left + r.width / 2) / vw))).toFixed(2)},${(Math.min(1, Math.max(0, (r.top + r.height / 2) / vh))).toFixed(2)}`;
    return (hint ? '~' + hint + ' ' : '') + pos;
  }

  const occ = new Map();
  const newSig = new Map();
  const items = [];
  for (const el of all) {
    if (modalEl && !modalEl.contains(el)) continue;
    const tag = el.tagName.toLowerCase();
    const formCtl = /^(input|select|textarea)$/.test(tag);
    const isArea = areas.has(el);
    const dz = !isArea && formCtl && dropZoneOf(el);
    if (!(isVisible(el) || hiddenInputOk(el) || dz)) continue;
    const role = isArea ? 'area' : roleOf(el);
    if (!formCtl && !isArea) {
      const p = el.parentElement && el.parentElement.closest(CONTAINER);
      if (p && p !== el && inc.has(p)) continue;
    }
    const isRow = rowsC.has(el);
    if (role === 'clk' && !isRow && el.querySelector && el.querySelector(STRICT)) continue;
    let name = isArea ? areaName(el) : isRow ? rowName(el) : nameOf(el);
    if (dz && !el.getAttribute('aria-label') && !(el.labels && el.labels.length)) name = cut(txt(dz), 60).replace(/"/g, "'") || name || 'area di caricamento';
    if (role === 'clk' && (!name || (!isRow && name.length > 50 && el.children.length > 3))) continue;

    const flags = [];
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') flags.push('off');
    if (el.required || el.getAttribute('aria-required') === 'true') flags.push('req');
    if (el.readOnly) flags.push('ro');
    let inv = el.getAttribute('aria-invalid') === 'true';
    try {
      if (!inv && el.matches(':user-invalid')) inv = true;
    } catch (e) {}
    if (inv) flags.push('inv');
    const fst = formCtl || role === 'edit' || role === 'combo' ? fieldState(el) : null;
    if (fst) {
      if (fst.bad && !inv) flags.push('inv');
      else if (fst.ok && !inv) flags.push('ok');
    }
    if (!formCtl || isVisible(el)) {
      const r = el.getBoundingClientRect();
      if (covered(el, r)) flags.push('cop');
    }
    const ex = el.getAttribute('aria-expanded');
    if (ex) flags.push(ex === 'true' ? 'exp' : 'col');
    const cur = el.getAttribute('aria-current');
    if (el.getAttribute('aria-selected') === 'true' || el.getAttribute('aria-pressed') === 'true' || (cur && cur !== 'false')) flags.push('on');

    let value = '';
    let checked;
    let options;
    if (role === 'chk' || role === 'rad' || role === 'sw') {
      checked = typeof el.checked === 'boolean' ? el.checked : el.getAttribute('aria-checked') === 'true';
    } else if (role === 'pwd') {
      value = el.value ? 'set' : '';
    } else if (role === 'sel') {
      value = [...el.selectedOptions].map((o) => cut(o.label || o.text, 40)).join(',');
      options = el.options.length <= 8 ? [...el.options].map((o) => cut(o.label || o.text, 40).replace(/\|/g, '/')) : el.options.length;
    } else if (role === 'file') {
      value = el.files && el.files.length ? el.files.length + ' file' : '';
    } else if (formCtl) {
      value = cut(el.value || (role === 'combo' ? widgetValue(el) : ''), 30);
    } else if (role === 'combo') {
      value = cut(widgetValue(el), 30);
    } else if (role === 'edit') {
      value = cut(txt(el), 30);
    }

    // sensibilita: x = credenziali/pagamento (mai compilabile), p = identificativo, c = azione che richiede conferma
    const ac = el.getAttribute('autocomplete') || '';
    // simboli davanti al testo del pulsante ("= Calculate", "» Avanti", "✓ Invia") non contano per riconoscerlo
    const fname = fold(name).replace(/^[^\p{L}\p{N}]+/u, '');
    const idn = fold([el.getAttribute('name'), el.id, ac, name].join(' '));
    let s = '';
    if (formCtl || role === 'edit' || role === 'combo') {
      if (role === 'pwd' || CRED_AC.test(fold(ac)) || CRED_ID.test(idn)) s = 'x';
      else if (PII_ID.test(idn)) s = 'p';
    }
    if (/^(btn|link|clk|menu|area)$/.test(role) && !isRow) {
      const isSubmit = (tag === 'button' || tag === 'input') && el.type === 'submit' && !!el.form;
      if ((STRONG.test(fname) && !LOGIN.test(fname)) || ACC.test(fname)) s = 'c';
      else if (isSubmit && !NAVW.test(fname) && !isSearchForm(el.form)) s = 'c';
      // apre un menu/finestra o modifica un contatore locale: nessun invio, niente conferma
      if (s === 'c' && !isSubmit && !ACC.test(fname)) {
        const opener = (el.getAttribute('aria-haspopup') && el.getAttribute('aria-haspopup') !== 'false') || el.hasAttribute('aria-expanded');
        const stepper = /^(rimuov|togli|remove|entfernen|quitar|retirer)/.test(fname) && /(passegger|passenger|viaggiator|travel+er|adult|bambin|child|infant|neonat|ospit|guest|person|camer|room|quantit|quantity|passagier|reisend|gast|pasajer|voyageur|bagagl|luggage|bag)/.test(fname);
        if (opener || stepper) s = '';
      }
    }
    if ((role === 'chk' || role === 'sw') && TERMS.test(fname)) s = 'c';
    // rifiuto dei cookie (l'opzione che protegge la privacy): nessuna conferma, anche se e' il submit di un modulo
    if (s === 'c' && /^(rifiuta|rifiuto|reject|decline|deny|refuse|tout refuser|refuser|rechazar|ablehnen|alle ablehnen|rejeitar|recusar|solo (i )?(cookie )?(necessari|tecnici)|only (necessary|essential))/.test(fname) && (el.closest('[id*=cmp i],[class*=cmp i],[id*=consent i],[class*=consent i],[id*=cookie i],[class*=cookie i]') || /cmp|consent|cookie/i.test(window.name + ' ' + location.href))) s = '';

    // dati per l'abbinamento dei parametri (non mostrati a Claude)
    let gx;
    if (formCtl || role === 'edit' || role === 'combo') {
      const fs = el.closest && el.closest('fieldset');
      // testo vicino solo per i campi senza etichetta (altrimenti rischia di essere l'etichetta del campo precedente)
      let near = '';
      const labelled = (el.labels && el.labels.length) || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      if (!labelled) for (let p = el.previousSibling, k = 0; p && k < 3 && !near; p = p.previousSibling, k++) if (p.nodeType === 3 || (p.nodeType === 1 && !p.matches(SEL + ',label'))) near = norm(p.textContent);
      gx = {
        full: name.includes('…') ? cut(nameFull(el), 200) : undefined,
        ph: el.getAttribute('placeholder') || '',
        nm: el.getAttribute('name') || el.getAttribute('id') || '',
        ty: (el.getAttribute('type') || tag).toLowerCase(),
        ac,
        near: cut(near, 60),
        leg: cut(fs ? txt(fs.querySelector('legend')) || sectionOf(el) : sectionOf(el), 40),
        opts: tag === 'select' ? [...el.options].slice(0, 400).map((o) => cut(o.label || o.text, 60)) : undefined,
        grpName: role === 'rad' || role === 'chk' ? el.name || '' : undefined,
        glab: role === 'rad' || role === 'chk' ? radioGroupLabel(el) || (groupBox(el) ? (besideLabel(el, true, groupBox(el)) || {}).text : '') || '' : undefined,
        vis: !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && /^(text|area|sel|combo|num|date)$/.test(role) ? (besideLabel(el, false) || {}).text || undefined : undefined,
        multi: tag === 'select' ? el.multiple || undefined : role === 'combo' ? isMulti(el) || undefined : undefined,
        grp: role === 'sel' || role === 'text' || role === 'num' ? partGroupLabel(el) : undefined,
      };
    }

    const grp = groupOf(el, /^(btn|link|clk)$/.test(role) && name.length <= 24 && GENERIC_ACT.test(fold(name).replace(/[.:…>»→]+$/g, '').trim()));
    const ctx = grp >= 0 ? groups[grp] : '';
    const reg = regionIdx(el);
    const regLabel = reg >= 0 ? regions[reg].kind + regions[reg].name : '';

    // id stabili: stesso elemento -> stesso id; se il nodo viene ri-renderizzato, riuso l'id per firma
    const sigBase = role + '|' + name + '|' + regLabel + '|' + ctx;
    const k = (occ.get(sigBase) || 0) + 1;
    occ.set(sigBase, k);
    const sig = sigBase + '#' + k;
    let id = S.byEl.get(el);
    if (!id) {
      const old = S.bySig.get(sig);
      if (old) {
        const oe = S.byId.get(old);
        if (!oe || !oe.isConnected) id = old;
      }
      if (!id) id = prefix + 'e' + ++S.n;
      S.byEl.set(el, id);
    }
    S.byId.set(id, el);
    newSig.set(sig, id);

    items.push({
      id, role, name, value, checked, flags, s, reg, options, ctx, grp, gx,
      up: upOf(el) || undefined,
      sub: (tag === 'button' || tag === 'input') && el.type === 'submit' && el.form ? 1 : undefined,
      // titolo diverso dal testo ("Pandina (2024 – )" con title "Fiat Pandina"): vale per trovarlo col nome, non si mostra
      tt: (() => {
        const t = (el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
        return t && t.length <= 80 && t !== name ? t : undefined;
      })(),
      href: role === 'link' && typeof el.href === 'string' ? el.href : '',
      inForm: !!el.form,
      hid: dz ? 1 : undefined,
      msg: fst && fst.msg ? fst.msg : undefined,
    });
  }
  S.bySig = newSig;
  for (const [id, e] of S.byId) if (!e.isConnected) S.byId.delete(id);

  // messaggi di errore/avviso/esito visibili (i messaggi gia' mostrati accanto al loro campo non si ripetono)
  const alerts = [];
  const seenA = new Set(items.map((i) => i.msg).filter(Boolean));
  const addA = (t) => {
    if (t && !seenA.has(t) && ![...seenA].some((x) => x.length > 20 && t.includes(x))) {
      seenA.add(t);
      alerts.push(t);
    }
  };
  // regioni "status"/"polite" dei negozi annunciano prezzi e contatori: si tengono solo i messaggi di esito
  const OUTCOME = /errore|error|attenzion|avvis|warning|salvat|saved|success|inviat|sent|aggiunt|added|complet|fallit|failed|impossibil|non (e' |è )?valid|invalid|obbligatori|required|confermat|confirmed|caricat|uploaded|scadut|expired|negat|denied|rifiutat|grazie|thank/i;
  const NOISE = (t) => t.length < 3 || !/\p{L}{3}/u.test(t) || /^[^\p{L}]*(da|from|prezzo|price|a partire da)?[^\p{L}]*[\d.,]+\s*(€|eur|\$|£)?[^\p{L}]*$/iu.test(t) || /^(prezzo|price)\b[^.]{0,40}[€$£]\s?[\d.,]+$/i.test(t);
  const ASEL = '[role=alert],[aria-live=assertive],.alert,.alert-danger,.alert-error,.alert-success,.invalid-feedback,.valid-feedback,.field-error,.form-error,.error-message,.success-message,.text-danger,.text-success,.has-error .help-block,.msg-error,.msg-success,.errorlist li,.toast,.notification,.errorMessage,.errormessage,.actionError,.actionErrors,.actionMessage,.actionMessages,.fieldError,.warningMessage,.messaggioErrore,.messaggio-errore,.box-errore,.avviso,.warning';
  document.querySelectorAll(ASEL + ',[role=status],[aria-live=polite]').forEach((e) => {
    if (!isVisible(e) || (e.parentElement && e.parentElement.closest('[role=alert],[role=status],[aria-live],.alert,.toast,.errorMessage,.actionError,.actionErrors,.actionMessage,.fieldError'))) return;
    const t = cut(txt(e), 140);
    if (NOISE(t)) return;
    if (!e.matches(ASEL) && !OUTCOME.test(t)) return;
    addA(t);
  });
  // avvisi senza classi riconoscibili (pagine Struts/JSP): testo che inizia con "Attenzione"/"Errore"
  if (alerts.length < 6)
    for (const e of document.querySelectorAll('b,strong,span,p,div,font,td,li,h2,h3,h4,label')) {
      const own = [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' ').trim();
      if (!/^(attenzione|errore|avviso|warning|error)\b\s*[!:.\-]/i.test(own || '') || !isVisible(e)) continue;
      const t = cut(txt(e.tagName === 'B' || e.tagName === 'STRONG' || e.tagName === 'FONT' ? e.parentElement || e : e), 140);
      if (t.length > 3) addA(t);
      if (alerts.length >= 6) break;
    }
  // avanzamento (caricamenti, code, conversioni): percentuale o testo, senza screenshot
  document.querySelectorAll('progress,[role=progressbar],[role=meter]').forEach((p) => {
    if (!isVisible(p)) return;
    const isP = p.tagName === 'PROGRESS';
    const now = isP ? (p.hasAttribute('value') ? p.value : NaN) : parseFloat(p.getAttribute('aria-valuenow'));
    const max = isP ? p.max : parseFloat(p.getAttribute('aria-valuemax') || '100');
    const lab = p.getAttribute('aria-label') || (p.labels && p.labels[0] ? txt(p.labels[0]) : '') || (p.getAttribute('aria-labelledby') ? txt(document.getElementById(p.getAttribute('aria-labelledby'))) : '');
    const v = p.getAttribute('aria-valuetext') || (isFinite(now) && max > 0 ? Math.round((now / max) * 100) + '%' : 'in corso');
    addA('avanzamento' + (lab ? ' ' + cut(lab, 40) : '') + ': ' + v);
  });
  // banner dei cookie ancora aperto: i suoi pulsanti, cosi' si sceglie senza guardare la pagina
  const ckBox = [...document.querySelectorAll('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]')].find(
    (e) => isVisible(e) && !(e.parentElement && e.parentElement.closest('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]')) && e.querySelectorAll('button,[role=button],input[type=button],input[type=submit]').length >= 2
  );
  if (ckBox) {
    const bs = items.filter((i) => /^(btn|link|clk)$/.test(i.role) && ckBox.contains(S.byId.get(i.id))).slice(0, 4);
    if (bs.length) addA('banner cookie aperto: ' + bs.map((b) => `${b.id} "${b.name}"`).join(' · '));
  }
  alerts.length = Math.min(alerts.length, 6);

  const capEls = [...document.querySelectorAll('.g-recaptcha,.h-captcha,.cf-turnstile,iframe[src*="hcaptcha" i],iframe[src*="turnstile" i],iframe[src*="recaptcha" i],#challenge-running,#challenge-stage')].filter(
    (e) => !(e.closest && e.closest('.grecaptcha-badge')) && isVisible(e)
  );
  const login = [...document.querySelectorAll('input[type=password]')].some(isVisible);
  const h1 = document.querySelector('h1');

  const res = {
    items, regions, alerts, fresh, ngroups: groups.length, n: S.n,
    modal: modalEl ? modalLabel || 'dialog' : '',
    captcha: capEls.length > 0,
    login,
    total: all.length,
    mut: window.__cbMut || 0,
    meta: { title: cut(document.title, 80), h1: cut(txt(h1), 80), y: Math.round(scrollY), h: document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth },
  };
  // JSON e' molto piu' veloce da trasferire del serializzatore di Playwright su liste grandi
  return opts && opts.json ? JSON.stringify(res) : res;
}

/**
 * Popup promozionali (newsletter, sconto di benvenuto, "esperienza personalizzata") che coprono la pagina:
 * si chiudono con il loro pulsante Chiudi/×/No grazie. Mai finestre con login, pagamento, conferme o piu' campi.
 */
export function dismissPopupInPage() {
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    const s = getComputedStyle(e);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity !== 0;
  };
  const W = innerWidth * innerHeight;
  const boxes = [...document.querySelectorAll('dialog[open],[role=dialog],[role=alertdialog],[aria-modal=true],[class*=modal i],[class*=popup i],[id*=popup i],[class*=newsletter i],[id*=newsletter i],[class*=lightbox i]')].filter((d) => {
    if (!vis(d) || (d.parentElement && d.parentElement.closest('dialog[open],[role=dialog],[aria-modal=true],[class*=modal i],[class*=popup i]'))) return false;
    const r = d.getBoundingClientRect();
    const fixed = (() => {
      for (let a = d; a && a !== document.body; a = a.parentElement) if (/fixed|sticky/.test(getComputedStyle(a).position)) return true;
      return false;
    })();
    return (d.matches('dialog[open],[aria-modal=true]') || fixed) && r.width * r.height > 0.08 * W;
  });
  for (const d of boxes) {
    const text = (d.innerText || '').replace(/\s+/g, ' ').trim();
    if (/cookie|consenso|consent/i.test(text) && d.querySelectorAll('button').length >= 2) continue; // gestito dai cookie
    if (/accedi|login|log in|sign in|password|pagamento|payment|checkout|carrello|cart|conferm|elimina|delete|verifica|captcha|et[aà]\b|age\b|18 anni|maggiorenne/i.test(text)) continue;
    const fields = [...d.querySelectorAll('input,select,textarea')].filter((i) => vis(i) && !/^(hidden|submit|button|checkbox|radio)$/i.test(i.type));
    if (fields.length > 1 || fields.some((i) => i.type === 'password')) continue;
    // solo finestre promozionali: una finestra aperta apposta (filtri, dettagli, varianti) resta
    if (!/newsletter|iscri|subscri|sconto|discount|coupon|codice promo|offert|promo|benvenut|welcome|personalizzat|personali[sz]ed|regal|gift|notific|scarica l'app|download the app|non perdere|don'?t miss|\d+\s?%|esclusiv|exclusive|vip|club|unisciti|join us|sign up|registrati/i.test(text)) continue;
    const cands = [...d.querySelectorAll('button,[role=button],a,[class*=close i],[aria-label]')].filter(vis);
    const lab = (b) => ((b.getAttribute('aria-label') || '') + ' ' + (b.title || '') + ' ' + (b.innerText || '') + ' ' + (typeof b.className === 'string' ? b.className : '')).replace(/\s+/g, ' ').trim();
    const close =
      cands.find((b) => /^(×|✕|✖|x|chiudi|close|no,? grazie|no thanks|non ora|not now|più tardi|later|continua senza|continue without|salta|skip)\b/i.test((b.innerText || '').trim()) || /^(chiudi|close|dismiss|annulla)\b/i.test(b.getAttribute('aria-label') || '')) ||
      cands.find((b) => /\b(close|chiudi|dismiss)\b|btn-close|modal-close|popup-close/i.test(lab(b)) && (b.innerText || '').trim().length < 20);
    if (!close) continue;
    const name = (d.getAttribute('aria-label') || (d.querySelector('h1,h2,h3,[class*=title i]') || {}).innerText || text).replace(/\s+/g, ' ').trim().slice(0, 50);
    close.click();
    return name || 'popup';
  }
  return '';
}

/** Rifiuta i cookie non essenziali (opzione piu' protettiva della privacy). */
export function dismissCookiesInPage(stage) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    const st = getComputedStyle(e);
    return r.width > 1 && r.height > 1 && st.display !== 'none' && st.visibility !== 'hidden';
  };
  const REJ = /^(rifiuta( tutt[oi])?|rifiuto|solo (i )?(cookie )?(necessari|tecnici)|continua senza accettare|nega|reject( all)?|decline( all)?|deny( all)?|only (necessary|essential)( cookies)?|necessary only|refuse|use necessary cookies only|tout refuser|refuser( tout)?|continuer sans accepter|rechazar( todo| todas)?|solo (las )?necesarias|alle ablehnen|ablehnen|nur (notwendige|essenzielle|erforderliche)|rejeitar( todos)?|recusar( todos)?|apenas necessarios)/i;
  const fold = (s) => norm(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const direct = ['#onetrust-reject-all-handler', '#CybotCookiebotDialogBodyButtonDecline', '.iubenda-cs-reject-btn', '.cc-deny', 'button[data-cookiefirst-action="reject"]', '.fc-cta-do-not-consent', '#cookie-reject', '.cmplz-deny'];
  for (const sel of direct) {
    const el = document.querySelector(sel);
    if (el && vis(el)) {
      // clic dopo il ritorno: se il banner e' un iframe che si toglie da solo, la risposta arriva lo stesso
      setTimeout(() => el.click(), 0);
      return sel;
    }
  }
  const boxes = [...document.querySelectorAll('[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i],[id*=gdpr i],[class*=gdpr i],[id*=cmp- i],[class*=cmp- i],[id*=-cmp i],[class*=-cmp i],[role=dialog]')];
  // documento che e' esso stesso la finestra di consenso (iframe di una CMP, es. "fast-cmp-iframe")
  if (window !== window.top && /cmp|consent|cookie|gdpr|privacy/i.test(window.name + ' ' + location.href) && document.body) boxes.push(document.body);
  // pulsanti veri e, nelle CMP che li disegnano con div (Snigel: div#sn-b-custom, div#sn-b-save), elementi foglia col testo corto
  // prima i pulsanti veri; i div/span (Snigel) solo se non stanno dentro un pulsante e non ne contengono uno: il clic su un
  // contenitore col testo "Rifiutare" non arriva al <button> che ha l'azione (W3Schools, fast-cmp)
  const REAL = 'button,a,[role=button],input[type=button],input[type=submit]';
  const cands = (c) => {
    const real = [...c.querySelectorAll(REAL)];
    const leaf = [...c.querySelectorAll('div,span')].filter((e) => e.childElementCount <= 1 && !e.closest(REAL) && !e.querySelector(REAL) && norm(e.innerText).length > 1 && norm(e.innerText).length <= 50);
    return real.concat(leaf);
  };
  for (const c of boxes) {
    if (!vis(c)) continue;
    for (const b of cands(c)) {
      if (!vis(b)) continue;
      if (REJ.test(fold(b.innerText || b.textContent || b.value))) {
        setTimeout(() => b.click(), 0);
        return norm(b.innerText || b.textContent || b.value);
      }
    }
  }
  // Banner senza "Rifiuta" (Google Funding Choices: solo "Acconsento" e "Gestisci le opzioni"): come farebbe una persona,
  // si aprono le opzioni e si conferma senza spuntare nulla. Primo giro: clic su "Gestisci"; secondo giro (stage "save"):
  // si tolgono eventuali consensi gia' spuntati e si clicca "Conferma le scelte" / "Salva"
  const btns = (c) => cands(c).filter(vis);
  const txt = (b) => fold(b.innerText || b.textContent || b.value || b.getAttribute('aria-label'));
  if (stage === 'save') {
    const SAVE = /^(conferma( le)? (mie )?scelte|conferma( la)? selezione|salva( le)? (mie )?(scelte|preferenze|impostazioni)|salva ed esci|confirm (my )?(choices|selection)|save (my )?(choices|preferences|settings|selection)|save and (exit|close)|enregistrer( mes choix)?|confirmer (mes )?choix|valider( mes choix)?|auswahl (speichern|bestatigen)|einstellungen speichern|speichern|guardar( y salir| preferencias| seleccion)?|confirmar( seleccion| mis opciones)?)$/;
    for (const c of boxes) {
      if (!vis(c)) continue;
      const save = btns(c).find((b) => SAVE.test(txt(b)));
      if (!save) continue;
      // nessun consenso parte spuntato: se la pagina ne spunta qualcuno lo si toglie (l'interesse legittimo resta com'e')
      for (const x of c.querySelectorAll('input[type=checkbox]:checked,[role=switch][aria-checked=true]')) {
        const lab = fold((x.labels && x.labels[0] && x.labels[0].innerText) || x.getAttribute('aria-label') || '');
        if (/consen/.test(lab) && !/legittim|legitimate|berechtigt|legitime/.test(lab)) x.click();
      }
      setTimeout(() => save.click(), 0);
      return norm(save.innerText || save.textContent || save.value);
    }
    return '';
  }
  const ACC = /^(accett|acconsent|accept|agree|allow all|consent|i agree|j.accepte|tout accepter|accepter|aceptar|acepto|akzeptieren|alle akzeptieren|zustimmen|einverstanden)/;
  const MANAGE = /^(gestisci( le)? (opzioni|preferenze|impostazioni|scelte)|gestisci|personalizza( le)?( (scelte|opzioni|preferenze|impostazioni))?|impostazioni( dei)? cookie|preferenze( dei)? cookie|manage (options|preferences|settings|choices|cookies)|customi[sz]e( settings| choices)?|cookie (settings|preferences)|more options|options|personnaliser|gerer (mes )?(choix|preferences|options)|parametrer|einstellungen( verwalten)?|optionen verwalten|anpassen|configurar|personalizar|gestionar( opciones)?|mas opciones)$/;
  for (const c of boxes) {
    if (!vis(c)) continue;
    const bs = btns(c);
    if (!bs.some((b) => ACC.test(txt(b)))) continue;
    const m = bs.find((b) => MANAGE.test(txt(b)));
    if (!m) continue;
    setTimeout(() => m.click(), 0);
    return 'MANAGE:' + norm(m.innerText || m.textContent || m.value);
  }
  return '';
}

/** Testo nuovo apparso dopo le azioni (messaggi di esito non marcati come alert). */
export function addedTextInPage(max) {
  // codice finito nel testo (script resi come testo, JSON di configurazione): non e' contenuto per l'utente
  const codey = (t) => t.length > 30 && (((t.match(/[{};=]/g) || []).length >= 4 && (t.match(/[{};=]/g) || []).length / t.length > 0.05 && /[{;]/.test(t)) || /\bfunction\s*\(|=>\s*\{|\b(var|const|let)\s+[\w$]+\s*=[^=]|\b(window|document)\.[a-zA-Z]+\s*(\(|=[^=])|^\s*[{[]\s*"[\w$-]+"\s*:/.test(t));
  const arr = (window.__cbAdded || []).slice(-300);
  window.__cbAdded = [];
  const els = new Set();
  for (const n of arr) {
    const e = n && (n.nodeType === 1 ? n : n.parentElement);
    if (e && e.isConnected && !/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|HTML|BODY|HEAD)$/.test(e.tagName)) els.add(e);
  }
  const list = [...els].filter((e) => ![...els].some((o) => o !== e && o.contains(e)));
  const out = [];
  let total = 0;
  for (const e of list) {
    if (e.checkVisibility && !e.checkVisibility()) continue;
    if (e.closest('[aria-hidden="true"],[role=listbox],[role=option]')) continue;
    if (e.matches('input,select,textarea,option,button,a')) continue;
    let t = ('innerText' in e ? e.innerText : e.textContent || '').replace(/\s+/g, ' ').trim();
    if (t.length < 2 || codey(t)) continue;
    // valore corto comparso da solo ("15 - 50", "Female", "42"): senza la sua etichetta il modello non sa a cosa si riferisce.
    // Si prende il primo contenitore poco piu' grande che lo contiene ("Gender : Female | Age : 15 - 50"), se resta corto
    if (t.length <= 30 && !/[:=]/.test(t)) {
      let a = e.parentElement;
      for (let k = 0; a && k < 3 && a !== document.body; k++, a = a.parentElement) {
        if (a.matches('button,a,select,option,[role=listbox],[role=option],[role=menu]')) break;
        const at = (a.innerText || '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, ' | ').replace(/^( \| )+|( \| )+$/g, '').trim();
        if (at.length > 160) break;
        if (at.length > t.length + 1 && at.includes(t)) { t = at; break; }
      }
    }
    if (out.includes(t)) continue;
    out.push(t.length > 160 ? t.slice(0, 159) + '…' : t);
    total += Math.min(t.length, 160);
    if (out.length >= max || total > 480) break;
  }
  return out;
}

export function readTextInPage(a) {
  const unmark = (() => {
    // date scritte solo nell'attributo (GitHub <relative-time> con il testo nello shadow DOM, "5 days ago", "Dec 1"):
    // durante la lettura si aggiunge la data ISO accanto all'elemento, poi si toglie (la pagina resta com'era)
    const tmp = [];
    try {
      for (const t of document.querySelectorAll('time[datetime],relative-time[datetime],local-time[datetime],time-ago[datetime]')) {
        const iso = (t.getAttribute('datetime') || '').trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
        const vis = (t.innerText || '').trim();
        if (/\b(1[89]|20)\d{2}\b/.test(vis)) continue;
        const sp = document.createElement('span');
        sp.textContent = vis ? ' (' + iso + ')' : ' ' + iso;
        t.after(sp);
        tmp.push(sp);
        if (tmp.length >= 200) break;
      }
    } catch {}
    return () => {
      for (const sp of tmp) sp.remove();
    };
  })();
  try {
    return readTextInner(a);
  } finally {
    unmark();
  }
  function readTextInner(a) {
  // un <select> visibile compare nel testo con tutte le opzioni, una per riga (32 giorni, 128 anni...): la sequenza si
  // sostituisce con l'opzione scelta e il numero di opzioni (l'elenco resta in browse_read describe)
  function dropSelectOptions(text, root) {
    const sels = [...(root || document).querySelectorAll('select')].filter((x) => x.options.length > 6 && (!x.checkVisibility || x.checkVisibility()));
    if (!sels.length) return text;
    const n = (x) => (x || '').replace(/\s+/g, ' ').trim();
    const lines = text.split('\n');
    for (const x of sels.slice(0, 60)) {
      const seq = [...x.options].map((o) => n(o.text)).filter(Boolean);
      if (seq.length < 6) continue;
      for (let i = 0; i < lines.length; i++) {
        if (n(lines[i]) !== seq[0]) continue;
        // righe vuote tra le opzioni (opzioni vuote, gruppi) si saltano
        let k = 1;
        let j = i + 1;
        while (k < seq.length && j < lines.length) {
          if (!n(lines[j])) j++;
          else if (n(lines[j]) === seq[k]) {
            k++;
            j++;
          } else break;
        }
        if (k < seq.length) continue;
        const cur = [...x.selectedOptions].map((o) => n(o.text)).join(', ') || seq[0];
        lines.splice(i, j - i, `${cur} (menu: ${seq.length} opzioni)`);
        break;
      }
    }
    return lines.join('\n');
  }

  const reg = window.__cb;
  const codey = (t) => t.length > 30 && (((t.match(/[{};=]/g) || []).length >= 4 && (t.match(/[{};=]/g) || []).length / t.length > 0.05 && /[{;]/.test(t)) || /\bfunction\s*\(|=>\s*\{|\b(var|const|let)\s+[\w$]+\s*=[^=]|\b(window|document)\.[a-zA-Z]+\s*(\(|=[^=])|^\s*[{[]\s*"[\w$-]+"\s*:/.test(t));
  // le righe di codice si tolgono; restano intatte se si legge apposta un elemento (ref/selector) che contiene codice
  const tidy = (s, keep) =>
    (s || '')
      .split('\n')
      .filter((l) => keep || !codey(l))
      .join('\n')
      .replace(/[ \t]+/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  if (a.selector && !a.ref) {
    // selettore CSS con piu' corrispondenze: conteggio e una riga per elemento (estrazione precisa senza eseguire codice)
    let els;
    try {
      els = [...document.querySelectorAll(a.selector)];
    } catch {
      return { err: 'selettore CSS non valido' };
    }
    const vis = els.filter((e) => (e.getClientRects ? e.getClientRects().length > 0 : true));
    const list = vis.length ? vis : els;
    if (list.length > 1) {
      // righe lunghe accorciate tenendo inizio e fine (autore, prezzo, data stanno spesso in fondo); max: testo intero
      // ogni blocco interno (testo, autore, prezzo, data) resta, quelli lunghi si accorciano a 60 caratteri
      const short = (x) => {
        if (a.full || x.length <= 160) return x;
        const y = x.split(' · ').map((p) => (p.length > 60 ? p.slice(0, 59).trimEnd() + '…' : p)).join(' · ');
        return y.length > 240 ? y.slice(0, 239) + '…' : y;
      };
      const lines = list.map((e, i) => `${i + 1}. ${short(tidy('innerText' in e ? e.innerText : e.textContent).replace(/\s*\n\s*/g, ' · '))}`);
      const t = `${list.length} elementi${lines.some((l) => l.includes('…')) ? ' (righe lunghe accorciate; "max" per il testo intero)' : ''}\n` + lines.join('\n');
      // elenco lungo tagliato: si tengono anche le ultime 3 righe ("l'ultimo", "il totale" stanno in fondo)
      if (!a.offset && t.length > a.maxChars && lines.length > 8) {
        const tail = lines.slice(-3);
        const tailLen = tail.join('\n').length + 80;
        if (tailLen < a.maxChars / 2) {
          let head = t.slice(0, a.maxChars - tailLen);
          head = head.slice(0, head.lastIndexOf('\n'));
          const shown = head.split('\n').length - 1;
          const from = head.length + 1;
          const x = head + `\n… righe ${shown + 1}-${lines.length - 3} omesse (offset:${from})\n` + tail.join('\n');
          return { total: x.length, text: x };
        }
      }
      return { total: t.length, text: t.slice(a.offset, a.offset + a.maxChars) };
    }
  }
  if (a.ref || a.selector) {
    const el = a.ref ? reg && reg.byId.get(a.ref) : document.querySelector(a.selector);
    if (!el) return { err: 'elemento non trovato' };
    const raw = 'innerText' in el ? el.innerText : el.textContent;
    const t = dropSelectOptions(tidy(raw, /^(PRE|CODE)$/.test(el.tagName) || el.closest('pre,code')), el);
    return { total: t.length, text: t.slice(a.offset, a.offset + a.maxChars) };
  }
  // contenuto principale: senza menu, intestazioni, piè di pagina, banner dei cookie e blocchi fatti quasi solo di link
  const NAV = 'nav,[role=navigation],[role=banner],[role=contentinfo],[role=complementary],[role=search],[role=menu],[role=menubar],header,footer,aside,[id*=cookie i],[class*=cookie i],[id*=consent i],[class*=consent i]';
  const PRICE = /\d[\d.,]*\s?(€|eur\b|\$|£)|(€|\$|£)\s?\d|\b\d{1,2}[:.]\d{2}\b/gi;
  const isNav = (e) => {
    if (!e.matches(NAV)) return false;
    // header/footer di un articolo o di una scheda fanno parte del contenuto
    return !(e.matches('header,footer') && e.parentElement && e.parentElement.closest('article,[role=article],li'));
  };
  const linky = (e, t) => {
    if (t.length < 150) return false;
    const links = e.querySelectorAll('a[href]');
    if (links.length < 8) return false;
    let lt = 0;
    for (const l of links) lt += (l.innerText || '').length;
    if (lt / t.length <= 0.7 || (t.match(PRICE) || []).length >= 3) return false;
    // un paragrafo vero dentro (voce breve piena di link): si divide, non si scarta
    return ![...e.querySelectorAll('p')].some((p) => (p.innerText || '').trim().length >= 60);
  };
  let cut = 0;
  const out = [];
  const walk = (e) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden' || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SVG)$/i.test(e.tagName)) return;
    const t = e.innerText || '';
    if (isNav(e) || linky(e, t)) {
      cut += t.length;
      return;
    }
    const split = e.querySelector(NAV) || (e.children.length > 1 && e.querySelectorAll('a[href]').length >= 8);
    if (!split) {
      if (t.trim()) out.push(t);
      return;
    }
    for (const c of e.childNodes) {
      if (c.nodeType === 3) {
        if (c.textContent.trim()) out.push(c.textContent);
      } else if (c.nodeType === 1) walk(c);
    }
  };
  const mains = [...document.querySelectorAll('main,[role=main]')].filter((m) => (m.innerText || '').trim().length > 200);
  for (const m of mains.length ? mains.filter((m) => !mains.some((o) => o !== m && o.contains(m))) : [document.body]) walk(m);
  let t = tidy(out.map((x) => x.trim()).join('\n'));
  if (t.length < 80 && cut) {
    // pagina fatta solo di link (indice, elenco): meglio il testo intero che niente
    t = tidy(document.body.innerText);
    cut = 0;
  }
  t = dropSelectOptions(t);
  return { total: t.length, text: t.slice(a.offset, a.offset + a.maxChars), cut };
  }
}

/** Testo di tutta la pagina (find con url), con le date degli elementi <time>. */
export function bodyTextInPage() {
  const unmark = (() => {
    // date scritte solo nell'attributo (GitHub <relative-time> con il testo nello shadow DOM, "5 days ago", "Dec 1"):
    // durante la lettura si aggiunge la data ISO accanto all'elemento, poi si toglie (la pagina resta com'era)
    const tmp = [];
    try {
      for (const t of document.querySelectorAll('time[datetime],relative-time[datetime],local-time[datetime],time-ago[datetime]')) {
        const iso = (t.getAttribute('datetime') || '').trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
        const vis = (t.innerText || '').trim();
        if (/\b(1[89]|20)\d{2}\b/.test(vis)) continue;
        const sp = document.createElement('span');
        sp.textContent = vis ? ' (' + iso + ')' : ' ' + iso;
        t.after(sp);
        tmp.push(sp);
        if (tmp.length >= 200) break;
      }
    } catch {}
    return () => {
      for (const sp of tmp) sp.remove();
    };
  })();
  try {
    return document.body ? document.body.innerText : '';
  } finally {
    unmark();
  }
}

/** pick senza suggerimenti riconosciuti: cerca sotto il campo attivo una lista con classe da suggerimenti (suggest,
 * autocomplete, typeahead, results, dropdown...) e marca con data-cb-pick l'elemento piu' interno che contiene il testo. */
export function nearSuggestInPage(text) {
  for (const o of document.querySelectorAll('[data-cb-pick]')) o.removeAttribute('data-cb-pick');
  const norm = (x) => (x || '').replace(/\s+/g, ' ').trim().toLowerCase();
  const want = norm(text);
  if (!want) return false;
  const a = document.activeElement;
  const ar = a && a !== document.body && a !== document.documentElement ? a.getBoundingClientRect() : null;
  const shown = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const st = getComputedStyle(e);
    return st.visibility !== 'hidden' && st.display !== 'none' && +st.opacity > 0.05;
  };
  const SEL = '[class*=suggest i],[id*=suggest i],[class*=autocomplet i],[id*=autocomplet i],[class*=typeahead i],[class*=complet i],[class*=lookup i],[class*=dropdown i],[class*=result i],[id*=result i],[class*=predict i],[class*=hint i]';
  let best = null;
  let bestScore = -Infinity;
  let n = 0;
  for (const c of document.querySelectorAll(SEL)) {
    if (++n > 400) break;
    if (/^(INPUT|TEXTAREA|SELECT|OPTION|FORM|BODY|HTML|SCRIPT|STYLE)$/.test(c.tagName) || (a && c.contains(a)) || !shown(c)) continue;
    const r = c.getBoundingClientRect();
    // vicino al campo: sotto (o subito sopra, liste che si aprono verso l'alto) e sovrapposto in orizzontale
    if (ar && (r.top > ar.bottom + 450 || r.bottom < ar.top - 450 || r.right < ar.left - 20 || r.left > ar.right + 20)) continue;
    if (!norm(c.innerText).includes(want)) continue;
    // l'elemento piu' interno con tutto il testo (la riga, non il <b> che evidenzia una parte)
    let it = c;
    for (let go = true; go; ) {
      go = false;
      for (const k of it.children) {
        if (shown(k) && norm(k.innerText).includes(want)) {
          it = k;
          go = true;
          break;
        }
      }
    }
    if (it === c && c.children.length > 1) continue;
    const t = norm(it.innerText);
    const ir = it.getBoundingClientRect();
    const score = (t === want ? 3 : t.startsWith(want) ? 2 : 1) * 1000 - (ar ? Math.abs(ir.top - ar.bottom) : 0) - t.length;
    if (score > bestScore) {
      best = it;
      bestScore = score;
    }
  }
  if (!best) return false;
  best.setAttribute('data-cb-pick', '1');
  return true;
}

export function readTableInPage(a) {
  const reg = window.__cb;
  // senza ref ne' selector: la tabella VISIBILE con piu' righe (non la prima del DOM, che spesso e' un pannello nascosto:
  // impostazioni di phpMyAdmin, menu a comparsa, template)
  const shown = (e) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = e.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1 && !(e.closest && e.closest('[aria-hidden="true"],[inert],template'));
  };
  const biggest = () => {
    let best = null;
    let bn = -1;
    for (const t of document.querySelectorAll('table,[role=grid],[role=table]')) {
      if (!shown(t)) continue;
      const n = t.querySelectorAll('tr,[role=row]').length;
      if (n > bn) {
        best = t;
        bn = n;
      }
    }
    return best || document.querySelector('table,[role=grid],[role=table]');
  };
  let el = a.ref ? reg && reg.byId.get(a.ref) : a.selector ? document.querySelector(a.selector) : biggest();
  if (!el) return { err: 'tabella non trovata' };
  if (!/^(table)$/i.test(el.tagName) && !/^(grid|table)$/.test(el.getAttribute('role') || '')) el = el.querySelector('table,[role=grid],[role=table]') || el;
  const cut = (s) => {
    s = (s || '').replace(/\s+/g, ' ').trim();
    return s.length > 60 ? s.slice(0, 59) + '…' : s;
  };
  const rows = [...el.querySelectorAll('tr,[role=row]')].map((r) => [...r.querySelectorAll('th,td,[role=cell],[role=columnheader],[role=gridcell]')].map((c) => cut(c.innerText || c.textContent)).join('\t'));
  return { total: rows.length, rows: rows.slice(a.offset, a.offset + a.maxRows) };
}

export function findTextInPage(a) {
  const unmark = (() => {
    // date scritte solo nell'attributo (GitHub <relative-time> con il testo nello shadow DOM, "5 days ago", "Dec 1"):
    // durante la lettura si aggiunge la data ISO accanto all'elemento, poi si toglie (la pagina resta com'era)
    const tmp = [];
    try {
      for (const t of document.querySelectorAll('time[datetime],relative-time[datetime],local-time[datetime],time-ago[datetime]')) {
        const iso = (t.getAttribute('datetime') || '').trim().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
        const vis = (t.innerText || '').trim();
        if (/\b(1[89]|20)\d{2}\b/.test(vis)) continue;
        const sp = document.createElement('span');
        sp.textContent = vis ? ' (' + iso + ')' : ' ' + iso;
        t.after(sp);
        tmp.push(sp);
        if (tmp.length >= 200) break;
      }
    } catch {}
    return () => {
      for (const sp of tmp) sp.remove();
    };
  })();
  let t;
  try {
    t = (document.body.innerText || '').split('\n');
  } finally {
    unmark();
  }
  // "a|b|c": basta una delle alternative
  const qs = String(a.query).toLowerCase().split('|').map((s) => s.trim()).filter(Boolean);
  const hits = [];
  const clean = (x) => (x || '').replace(/\s+/g, ' ').trim();
  let lastPre = '';
  // riga di codice finita nel testo della pagina (script pubblicitari scritti come testo): non e' contenuto
  const code = (x) => x.length > 120 && (/^[!(]*\s*(function\s*\(|var\s|let\s|const\s|window\.|document\.)/.test(x) || (x.match(/[{};=]/g) || []).length > x.length / 15);
  for (let i = 0; i < t.length; i++) {
    const l = clean(t[i]);
    const low = l.toLowerCase();
    if (l && !code(l) && qs.some((q) => low.includes(q))) {

      // etichetta corta (riga di infobox o di scheda tecnica, "• Total"): il valore sta nella riga dopo
      let next = '';
      let nj = -1;
      // in una tabella la riga dopo si unisce solo se non e' un'altra riga (valore andato a capo nella cella)
      if (l.length <= 40) for (let j = i + 1; j < t.length && j <= i + 3 && !next; j++) {
        if (t[i].includes('\t') && (t[j].includes('\t') || (clean(t[j]) && !(clean(t[j]).length <= 30 && /\d/.test(t[j]))))) break;
        next = clean(t[j]);
        nj = j;
      }
      // intestazione senza numeri seguita da una riga senza numeri ("Downloads" | "Full stats →"): il numero sta poco sotto ("Total 10.1B")
      if (next && nj > 0 && !t[i].includes('\t') && !/\d/.test(l) && !/\d/.test(next)) for (let j = nj + 1; j < t.length && j <= nj + 2; j++) {
        const z = clean(t[j]);
        if (!z) continue;
        if (/\d/.test(z) && z.length <= 60) next += ' | ' + z;
        break;
      }
      let line = next && next.length <= 160 ? l + ' | ' + next : l;
      // voce puntata di un gruppo ("• Total" sotto "Population (2026)"): si antepone l'intestazione del gruppo
      if (/^[•·\-–]\s/.test(l)) for (let j = i - 1; j >= 0 && j >= i - 8; j--) {
        const h = clean(t[j]);
        if (h && !/^[•·\-–]\s/.test(h) && !/^[\d.,\s%()]+$/.test(h)) {
          if (h.length <= 60 && !h.toLowerCase().includes(qs[0])) line = h + ' › ' + line;
          break;
        }
      }
      // riga di tabella: si antepongono l'intestazione della tabella e le righe corte sopra (data, unita', "valori in euro")
      if (t[i].includes('\t')) {
        let head = '';
        let j = i - 1;
        for (; j >= 0 && j >= i - 400; j--) {
          const raw = t[j];
          if (raw.includes('\t')) head = raw;
          else if (clean(raw) && !/^[\d.,\s%()+\-–]+$/.test(clean(raw))) break;
        }
        const ctx = [];
        for (; j >= 0 && ctx.length < 2 && j >= i - 420; j--) {
          const c = clean(t[j]);
          if (!c) continue;
          if (t[j].includes('\t') || c.length > 80) break;
          ctx.unshift(c.length > 60 ? c.slice(0, 59) + '…' : c);
        }
        // la prima riga e' un'intestazione solo se non contiene numeri da sola in una cella (altrimenti e' gia' un dato)
        if (head.split('\t').some((x) => /^\s*[-+]?[\d.,]+\s*%?\s*$/.test(x))) head = '';
        const h = clean(head.replace(/\t+/g, ' | '));
        const hl = h && h !== l && !h.toLowerCase().includes(low.slice(0, 20)) ? (h.length > 60 ? h.slice(0, 59) + '…' : h) : '';
        const pre = [ctx.join(' · '), hl].filter(Boolean).join(' › ');
        // stessa tabella della riga trovata prima: il contesto non si ripete
        if (pre && pre !== lastPre) line = pre + ' › ' + line;
        if (pre) lastPre = pre;
      }
      hits.push(line.length > 260 ? line.slice(0, 259) + '…' : line);
      if (hits.length >= a.max) break;
    }
  }
  // link o voce di elenco trovati con pochi fratelli dello stesso tipo che non contengono la parola
  // ("Panda III" accanto a "Pandina (2024 – )"): si elencano, come nel blocco che vede chi guarda la pagina
  if (hits.length && hits.length <= 8) {
    const shown = new Set();
    const els = document.querySelectorAll('a, li');
    for (let k = 0; k < els.length && k < 6000; k++) {
      const e = els[k];
      const tx = clean(e.innerText);
      if (!tx || tx.length > 80 || !qs.some((q) => tx.toLowerCase().includes(q))) continue;
      const par = e.parentElement;
      if (!par || shown.has(par) || e.closest('nav, header, footer, [role=navigation], [role=menu]')) continue;
      const sib = [...par.children].filter((c) => c !== e && c.tagName === e.tagName);
      if (!sib.length || sib.length > 7) continue;
      const add = sib.map((c) => clean(c.innerText)).filter((x) => x && x.length <= 60 && x !== '…' && !qs.some((q) => x.toLowerCase().includes(q)));
      if (!add.length) continue;
      shown.add(par);
      const h = hits.findIndex((x) => x.startsWith(tx.slice(0, 40)));
      if (h >= 0) hits[h] += ' · accanto: ' + add.slice(0, 5).join(' · ');
    }
  }
  // riga trovata che e' un link o un pulsante gia' numerato: si aggiunge il ref, cosi' si clicca senza un'altra vista
  const reg = window.__cb && window.__cb.byEl;
  if (reg && hits.length) {
    const byText = new Map();
    const els = document.querySelectorAll('a[href],button,[role=link],[role=button]');
    for (let k = 0; k < els.length && k < 8000; k++) {
      const id = reg.get(els[k]);
      if (!id) continue;
      const tx = clean(els[k].innerText);
      if (tx && tx.length <= 160 && !byText.has(tx)) byText.set(tx, id);
    }
    for (let k = 0; k < hits.length; k++) {
      const head = hits[k].split(' | ')[0].split(' · ')[0].split(' › ').pop();
      const id = byText.get(head);
      if (id) hits[k] += ` [${id}]`;
    }
  }
  if (!hits.length && a.words) {
    // nessuna riga con la frase intera ("Napoli superficie km"): righe con le singole parole, prima quelle con piu' parole
    const STOP = /^(di|da|del|della|dei|il|la|le|lo|gli|un|una|ed?|od?|of|the|an?|and|or|in|on|for|to|with|per|con|su|at|by)$/;
    const fold = (x) => clean(x).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const words = [...new Set(qs.flatMap((q) => fold(q).split(/\s+/)).filter((w) => w.length >= 2 && !STOP.test(w)))];
    if (words.length >= 2) {
      const scored = [];
      for (let i = 0; i < t.length; i++) {
        const l = clean(t[i]);
        if (!l || l.length > 300) continue;
        const low = fold(l);
        const n = words.filter((w) => low.includes(w)).length;
        if (n) scored.push({ n, i, l });
      }
      scored.sort((x, y) => y.n - x.n || x.i - y.i);
      const best = scored.length ? scored[0].n : 0;
      for (const x of scored.slice(0, Math.min(a.max, 12))) {
        if (best >= 2 && x.n < 2 && hits.length >= 4) break;
        // etichetta corta: il valore sta nella riga dopo (come sopra)
        let next = '';
        if (x.l.length <= 40) for (let j = x.i + 1; j < t.length && j <= x.i + 3 && !next; j++) next = clean(t[j]);
        const line = next && next.length <= 100 ? x.l + ' | ' + next : x.l;
        hits.push(line.length > 200 ? line.slice(0, 199) + '…' : line);
      }
      if (hits.length) return { hits, words: true };
    }
  }
  return { hits };
}

export function describeInPage(id) {
  const reg = window.__cb;
  const el = reg && reg.byId.get(id);
  if (!el) return { err: 'ref scaduto' };
  const cut = (s, n) => {
    s = (s || '').replace(/\s+/g, ' ').trim();
    return s.length > n ? s.slice(0, n - 1) + '…' : s;
  };
  const o = { tag: el.tagName.toLowerCase(), type: el.type || '', text: cut(el.innerText || el.textContent, 300) };
  if (el.tagName === 'SELECT') {
    o.options = [...el.options].slice(0, 150).map((x) => cut(x.label || x.text, 40));
    o.selected = [...el.selectedOptions].map((x) => cut(x.label || x.text, 40));
  } else if ('value' in el && el.type !== 'password') o.value = cut(el.value, 300);
  if (el.href && typeof el.href === 'string') o.href = el.href;
  const r = el.getBoundingClientRect();
  const f = (v, d) => Math.round((v / d) * 1000) / 1000;
  o.box = { l: f(r.left, innerWidth), t: f(r.top, innerHeight), r: f(r.right, innerWidth), b: f(r.bottom, innerHeight), in: r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth };
  return o;
}

/**
 * Risultati ripetuti (treni, voli, prodotti, offerte) come righe compatte: una riga per scheda con i testi
 * visibili separati da " | ". Le schede si trovano da sole (gruppo di fratelli simili con piu' testo) oppure con selector.
 */
/**
 * Installa window.__cbPrice(el): prezzo corrente, spedizione, totale, prezzo di riferimento (barrato, "consigliato")
 * e sconti condizionati (extra in carrello, codice, cashback) di un riquadro. Le funzioni passate a evaluate sono
 * serializzate una per una: l'analisi sta qui per essere condivisa da schede e schede tecniche.
 */
export function priceHelperInPage() {
  if (window.__cbPrice && window.__cbPrice.v === 2) return;
  const CUR = '(?:€|eur\\b|euro\\b|\\$|£|chf)';
  const AMT = "(\\d{1,3}(?:[.\\s\\u00a0']\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?)";
  const MONEY = new RegExp(`${CUR}\\s?${AMT}|${AMT}\\s?${CUR}`, 'i');
  const MONEYG = new RegExp(MONEY.source, 'gi');
  const num = (s) => {
    s = String(s).replace(/[\s\u00a0']/g, '');
    if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else if (/\.\d{1,2}$/.test(s)) s = s.replace(/,/g, '');
    else s = s.replace(/[.,]/g, '');
    const n = parseFloat(s);
    return isFinite(n) ? n : null;
  };
  // prezzi spezzati in piu' elementi (22 | , | 46 | €)
  const tidy = (t) => t.replace(/\s+/g, ' ').replace(/(\d)\s*([,.])\s*(\d{2})(?!\d)/g, '$1$2$3').trim();
  const amountOf = (t) => {
    const m = MONEY.exec(t);
    return m ? num(m[1] || m[2]) : null;
  };
  const vis = (e) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = e.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  };
  const REFL = /consigliat|listino|invece di|prima era|\bera\b|anzich|\brrp\b|\buvp\b|\bstatt\b|prix conseill|precio recomendado|\bwas\b|list price|prezzo originale|prezzo di riferimento|ultimi 30 giorni|30 days/i;
  const SHIP = /sped|spedizion|consegna|shipping|delivery|versand|livraison|env[ií]o|\bporto\b/i;
  const COND = /extra|carrello|checkout|\bcodice\b|coupon|cashback|con (la )?carta|membri|iscritt|\bsoci\b|\bprime\b|abbonat|permuta|\brate\b|al mese|\/\s?mese|mensil|per month|\/mo\b|tan\b|taeg/i;
  const UNIT = /\/\s?(kg|g|l|lt|ml|m|m2|m²|pz|pezzo|100\s?g|100\s?ml|unit)\b|al (kg|litro|pezzo|metro)|cad\.|\bpro (kg|liter|stück)/i;
  const STRUCK = /(^|[-_\s])(old|was|strike|striked|crossed|list-?price|rrp|uvp|before|original|barrat|regular|compare|prev|previous|del)([-_\s]|$)/i;
  const FREE = /spedizione gratuita|sped\.? grat|consegna gratuita|free (shipping|delivery)|kostenlose?r? versand|livraison gratuite|env[ií]o gratis/i;
  const SAVE = /risparmi|you save|\bsave\b|sparen|[ée]conomis|ahorr|^\s*[-−–]\s?(€|\$|£|\d)|\(\s*[-−–]\s?\d+\s?%\s*\)\s*$/i;
  const CONDTXT = /(\d+\s?%|€\s?\d+|\d+\s?€).{0,30}(extra|in pi[uù]|aggiuntiv).{0,40}|(extra|ulteriore) sconto.{0,40}|sconto (extra|aggiuntivo).{0,40}|con (il )?codice\s+\S+.{0,30}|coupon.{0,40}|codice (sconto|promo).{0,40}|cashback.{0,40}/i;
  const fn = (c) => {
    const units = new Set();
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!/\d/.test(n.textContent) && !/[€$£]/.test(n.textContent)) continue;
      const pe = n.parentElement;
      if (!pe || pe.closest('script,style,noscript,template') || !vis(pe)) continue;
      // il piu' piccolo elemento che contiene un importo intero
      let u = pe;
      for (let k = 0; u && k < 4 && !MONEY.test(tidy(u.innerText || '')); k++) u = u === c ? null : u.parentElement;
      if (u && c.contains(u) && MONEY.test(tidy(u.innerText || ''))) units.add(u);
    }
    // un riquadro che contiene un altro riquadro con importo: conta il piu' interno
    const list = [...units].filter((u) => ![...units].some((o) => o !== u && u.contains(o)));
    let price = null;
    let ship = null;
    let ref = null;
    let refKind = '';
    const cond = [];
    for (const u of list) {
      const t = tidy(u.innerText || '');
      if (t.length > 160) continue;
      const amt = amountOf(t);
      if (amt === null) continue;
      const prev = u.previousElementSibling ? tidy(u.previousElementSibling.innerText || '').slice(0, 60) : '';
      const par = u.parentElement && u.parentElement !== c ? tidy(u.parentElement.innerText || '') : '';
      const ctx = [t, prev, par.length <= 90 ? par : ''].join(' ');
      if (UNIT.test(t)) continue;
      // risparmio ("Risparmi 9,87 €", "9,87 € (-17%)", "-9,87 €"): non e' un prezzo
      if (SAVE.test(t) || /risparmi|you save|sparen|economis|ahorr/i.test(prev)) continue;
      let saving = false;
      for (let e = u.parentElement, k = 0; e && e !== c && k < 3; e = e.parentElement, k++) {
        const et = tidy(e.innerText || '');
        if (et.length > 90) break;
        if (SAVE.test(et) || /saving|you-?save|risparmi|bargain/i.test(typeof e.className === 'string' ? e.className : '')) saving = true;
      }
      if (saving) continue;
      // "84,90 € + Sped. 9,90 €" in un solo elemento: prima il prezzo, dopo la parola spedizione il suo costo
      const ams = [...t.matchAll(MONEYG)];
      const si = t.search(SHIP);
      if (ams.length >= 2 && si > 0) {
        const pre = ams.filter((m) => m.index < si);
        const post = ams.filter((m) => m.index > si);
        if (pre.length && post.length) {
          if (price === null) price = num(pre[0][1] || pre[0][2]);
          if (ship === null) ship = num(post[0][1] || post[0][2]);
          continue;
        }
      }
      let struck = false;
      for (let e = u, k = 0; e && e !== c.parentElement && k < 3; e = e.parentElement, k++) {
        if (/^(DEL|S|STRIKE)$/.test(e.tagName) || /line-through/.test(getComputedStyle(e).textDecorationLine) || STRUCK.test(typeof e.className === 'string' ? e.className : '')) struck = true;
      }
      const shipHere = si >= 0 && !(ams.length && ams[0].index < si);
      if (shipHere || (SHIP.test(prev) && !FREE.test(prev) && !MONEY.test(prev) && !REFL.test(ctx))) {
        if (ship === null) ship = amt;
      } else if (COND.test(t)) {
        if (cond.length < 2) cond.push(t.slice(0, 60));
      } else if (struck || REFL.test(t) || REFL.test(prev)) {
        if (ref === null) {
          ref = amt;
          const m = /consigliat|listino|30 giorni|30 days|rrp|uvp/i.exec(ctx);
          refKind = m ? (/30/.test(m[0]) ? 'minimo 30 gg' : /listino/i.test(m[0]) ? 'listino' : 'consigliato') : 'barrato';
        }
      } else if (price === null) price = amt;
    }
    const all = tidy(c.innerText || '');
    if (ship === null && FREE.test(all)) ship = 0;
    for (const line of (c.innerText || '').split('\n')) {
      const m = CONDTXT.exec(tidy(line));
      if (m && cond.length < 2 && !cond.some((x) => m[0].includes(x) || x.includes(m[0]))) cond.push(m[0].trim().slice(0, 60));
    }
    if (ref !== null && price !== null && ref <= price) ref = null;
    return { price, ship, tot: price !== null && ship !== null ? Math.round((price + ship) * 100) / 100 : null, ref, refKind, cond };
  };
  fn.v = 2;
  window.__cbPrice = fn;
}

export function readCardsInPage(a) {
  // display:contents (componenti Angular/Lit) non ha un riquadro proprio: conta quello dei figli
  const vis = (e, d = 0) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    if (s.display === 'contents') return d < 4 && [...e.children].some((c) => vis(c, d + 1));
    if (/rect\(0/.test(s.clip) || /inset\(50%/.test(s.clipPath)) return false;
    const r = e.getBoundingClientRect();
    return r.width >= 2 && r.height >= 2;
  };
  // testo per i lettori di schermo (riquadro 1px o clip): non visibile, ma spesso riassume la scheda
  const srIn = (pe, c) => {
    let found = false;
    for (let e = pe; e && e !== c.parentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      if (s.display === 'none' || s.visibility === 'hidden') return false;
      if (s.display === 'contents') continue;
      const r = e.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || /rect\(0/.test(s.clip) || /inset\(50%/.test(s.clipPath)) found = true;
    }
    return found;
  };
  const SKIP = 'script,style,noscript,svg,template';
  // icone a legatura (chevron_right) o caratteri privati dei font di icone
  const iconish = (t) => /^[a-z]+(_[a-z]+)+$/.test(t) || /^[\uE000-\uF8FF\s]+$/.test(t);
  // testo che l'utente vede, anche se marcato aria-hidden (molti siti nascondono gli orari ai lettori e li riassumono a parte)
  const seen = (pe, t) => pe && !pe.closest(SKIP) && vis(pe) && !(pe.closest('[aria-hidden=true]') && iconish(t));
  const visText = (c) => {
    const out = [];
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n && out.length < 60; n = w.nextNode()) {
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (t && seen(n.parentElement, t)) out.push(t);
    }
    return out;
  };
  const DATA = /\b\d{1,2}[:.]\d{2}\b|\d[\d.,]*\s?(€|eur|\$|£|chf|kč|zł)|(€|\$|£)\s?\d/i;
  // URL senza parametri di tracciamento e frammento: il link resta valido e costa meno token
  const cleanUrl = (h) => {
    try {
      const u = new URL(h, location.href);
      u.hash = '';
      for (const k of [...u.searchParams.keys()]) if (/^(utm_|ref_?$|ref_src|refid|gclid|fbclid|msclkid|spm|_ga|mc_|pd_rd|pf_rd|psc$|qid$|sr$|crid$|sprefix$|dib|dib_tag|content-id|keywords$)/i.test(k)) u.searchParams.delete(k);
      // percorsi di tracciamento (/ref=sr_1_1) e titoli nel percorso dei prodotti Amazon (/titolo-lungo/dp/ASIN -> /dp/ASIN)
      u.pathname = u.pathname.replace(/\/ref=[^/]*$/i, '').replace(/^\/[^/]+\/(dp|gp\/product)\/([A-Z0-9]{10})(\/.*)?$/, '/dp/$2');
      return u.href.replace(/\?$/, '');
    } catch {
      return '';
    }
  };
  const root = (a.ref && window.__cb && window.__cb.byId.get(a.ref)) || document.body;
  if (!root) return { err: 'pagina vuota' };
  let cards = [];
  let how = '';
  if (a.selector) {
    try {
      cards = [...root.querySelectorAll(a.selector)].filter((e) => vis(e));
    } catch (e) {
      return { err: 'selector non valido' };
    }
    how = a.selector;
  } else {
    const STATE = /active|selected|open|odd|even|first|last|hover|focus|expanded|collapsed|ng-|star-inserted|disabled/i;
    const own = (e) => [...e.classList].map((c) => c.replace(/[-_]?\d+/g, '')).filter((c) => c && !STATE.test(c));
    // classi proprie e del primo figlio: i componenti (app-solution.direct / .with-change) si somigliano dentro
    const cls = (e) => new Set([...own(e), ...(e.firstElementChild ? own(e.firstElementChild).map((c) => '>' + c) : [])]);
    // fratelli con lo stesso tag e almeno una classe in comune: le varianti (diretto / con cambio) restano nello stesso gruppo
    const groupsOf = (p) => {
      const gs = [];
      for (const c of p.children) {
        const cs = cls(c);
        const g = gs.find((x) => x.tag === c.tagName && (cs.size ? [...cs].some((k) => x.cls.has(k)) : !x.cls.size));
        if (g) {
          g.els.push(c);
          cs.forEach((k) => g.cls.add(k));
        } else gs.push({ tag: c.tagName, cls: cs, els: [c] });
      }
      return gs;
    };
    let best = null;
    const consider = (els) => {
      const shown = els.filter((e) => vis(e));
      if (shown.length < 3) return;
      // misura solo il testo visibile: il testo per i lettori di schermo gonfiava gruppi di pulsanti senza dati
      const sample = shown.slice(0, 6).map(visText);
      const lens = sample.map((t) => t.join(' ').length);
      const avg = lens.reduce((x, y) => x + y, 0) / lens.length;
      const avgParts = sample.reduce((x, t) => x + t.length, 0) / sample.length;
      if (avg < 15 || avgParts < 2.5) return;
      // orari e prezzi: i risultati veri li hanno, le etichette dei filtri no
      const rich = sample.filter((t) => DATA.test(t.join(' '))).length / sample.length;
      const score = shown.length * Math.min(avg, 250) * Math.min(avgParts, 8) * (1 + 2 * rich);
      if (!best || score > best.score) best = { score, els: shown };
    };
    // visita senza i rami nascosti (menu enormi con display:none) e senza limite basso: i risultati stanno spesso in fondo
    const tw = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode: (e) => {
        if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|SELECT|DATALIST|svg)$/i.test(e.tagName) || e.matches('nav,header,footer,[role=navigation],[role=banner],[role=contentinfo]')) return NodeFilter.FILTER_REJECT;
        const s = getComputedStyle(e);
        return s.display === 'none' ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      },
    });
    let visited = 0;
    for (let p = root; p && visited < 40000; p = tw.nextNode(), visited++) {
      if (p.children.length < 3) continue;
      for (const g of groupsOf(p)) if (g.els.length >= 3) consider(g.els);
    }
    if (!best) {
      // schede divise in righe di griglia (2 per riga) o in piu' contenitori: stesso tag e stessa classe con un link,
      // anche sotto genitori diversi
      const sig = new Map();
      for (const e of root.querySelectorAll('[class]')) {
        if (e.closest('nav,header,footer,[role=navigation],[role=banner],[role=contentinfo]')) continue;
        if (!e.matches('a[href]') && !e.querySelector('a[href]')) continue;
        const c0 = own(e)[0];
        if (!c0) continue;
        const k = e.tagName + '.' + c0;
        if (!sig.has(k)) sig.set(k, []);
        sig.get(k).push(e);
      }
      for (const els of sig.values()) {
        if (els.length < 3 || els.length > 400) continue;
        consider(els.filter((e) => !els.some((o) => o !== e && o.contains(e))));
      }
    }
    if (best) {
      // righe di una griglia (2-4 prodotti per riga) scelte come schede: si scende ai prodotti che contengono
      const rowsOf = best.els;
      const cnt = new Map();
      for (const e of rowsOf) {
        const local = new Map();
        for (const d of e.querySelectorAll('[class]')) {
          if (!d.matches('a[href]') && !d.querySelector('a[href]')) continue;
          const c0 = own(d)[0];
          if (!c0) continue;
          const k = d.tagName + '.' + c0;
          if (!local.has(k)) local.set(k, []);
          local.get(k).push(d);
        }
        for (const [k, ds] of local) if (ds.length >= 2) cnt.set(k, [...(cnt.get(k) || []), ...ds.filter((d) => !ds.some((o) => o !== d && o.contains(d)))]);
      }
      const prev = best;
      let inner = null;
      for (const ds of cnt.values()) {
        const hosts = new Set(ds.map((d) => rowsOf.find((r) => r.contains(d))));
        if (hosts.size < rowsOf.length * 0.8) continue;
        // prodotti diversi: link diversi e (quasi) tutti con un prezzo o un orario
        const hrefs = new Set(ds.map((d) => (d.matches('a[href]') ? d : d.querySelector('a[href]')).getAttribute('href')));
        if (hrefs.size < ds.length * 0.8) continue;
        const withData = ds.filter((d) => DATA.test(visText(d).join(' '))).length;
        if (withData < ds.length * 0.7) continue;
        best = null;
        consider(ds);
        if (best && (!inner || best.score > inner.score)) inner = best;
      }
      best = inner || prev;
    }
    if (best) {
      cards = best.els;
      const f = cards[0];
      const shared = [...f.classList].filter((k) => !STATE.test(k) && cards.every((c) => c.classList.contains(k)));
      how = f.tagName.toLowerCase() + (shared.length ? '.' + shared.slice(0, 2).join('.') : '');
    }
  }
  if (!cards.length) return { err: 'nessun gruppo di schede ripetute: usa selector, oppure mode "table"/"text"' };
  // riquadri in testa o in coda senza prezzi ne' orari (widget "bestseller", intestazioni) in un elenco che li ha quasi sempre
  if (!a.selector && cards.length >= 5) {
    const has = cards.map((c) => DATA.test(visText(c).join(' ')));
    if (has.filter(Boolean).length / cards.length >= 0.7) {
      let s = 0;
      let e = cards.length;
      while (s < e && !has[s]) s++;
      while (e > s && !has[e - 1]) e--;
      cards = cards.slice(s, e);
    }
  }
  // i pulsanti e i link di ogni scheda escono con il loro ref: si sceglie un risultato senza un'altra vista
  const ACT = 'a[href],button,[role=button],[role=link],[role=tab],[role=radio],[role=checkbox],input:not([type=hidden]),select,textarea';
  const byEl = window.__cb && window.__cb.byEl;
  const idOf = (e) => (byEl && e && byEl.get(e)) || '';
  const partsOf = cards.map((c) => {
    const parts = [];
    const done = new Set();
    const whole = idOf(c.closest(ACT)) || (c.matches(ACT) ? idOf(c) : '');
    const w = document.createTreeWalker(c, NodeFilter.SHOW_TEXT);
    const hidden = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const t = n.textContent.replace(/\s+/g, ' ').trim();
      if (!t || t.length < 1) continue;
      const pe = n.parentElement;
      if (!pe || pe.closest(SKIP)) continue;
      if (!seen(pe, t)) {
        const sr = !pe.closest('[aria-hidden=true]') && !(pe.closest(ACT) && pe.closest(ACT) !== c && c.contains(pe.closest(ACT))) && srIn(pe, c);
        if (sr && !hidden.includes(t)) hidden.push(t);
        continue;
      }
      let v = t.length > 60 ? t.slice(0, 59) + '…' : t;
      const act = pe.closest(ACT);
      const id = act && act !== c && c.contains(act) ? idOf(act) : '';
      if (id) {
        if (done.has(id)) continue;
        done.add(id);
        v = `[${id} ${v}]`;
      }
      if (parts[parts.length - 1] !== v && !parts.includes(v)) parts.push(v);
    }
    for (const e of c.querySelectorAll(ACT)) {
      const id = idOf(e);
      if (!id || done.has(id) || !vis(e) || done.size > 5) continue;
      done.add(id);
      const lab = (e.getAttribute('aria-label') || e.getAttribute('title') || (typeof e.value === 'string' ? e.value : '') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
      parts.push(`[${id}${lab ? ' ' + lab : ''}]`);
    }
    // testo uguale all'etichetta di un pulsante della scheda ("Aggiungi al carrello" | [e64 Aggiungi al carrello]): solo il pulsante
    for (let k = parts.length - 1; k >= 0; k--) if (!parts[k].startsWith('[') && parts.some((y) => y.startsWith('[') && y.endsWith(' ' + parts[k] + ']'))) parts.splice(k, 1);
    // riassunto per i lettori di schermo ("partenza ore 18:28 arrivo ore 19:16") solo se porta orari, prezzi o date che non si vedono
    const shownText = parts.join(' ');
    const extra = hidden.filter((t) => (t.match(/\d{1,2}[:.]\d{2}\b|\d+,\d{2}|\d{1,2}\/\d{1,2}/g) || []).some((x) => !shownText.includes(x)));
    if (extra.length) parts.unshift(...extra.map((t) => (t.length > 120 ? t.slice(0, 119) + '…' : t)));
    // prezzo: spedizione, totale, riferimento e sconti condizionati (questi fuori dal testo: non sono il prezzo)
    let pr = null;
    try {
      pr = window.__cbPrice ? window.__cbPrice(c) : null;
    } catch {}
    if (pr && pr.cond.length)
      for (let k = parts.length - 1; k >= 0; k--) if (!parts[k].startsWith('[') && pr.cond.some((x) => x.includes(parts[k]) || (parts[k].length > 8 && parts[k].includes(x)))) parts.splice(k, 1);
    let url = '';
    if (a.links) {
      // link della scheda: la scheda intera, altrimenti il link con il testo piu' lungo (il titolo)
      let l = c.closest('a[href]') || (c.matches('a[href]') ? c : null);
      if (!l) {
        let bestLen = -1;
        for (const x of c.querySelectorAll('a[href]')) {
          const n = (x.innerText || '').trim().length;
          if (n > bestLen && !/^(javascript|mailto|tel):/i.test(x.getAttribute('href') || '')) [l, bestLen] = [x, n];
        }
      }
      if (l) url = cleanUrl(l.href);
    }
    return { parts, whole, url, pr };
  });
  // testi presenti in tutte le schede (stazioni di partenza e arrivo, etichetta del pulsante): una riga "in tutte"
  const common = [];
  if (partsOf.length >= 3) {
    const every = (pred) => partsOf.every((x) => x.parts.filter(pred).length === 1);
    for (const p of partsOf[0].parts) {
      const m = /^\[\S+ (.+)\]$/.exec(p);
      if (m) {
        const lab = m[1];
        const isLab = (x) => x.endsWith(' ' + lab + ']') && /^\[\S+ /.test(x);
        if (every(isLab)) {
          common.push(`[ref]=${lab}`);
          for (const x of partsOf) x.parts = x.parts.map((y) => (isLab(y) ? y.slice(0, y.indexOf(' ')) + ']' : y));
        }
      } else if (p.length >= 3 && !/^[\d\s.,:€$£%-]+$/.test(p) && every((x) => x === p)) {
        common.push(p);
        for (const x of partsOf) x.parts = x.parts.filter((y) => y !== p);
      }
    }
  }
  // i link con la stessa origine escono come percorso: l'origine una volta sola nella riga "in tutte"
  const urls = partsOf.map((x) => x.url).filter(Boolean);
  let origin = '';
  if (urls.length) {
    const o0 = new URL(urls[0]).origin;
    if (urls.every((u) => u.startsWith(o0 + '/'))) {
      origin = o0;
      common.push(`url:${o0}+percorso`);
    }
  }
  const eur = (n) => n.toFixed(2).replace('.', ',');
  const items = partsOf.slice(0, 300).map(({ parts, whole, url, pr }) => {
    let s = parts.join(' | ');
    if (s.length > 320) s = s.slice(0, 319) + '…';
    if (pr) {
      if (pr.tot !== null && pr.ship) s += ` | tot ${eur(pr.tot)}€ (sped ${eur(pr.ship)}€)`;
      if (pr.ref !== null && pr.price !== null) {
        const pct = Math.round((1 - pr.price / pr.ref) * 100);
        s += ` | rif ${eur(pr.ref)}€ ${pr.refKind} -${pct}%` + (pct >= 50 ? ' ⚠ sconto non plausibile' : /consigliato|listino/.test(pr.refKind) ? ' (non e\' un prezzo di vendita)' : '');
      }
      if (pr.cond.length) s += ` | cond:"${pr.cond.join('; ')}" non confermato`;
    }
    if (whole) s += ` →${whole}`;
    if (url) {
      let u = origin ? url.slice(origin.length) : url;
      if (u.length > 140) u = u.slice(0, 139) + '…';
      s += ` url:${u}`;
    }
    return { row: s, p: pr ? pr.price : null, t: pr ? (pr.tot !== null ? pr.tot : pr.price) : null };
  });
  return { total: items.length, sel: how, common, items };
}

/** Risultati di una pagina di ricerca (DuckDuckGo HTML, Bing, generica): titolo, URL reale, estratto. Niente annunci. */
export function searchResultsInPage(a) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const real = (href) => {
    try {
      const u = new URL(href, location.href);
      const dd = u.searchParams.get('uddg');
      if (dd) return dd;
      // Bing: /ck/a?...&u=a1<base64url>
      const bu = u.hostname.endsWith('bing.com') && u.searchParams.get('u');
      if (bu && bu.startsWith('a1')) return atob(bu.slice(2).replace(/-/g, '+').replace(/_/g, '/'));
      return u.href;
    } catch {
      return href;
    }
  };
  const engines = [
    { box: '.result:not(.result--ad), .web-result', link: 'a.result__a', snip: '.result__snippet' },
    { box: 'li.b_algo', link: 'h2 a', snip: '.b_caption p, .b_lineclamp2, .b_lineclamp3' },
    { box: '[data-testid=result], article', link: 'h2 a, h3 a, a[data-testid=result-title-a]', snip: '[data-result=snippet], p' },
  ];
  const seen = new Set();
  const out = [];
  for (const e of engines) {
    for (const box of document.querySelectorAll(e.box)) {
      if (box.closest('.result--ad, .b_ad, [data-testid=ad]')) continue;
      const l = box.querySelector(e.link);
      if (!l || !l.getAttribute('href')) continue;
      const url = real(l.getAttribute('href'));
      if (!/^https?:/i.test(url) || seen.has(url)) continue;
      seen.add(url);
      const s = box.querySelector(e.snip);
      out.push({ title: norm(l.textContent).slice(0, 120), url, snip: s ? norm(s.textContent).slice(0, a.snip || 180) : '' });
      if (out.length >= a.max) break;
    }
    if (out.length) break;
  }
  return out;
}

/** Elemento sotto un punto (coordinate CSS del viewport): ref noto, tag, testo e sensibilita'. */
export function hitTestInPage(a) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const fold = (s) => norm(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  let h = document.elementFromPoint(a.x, a.y);
  while (h && h.shadowRoot) {
    const inner = h.shadowRoot.elementFromPoint(a.x, a.y);
    if (!inner || inner === h) break;
    h = inner;
  }
  if (!h) return { tag: '' };
  const S = window.__cb;
  let id = '';
  for (let e = h, k = 0; e && k < 12; k++) {
    const v = S && S.byEl.get(e);
    if (v) {
      id = v;
      break;
    }
    e = e.parentElement || (e.getRootNode && e.getRootNode().host) || null;
  }
  const text = norm(h.innerText || h.textContent || h.getAttribute('aria-label') || h.getAttribute('title') || '').slice(0, 60);
  const STRONG = /(invi[ao]\b|invio|inoltr|trasmett|protocoll|conferm|\bpaga|pagament|acquist|elimin|cancell|rimuov|pubblic|\bsalva|submit|\bsend\b|confirm|\bpay\b|purchase|\bbuy\b|checkout|delete|remove|publish|\bsave\b|envoyer|confirmer|valider|supprimer|payer|acheter|enviar|confirmar|eliminar|pagar|comprar|absenden|bestatigen|loschen|bezahlen|kaufen)/;
  return { id, tag: h.tagName.toLowerCase(), text, s: STRONG.test(fold(text)) ? 'c' : '' };
}

/** Disegna sopra la pagina le etichette dei ref visibili (stile "set of marks"); restituisce quante. */
export function labelsInPage() {
  const S = window.__cb;
  if (!S) return 0;
  document.getElementById('__cb_labels')?.remove();
  const box = document.createElement('div');
  box.id = '__cb_labels';
  box.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  let n = 0;
  for (const [id, el] of S.byId) {
    if (!el.isConnected) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) continue;
    const o = document.createElement('div');
    o.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;outline:2px solid #e8a33d;`;
    const t = document.createElement('div');
    t.textContent = id;
    t.style.cssText = `position:fixed;left:${Math.max(0, r.left)}px;top:${Math.max(0, r.top - 14)}px;font:bold 11px/13px monospace;background:#e8a33d;color:#000;padding:0 2px;`;
    box.append(o, t);
    n++;
  }
  document.documentElement.append(box);
  return n;
}

export function clearLabelsInPage() {
  document.getElementById('__cb_labels')?.remove();
}

/** Coppie etichetta-valore e righe di testo visibili, per l'estrazione tipizzata (il confronto lo fa il motore). */
export function pairsInPage(a) {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const cut = (s, n) => (s.length > n ? s.slice(0, n) : s);
  const root = (a && a.scope && document.querySelector(a.scope)) || document.querySelector('main,[role=main]') || document.body;
  const vis = (e) => !e.checkVisibility || e.checkVisibility({ visibilityProperty: true });
  const pairs = [];
  root.querySelectorAll('dt').forEach((dt) => {
    const dd = dt.nextElementSibling;
    if (dd && dd.tagName === 'DD' && vis(dt)) pairs.push({ l: norm(dt.textContent), v: cut(norm(dd.innerText || dd.textContent), 200), k: 'dl' });
  });
  root.querySelectorAll('tr').forEach((tr) => {
    const c = tr.querySelectorAll('th,td');
    if (c.length === 2 && vis(tr)) pairs.push({ l: norm(c[0].textContent), v: cut(norm(c[1].innerText || c[1].textContent), 200), k: 'tr' });
  });
  root.querySelectorAll('label').forEach((lb) => {
    const c = lb.control;
    if (c && 'value' in c && c.type !== 'password' && vis(lb)) pairs.push({ l: norm(lb.textContent), v: cut(String(c.value), 200), k: 'form' });
  });
  const lines = norm(root.innerText || '') ? (root.innerText || '').split('\n').map(norm).filter(Boolean).slice(0, 400).map((l) => cut(l, 240)) : [];
  // tabelle con intestazione: righe come oggetti
  const tables = [...root.querySelectorAll('table')].filter(vis).slice(0, 5).map((t) => {
    const head = [...t.querySelectorAll('thead th, tr:first-child th')].map((h) => norm(h.textContent));
    const rows = [...t.querySelectorAll('tbody tr, tr')].filter((r) => r.querySelector('td')).slice(0, 300).map((r) => [...r.querySelectorAll('td,th')].map((c) => cut(norm(c.innerText || c.textContent), 120)));
    return { head, rows };
  });
  return JSON.stringify({ pairs: pairs.slice(0, 300), lines, tables });
}

/** Coppie etichetta/valore di una scheda tecnica (dl, tabelle, righe a due colonne, "Etichetta: valore") e prezzo del prodotto. */
export function specPairsInPage() {
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const vis = (e) => {
    const s = getComputedStyle(e);
    if (s.display === 'none' || s.visibility === 'hidden') return false;
    const r = e.getBoundingClientRect();
    return r.width >= 1 && r.height >= 1;
  };
  const BAR = 'script,style,noscript,template,nav,header,footer,[role=navigation],[role=banner],[role=contentinfo]';
  const pairs = [];
  const seen = new Set();
  const add = (l, v) => {
    l = norm(l).replace(/[:：]\s*$/, '');
    v = norm(v);
    if (!l || !v || l.length > 60 || v.length > 160 || l === v || /^\d+([.,]\d+)?$/.test(l)) return;
    const k = l.toLowerCase() + '\u0000' + v;
    if (seen.has(k) || pairs.length >= 400) return;
    seen.add(k);
    pairs.push([l, v]);
  };
  // anche i pannelli chiusi ("Specifiche" a fisarmonica): sono nel documento
  document.querySelectorAll('dt').forEach((dt) => {
    if (dt.closest(BAR)) return;
    const dd = dt.nextElementSibling;
    if (dd && dd.tagName === 'DD') add(dt.textContent, dd.textContent);
  });
  document.querySelectorAll('tr').forEach((tr) => {
    if (tr.closest(BAR)) return;
    const c = tr.querySelectorAll(':scope > th, :scope > td');
    if (c.length === 2) add(c[0].textContent, c[1].textContent);
  });
  // righe a due colonne fatte di div/span/li
  for (const e of document.body.querySelectorAll('li,div,p,span')) {
    if (pairs.length >= 400) break;
    const ch = e.children;
    if (ch.length !== 2 || ch[0].children.length > 2 || ch[1].children.length > 3 || e.closest(BAR)) continue;
    const l = norm(ch[0].textContent);
    const v = norm(ch[1].textContent);
    if (l && v && l.length <= 50 && v.length <= 120 && !/[.!?]$/.test(l)) add(l, v);
  }
  const main = document.querySelector('main,[role=main]') || document.body;
  const lines = (main.innerText || '').split('\n').map(norm).filter(Boolean).slice(0, 1500);
  for (let i = 0; i < lines.length; i++) {
    const m = /^([^:]{2,50}):\s*(.{1,140})$/.exec(lines[i]);
    if (m && !/https?$/i.test(m[1])) add(m[1], m[2]);
  }
  const h1 = [...document.querySelectorAll('h1')].find(vis);
  const title = norm(h1 ? h1.textContent : document.title).slice(0, 140);
  // prezzo del prodotto: il primo antenato del titolo che contiene un importo
  let price = null;
  const MONEY = /(€|eur\b|\$|£|chf)\s?\d|\d[\d.,]*\s?(€|eur\b|\$|£|chf)/i;
  if (window.__cbPrice && h1) {
    let e = h1.parentElement;
    for (let k = 0; e && e !== document.body && k < 7; k++, e = e.parentElement) {
      if (MONEY.test(e.innerText || '')) {
        try {
          const p = window.__cbPrice(e);
          if (!price || (price.price === null && p.price !== null)) price = p;
        } catch {}
        if (price && price.price !== null) break;
      }
    }
  }
  return { title, pairs, price };
}

/**
 * Verifiche anti-bot (CAPTCHA, pagine "Just a moment", bot manager).
 * block: la pagina e' bloccata finche' non si supera la verifica (muro a pagina intera o puzzle aperto).
 * Altrimenti e' un riquadro dentro un modulo: solved dice se e' gia' stato risolto.
 */
export function challengeInPage() {
  const onScreen = (e) => {
    if (!e || !e.getBoundingClientRect) return false;
    const r = e.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom < 0 || r.right < 0 || r.top > innerHeight + 2000) return false;
    const s = getComputedStyle(e);
    return s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05;
  };
  const any = (sel) => [...document.querySelectorAll(sel)].find((e) => onScreen(e) && !(e.closest && e.closest('.grecaptcha-badge')));
  const filled = (sel) => [...document.querySelectorAll(sel)].some((e) => (e.value || '').length > 8);
  const title = document.title || '';
  const body = ((document.body && document.body.innerText) || '').replace(/\s+/g, ' ').slice(0, 4000);
  const WALL =
    /(just a moment|un momento\b|one more step|attention required|verify(ing)? (that )?you are (a )?human|verify(ing)? you'?re (a )?human|checking (your browser|if the site connection is secure)|verifica(re)? (di essere|che sei|che tu sia) (un )?(essere )?uman|controllo del browser|i'?m not a robot|non sono un robot|are you a (robot|human)|press (and|&) hold|tieni premuto|unusual traffic|traffico insolito|prove you'?re (not a robot|human)|access to this page has been denied|vérification de sécurité|êtes-vous un robot|verifique que (é|es) humano|sind sie ein mensch|bestätigen sie, dass sie ein mensch sind)/i;
  const kindOf = (src) =>
    /challenges\.cloudflare|turnstile/i.test(src) ? 'Turnstile' : /hcaptcha/i.test(src) ? 'hCaptcha' : /recaptcha/i.test(src) ? 'reCAPTCHA' : 'CAPTCHA';

  // 0) blocco definitivo del sito (Cloudflare 1020 "you have been blocked", Akamai "Access Denied", pagine di errore con
  // codice di riferimento): non c'e' niente da risolvere, aspettare l'utente non serve
  const HARD = /(sorry, you have been blocked|you are unable to access|access denied|you don'?t have permission to access|the requested url was rejected|request (was )?blocked|accesso negato|error 10(05|06|07|20)\b|something has gone wrong.{0,300}reference id)/i;
  if (body.length < 3000 && document.links.length < 30 && document.querySelectorAll('input:not([type=hidden])').length < 2 && HARD.test(title + ' ' + body)) return { kind: 'blocco', block: true, hard: true };
  // 1) muri a pagina intera
  if ((window._cf_chl_opt && (WALL.test(title + ' ' + body) || body.length < 150)) || any('#challenge-form,#challenge-running,#challenge-stage,#cf-challenge-running,.cf-browser-verification,#cf-please-wait,#cf-wrapper #challenge-body-text'))
    return { kind: 'Cloudflare', block: true };
  if (any('iframe[src*="captcha-delivery.com"],iframe[src*="geo.captcha-delivery"]')) return { kind: 'DataDome', block: true };
  if (any('#px-captcha,#px-captcha-wrapper,iframe[src*="px-cloud.net"],iframe[src*="perimeterx"]')) return { kind: 'PerimeterX', block: true };
  if (any('awswaf-captcha,#captcha-container[data-awswaf],#aws-waf-token') || window.AwsWafCaptcha) return { kind: 'AWS WAF', block: true };
  if (any('iframe[src*="arkoselabs"],iframe[src*="funcaptcha"],#FunCaptcha,#arkose,#arkoseFrame')) return { kind: 'Arkose', block: true };
  if (any('.geetest_panel_box,.geetest_box,.geetest_popup_wrap')) return { kind: 'GeeTest', block: true };
  // DuckDuckGo: "bots use DuckDuckGo too", griglia di immagini da selezionare
  if (/bots use duckduckgo too|confirm this search was made by a human/i.test(body)) return { kind: 'DuckDuckGo', block: true };
  // puzzle a immagini aperto (reCAPTCHA / hCaptcha)
  const puzzle = any('iframe[src*="recaptcha/api2/bframe"],iframe[src*="recaptcha/enterprise/bframe"],iframe[src*="hcaptcha"][src*="frame=challenge"]');
  if (puzzle && puzzle.getBoundingClientRect().height > 120) return { kind: kindOf(puzzle.src), block: true };
  const shortPage = body.length < 900 && document.querySelectorAll('input:not([type=hidden]),select,textarea').length < 3 && document.links.length < 8;
  if (WALL.test(title) ? body.length < 2500 || shortPage : shortPage && WALL.test(body)) return { kind: 'anti-bot', block: true };
  // muro dentro il sito: intestazione e piede normali (molti link), ma il contenuto principale e' solo la richiesta di
  // verifica (Open Library: "Verifica di essere un umano per continuare"); la pagina intera non e' corta
  if (WALL.test(body)) {
    const m = document.querySelector('main,[role=main]');
    let core = m && onScreen(m) ? m.innerText || '' : '';
    if (!core) {
      core = (document.body && document.body.innerText) || '';
      for (const e of document.querySelectorAll('header,nav,footer,[role=banner],[role=navigation],[role=contentinfo]')) {
        const x = e.innerText || '';
        if (x.length > 20) core = core.replace(x, ' ');
      }
    }
    core = core.replace(/\s+/g, ' ').trim();
    const fields = (m || document).querySelectorAll('input:not([type=hidden]):not([type=search]),select,textarea').length;
    if (core.length < 400 && WALL.test(core) && fields < 3) return { kind: 'anti-bot', block: true };
  }

  // 2) riquadri dentro un modulo
  const RESP = '[name="g-recaptcha-response"],[name="h-captcha-response"],[name="cf-turnstile-response"],[name="frc-captcha-solution"],[name="mtcaptcha-verifiedtoken"]';
  const widget = any(
    '.g-recaptcha:not([data-size=invisible]),.h-captcha:not([data-size=invisible]),.cf-turnstile,.frc-captcha,.mtcaptcha,' +
      'iframe[src*="recaptcha"][src*="anchor"]:not([src*="size=invisible"]),iframe[src*="hcaptcha"][src*="frame=checkbox"],iframe[src*="challenges.cloudflare.com"]'
  );
  if (widget) {
    const cls = widget.className && typeof widget.className === 'string' ? widget.className : '';
    const kind = /frc-/.test(cls) ? 'Friendly Captcha' : /mtcaptcha/.test(cls) ? 'MTCaptcha' : kindOf((widget.src || '') + ' ' + cls.replace('g-recaptcha', 'recaptcha').replace('h-captcha', 'hcaptcha').replace('cf-turnstile', 'turnstile'));
    return { kind, block: false, solved: filled(RESP) };
  }
  // CAPTCHA a immagine classico: immagine + campo dove scrivere il codice
  const img = any('img[src*="captcha" i],img[id*="captcha" i],img[alt*="captcha" i],img[class*="captcha" i],canvas[id*="captcha" i]');
  if (img) {
    const inp = [...document.querySelectorAll('input[name*="captcha" i],input[id*="captcha" i],input[placeholder*="captcha" i],input[aria-label*="captcha" i]')].find(onScreen);
    return { kind: 'CAPTCHA a immagine', block: false, solved: !!(inp && inp.value.trim().length >= 3) };
  }
  return null;
}

/** Barra in cima alla pagina che avvisa l'utente: Colibri e' in pausa finche' non completa la verifica. */
export function humanBannerInPage(a) {
  const old = document.getElementById('__colibri_human');
  if (!a || !a.show) {
    if (old) old.remove();
    return;
  }
  if (old) return;
  const it = /^it/i.test(navigator.language || '');
  const d = document.createElement('div');
  d.id = '__colibri_human';
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText =
    'position:fixed;top:0;left:0;right:0;z-index:2147483647;pointer-events:none;padding:10px 16px;font:600 15px/1.35 system-ui,sans-serif;' +
    'color:#04121a;background:linear-gradient(90deg,#67e8f9,#a78bfa);box-shadow:0 2px 12px rgba(0,0,0,.35);text-align:center';
  d.textContent = it
    ? `🐦 Colibri è in pausa: completa la verifica (${a.kind}) qui sotto, poi riprendo da solo.`
    : `🐦 Colibri is paused: complete the check (${a.kind}) below, then I'll continue on my own.`;
  (document.body || document.documentElement).appendChild(d);
}

/** Il modulo dell'elemento (o di quello attivo) contiene un CAPTCHA? */
export function captchaFormInPage(el) {
  const a = el || document.activeElement;
  const f = a && (a.form || (a.closest && a.closest('form')));
  if (!f) return false;
  return !!f.querySelector(
    '.g-recaptcha,.h-captcha,.cf-turnstile,.frc-captcha,.mtcaptcha,iframe[src*="recaptcha"],iframe[src*="hcaptcha"],iframe[src*="challenges.cloudflare.com"],' +
      '[name="g-recaptcha-response"],[name="h-captcha-response"],[name="cf-turnstile-response"],input[name*="captcha" i],img[src*="captcha" i]'
  );
}
