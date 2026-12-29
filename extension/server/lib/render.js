// Rendering compatto delle viste: una riga per elemento, diff tra viste.

/** Stima token: ~3,6 caratteri per token su testo italiano misto a id. */
export const estTokens = (s) => Math.ceil((s || '').length / 3.6);

const q = (s) => `"${s}"`;

/** mode: 'full' (vista), 'chg' (riga variata: senza ruolo e opzioni), 'neutral' (senza valore, per confronti) */
export function lineOf(it, withCtx, mode = 'full') {
  let l = mode === 'chg' ? it.id : `${it.id} ${it.role}`;
  if (it.card && it.name?.includes(it.card.title) && it.card.tags.some(tag=>it.name.includes(tag))) {
    // Keep the original accessible name on the item for matching and clicks.
    let extra=it.name.replace(it.card.title,'');
    for (const tag of it.card.tags) extra=extra.replace(tag,'');
    extra=extra.replace(/\s+/g,' ').trim();
    l+=' '+q(it.card.title)+' · badge: '+it.card.tags.join(', ')+(extra?' · '+extra:'');
  } else if (it.name) l += ' ' + q(it.name);
  if (mode !== 'neutral') {
    if (it.checked !== undefined) l += it.checked ? ' [x]' : ' [ ]';
    if (it.suggestions) l += ' value=' + JSON.stringify(it.value);
    else if (it.value) l += ' =' + q(it.value);
  }
  if (it.suggestions) {
    const { rows, total } = it.suggestions;
    l += ' suggestions(' + total + ')=' + JSON.stringify(rows);
    if (rows.length < total) l += ' · describe ref:' + it.id + ' offset:' + rows.length;
  }
  if (mode === 'full') {
    if (it.flags?.includes('off') && !it.s && it.gx?.ph)
      l += it.name === it.gx.ph ? ' (placeholder)' : ' placeholder='+JSON.stringify(it.gx.ph.slice(0,100));
    if (Array.isArray(it.options) && it.options.length > 1) l += ' opz:' + it.options.join('|');
    else if (typeof it.options === 'number') l += ` opz:${it.options}`;
  }
  if (it.flags && it.flags.length) l += ' ' + it.flags.join(' ');
  if (it.s) l += ' !' + it.s;
  if (it.msg && mode !== 'neutral') l += ' »' + q(it.msg);
  if (withCtx && it.ctx && it.ctx !== it.name) l += ' @' + q(it.ctx);
  return l;
}

/**
 * Sequenze di elementi uguali con ref e numeri consecutivi (giorni di un calendario, pagine, taglie): una riga sola.
 * Il ref del k-esimo si ricava dal primo (e100 + k), quindi non si perde nessun riferimento.
 */
const idNum = (id) => {
  const m = /^(f\d+)?e(\d+)$/.exec(id || '');
  return m ? [m[1] || '', +m[2]] : null;
};
const numOf = (s) => {
  const m = /\d+/.exec(s || '');
  return m ? +m[0] : null;
};
const sameKind = (a, b) => a.role === b.role && a.reg === b.reg && (a.flags || []).join() === (b.flags || []).join() && (a.s || '') === (b.s || '') && !a.value === !b.value && a.checked === b.checked;
export function runAt(items, k, min = 6) {
  const a = items[k];
  const n0 = idNum(a.id);
  if (!n0 || a.suggestions || numOf(a.name) === null) return 0;
  let j = k;
  while (j + 1 < items.length) {
    const p = items[j];
    const b = items[j + 1];
    const nb = idNum(b.id);
    const vb = numOf(b.name);
    // il numero cresce di 1; quando ricomincia (nuovo mese) inizia una riga nuova, cosi' ogni riga e' un mese
    if (!nb || b.suggestions || nb[0] !== n0[0] || nb[1] !== n0[1] + (j + 1 - k) || vb === null || !sameKind(a, b) || vb !== numOf(p.name) + 1) break;
    j++;
  }
  return j - k + 1 >= min ? j - k + 1 : 0;
}
export function runLine(g) {
  const a = g[0];
  const z = g[g.length - 1];
  let l = `${a.id}..${z.id} ${a.role} ${q(a.name)}..${q(z.name)} (${g.length}, ref e numeri consecutivi)`;
  if (a.flags && a.flags.length) l += ' ' + a.flags.join(' ');
  if (a.s) l += ' !' + a.s;
  return l;
}

// parametri di tracciamento: non dicono niente su cosa mostra la pagina
const TRACK_RE = /^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|_ga|_gl|igshid|yclid|ref_src)$/i;
/** URL accorciato. full: dopo un cambio di pagina causato da un'azione la query resta (valori inviati, filtri, ricerca), fino a 300 caratteri. */
export function shortUrl(u, full = false) {
  if (!u || (u.length <= 100 && !full)) return u;
  try {
    const x = new URL(u);
    for (const k of [...x.searchParams.keys()]) if (TRACK_RE.test(k)) x.searchParams.delete(k);
    const p = x.pathname.length > 70 ? x.pathname.slice(0, 69) + '…' : x.pathname;
    if (full) {
      const qs = x.search.length > 300 ? x.search.slice(0, 299) + '…' : x.search;
      return x.origin + p + qs;
    }
    if (u.length <= 100) return u;
    return x.origin + p + (x.search || x.hash ? '?…' : '');
  } catch {
    return u.slice(0, 99) + '…';
  }
}

function headerLines(snap, url, tabs, fullUrl = false, compact = false) {
  const m = snap.meta || {};
  const out = [];
  url = shortUrl(url, fullUrl);
  out.push(m.title ? `${url} | ${m.title}` : url);
  const info = [];
  if (m.h1 && m.h1 !== m.title && !(compact && m.title?.includes(m.h1))) info.push('h1: ' + m.h1);
  if (m.h > m.vh && (!compact || m.y)) info.push(`scroll ${m.y}/${m.h - m.vh}`);
  if (tabs > 1) info.push((snap.en?'tabs ':'schede ')+tabs);
  if (info.length) out.push(info.join(' · '));
  if (snap.captcha) out.push(captchaLine(snap));
  if (snap.login) out.push(snap.en?"Password field. Ask the user to sign in in the browser.":"campo password: l'accesso lo fa l'utente nella finestra del browser");
  if (snap.modal) out.push(snap.en?`[MODAL ${q(snap.modal)}] dialog elements only`:`[MODALE ${q(snap.modal)}] solo i suoi elementi`);
  for (const a of snap.alerts) out.push('! ' + a);
  return out;
}

function captchaLine(snap) {
  const c = snap.challenge;
  if (snap.en) {
    if (c?.block) return `CHALLENGE ${c.kind}: ask the user to complete it in the browser, then browse_view`;
    return 'CAPTCHA'+(c?' '+c.kind:'')+(c?.solved?' solved':': user must solve it in the browser');
  }
  if (!c) return "CAPTCHA: lo risolve l'utente nella finestra del browser";
  if (c.block) return `VERIFICA ${c.kind}: pagina bloccata, chiedi all'utente di completarla nella finestra, poi browse_view`;
  return c.solved ? `CAPTCHA ${c.kind}: risolto` : `CAPTCHA ${c.kind}: all'invio Colibri aspetta che l'utente lo risolva`;
}

/** Filtro "a|b|c": alternative (non un'espressione regolare), confronto senza maiuscole. */
export function filterAlts(filter) {
  return String(filter || '')
    // scritto come espressione regolare ("Comune di Pozzuoli \(NA\)"): le barre davanti alla punteggiatura non contano
    .replace(/\\([()[\]{}.*+?^$\\-])/g, '$1')
    .toLowerCase()
    .split('|')
    .map((s) => s.trim())
    .filter(Boolean);
}
export function matchesFilter(text, alts) {
  const t = String(text || '').toLowerCase();
  return alts.some((a) => t.includes(a));
}

/** Vista completa (o filtrata/paginata) della pagina. */
export function renderView(snap, { url, tabs = 1, scope = 'main', filter = '', offset = 0, max = 120, maxChars = 5000, rows = true, fullUrl = false } = {}) {
  const out = headerLines(snap, url, tabs, fullUrl, rows === false);
  let items = snap.items;
  if (rows === false) {
    // solo intestazione e conteggi: chi conosce gia' i nomi dei campi agisce subito con browse_do/browse_task
    const n = { campi: 0, pulsanti: 0, link: 0 };
    for (const i of items) {
      if (i.role === 'link') n.link++;
      else if (i.role === 'btn') n.pulsanti++;
      else n.campi++;
    }
    const counts = Object.entries(n).filter(([, v]) => v).map(([k, v]) => `${v} ${k}`);
    const tr = snap.en ? { pulsanti: 'buttons', campi: 'fields', link: 'links' } : null;
    const counts2 = tr ? Object.entries(n).filter(([, v]) => v).map(([k, v]) => `${v} ${tr[k] || k}`) : counts;
    out.push(counts2.length === 1 ? counts2[0] : counts2.length ? `${items.length} ${snap.en ? 'items' : 'elementi'} (${counts2.join(', ')})` : (snap.en ? '0 items' : '0 elementi'));
    return out.join('\n');
  }
  const alts = filterAlts(filter);
  const f = alts.join('|');
  if (f) {
    const all = items;
    const hit = all.map((i) => matchesFilter(`${i.name} ${i.role} ${i.value || ''} ${i.ctx || ''}`, alts));
    // pochi risultati: anche le 1-2 voci dello stesso tipo strette tra due risultati ("Pandina (2024 – )" tra
    // "Fiat Panda" e "Panda III"), che senza la parola cercata sparirebbero dall'elenco
    const idx = hit.flatMap((h, k) => (h ? [k] : []));
    if (idx.length >= 2 && idx.length <= 8)
      for (let n = 1; n < idx.length; n++) {
        const a = idx[n - 1];
        const b = idx[n];
        if (b - a < 2 || b - a > 3) continue;
        const mid = all.slice(a + 1, b);
        if (mid.every((x) => x.role === all[a].role || x.role === all[b].role)) for (let k = a + 1; k < b; k++) hit[k] = true;
      }
    items = all.filter((_, k) => hit[k]);
    // 0.5.34: how many items the filter kept, out of how many on the page
    out.push(snap.en ? `[filter "${filter}": ${items.length} of ${all.length} items match]` : `[filtro "${filter}": ${items.length} di ${all.length} elementi corrispondono]`);
  }

  // menu, header, footer e aside compressi quando la pagina e' grande
  const hidden = new Map();
  if (!f && scope !== 'all' && items.length > 60) {
    items = items.filter((i) => {
      const r = snap.regions[i.reg];
      if (r && r.low) {
        hidden.set(r.kind, (hidden.get(r.kind) || 0) + 1);
        return false;
      }
      return true;
    });
  }

  // riquadro scorrevole che la pagina ha portato piu' in basso (catalogo ad albero aperto sul modello scelto):
  // quello che sta sopra, fuori vista, va dopo; si vede prima quello che vede una persona
  if (!f && scope !== 'all' && !offset && items.some((i) => i.up) && items.some((i) => !i.up)) {
    const n = items.filter((i) => i.up).length;
    items = items.filter((i) => !i.up);
    hidden.set(snap.en?'scroll pane above viewport':'riquadro scorrevole, sopra la parte in vista', n);
  }

  const cnt = new Map();
  for (const i of items) cnt.set(i.role + i.name, (cnt.get(i.role + i.name) || 0) + 1);

  let cur = -1;
  let shape = '';
  let same = 0;
  let skipped = 0;
  let omitted = 0;
  let shown = 0;
  let budget = maxChars;
  // ultima riga di gruppo emessa (righe senza id): le righe successive con gli stessi elementi mostrano solo i ref
  let prevRow = null;
  const flush = () => {
    if (skipped) out.push(snap.en ? `… ${skipped} more identical rows (filter:"row text" or browse_read table)` : `… altre ${skipped} righe uguali (filter:"testo della riga" o browse_read table)`);
    skipped = 0;
  };
  const noId = (x) => lineOf(x, false).slice(x.id.length);
  let k = offset;
  while (k < items.length) {
    const i = items[k];
    const rl = f ? 0 : runAt(items, k);
    if (rl) {
      flush();
      shape = '';
      prevRow = null;
      const line = runLine(items.slice(k, k + rl));
      if (shown >= max || budget - line.length < 0) {
        out.push(more(snap.en, items.length - k, k, f, items.length));
        return finish(out, hidden, snap.en);
      }
      if (i.reg !== cur) {
        const r = snap.regions[i.reg];
        if (r && !(snap.modal && r.kind === 'dlg')) out.push(`[${r.kind}${r.name ? ' ' + q(r.name) : ''}]`);
        else if (!r && cur >= 0) out.push(snap.en?'[page]':'[pagina]');
        cur = i.reg;
      }
      out.push(line);
      budget -= line.length + 1;
      shown += 1;
      k += rl;
      continue;
    }
    let j = k;
    if (i.grp >= 0) while (j + 1 < items.length && items[j + 1].grp === i.grp && items[j + 1].reg === i.reg) j++;
    const g = items.slice(k, j + 1);
    // righe di tabella/lista con la stessa struttura: dopo 10 si riassumono
    const sh = i.grp >= 0 && !f ? i.reg + '|' + g.map((x) => x.role + x.name).join(',') : '';
    if (sh && sh === shape) same++;
    else {
      flush();
      shape = sh;
      same = 1;
    }
    if (sh && same > 10) {
      skipped++;
      k = j + 1;
      continue;
    }
    const dup = g.some((x) => cnt.get(x.role + x.name) > 1);
    const lab = i.ctx || '';
    const show = (dup || i.tableRow) && lab && !g.some((x) => x.name && lab.toLowerCase().startsWith(x.name.toLowerCase()));
    const rowSig = g.map(noId);
    const compact = show && g.length > 1 && prevRow && prevRow.reg === i.reg && prevRow.sig.length === rowSig.length && rowSig.every((s, n) => s === prevRow.sig[n]);
    const line = (show ? `@${q(lab)}: ` : '') + (compact ? g.map((x) => x.id).join(' ') : g.map((x) => lineOf(x, false)).join(' · '));
    prevRow = show && g.length > 1 ? { reg: i.reg, sig: rowSig } : null;
    if (shown >= max || budget - line.length < 0) {
      out.push(more(snap.en, items.length - k, k, f, items.length));
      return finish(out, hidden, snap.en);
    }
    if (i.reg !== cur) {
      const r = snap.regions[i.reg];
      if (r && !(snap.modal && r.kind === 'dlg')) out.push(`[${r.kind}${r.name ? ' ' + q(r.name) : ''}]`);
      else if (!r && cur >= 0) out.push(snap.en?'[page]':'[pagina]');
      cur = i.reg;
    }
    out.push(line);
    budget -= line.length + 1;
    shown += g.length;
    k = j + 1;
  }
  flush();
  if (!items.length) out.push(snap.en ? (f ? `No elements matching "${filter}"` : '(No visible interactive elements. Use browse_read)') : f ? `nessun elemento con "${filter}"` : '(nessun elemento interattivo visibile: usa browse_read)');
  return finish(out, hidden, snap.en);
}

// 0.5.34: the cut is said in the reader's language, with the next offset and, under a filter, the number of matches
function more(en, rest, k, f, total) {
  if (en) return `… ${rest} more items (offset:${k}${f ? ' with the same filter; ' + total + ' match' : ' or filter'})`;
  return `… altri ${rest} elementi (offset:${k}${f ? ' con lo stesso filtro; ' + total + ' corrispondono' : ' o filter'})`;
}

function finish(out, hidden, en) {
  if (hidden.size) {
    const n = [...hidden.values()].reduce((a, b) => a + b, 0);
    out.push(en?`[${n} hidden in ${[...hidden.keys()].join(',')}: scope:"all" or filter]`:`[nascosti ${n} in ${[...hidden.keys()].join(',')}: scope:"all" o filter]`);
  }
  return out.join('\n');
}

export function snapKeys(snap) {
  const keys = new Map();
  const neut = new Map();
  const btns = new Set();
  let main = 0;
  for (const i of snap.items) {
    keys.set(i.id, lineOf(i, false));
    neut.set(i.id, lineOf(i, false, 'neutral'));
    if (i.role === 'btn') btns.add(i.name);
    const r = snap.regions[i.reg];
    if (!(r && r.low)) main++;
  }
  return { keys, neut, main, btns };
}

/** Testo gia' restituito da una lettura (read/find): i ref che contiene e un test "questo testo e' gia' stato mostrato". */
export function readCover(text, groups = []) {
  if (!text) return null;
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  const all = new Set(words(text.replace(/\[(?:f\d+)?e\d+ ?|→(?:f\d+)?e\d+/g, ' ')));
  const skip = new Set(text.match(/\b(?:f\d+)?e\d+\b/g) || []);
  const grouped = new Set();
  const labels = new Set();
  for (const g of groups) {
    for (const id of g.ids) if (!skip.has(id)) grouped.add(id);
    if (g.text) labels.add(g.text.length > 160 ? g.text.slice(0, 159) + '…' : g.text);
  }
  return {
    skip, grouped,
    has: (t) => {
      if (labels.has(t)) return true;
      const w = words(t);
      return w.length > 0 && w.every((x) => all.has(x));
    },
  };
}

/**
 * Diff rispetto all'ultima vista. Restituisce null se la pagina e' cambiata troppo
 * (in quel caso conviene la vista completa). touched: id -> azione dei passi appena eseguiti;
 * i valori impostati come richiesto non vengono ripetuti (sono gia' noti a chi li ha scritti).
 */
export function renderDiff(prev, snap, { url, tabs = 1, touched = new Map(), fresh = [], skip = null, grouped = null } = {}) {
  const cur = snapKeys(snap);
  const added = [];
  const changed = [];
  const removed = [];
  let expected = 0;
  let skipped = 0;
  let omitted = 0;
  const byId = new Map(snap.items.map((i) => [i.id, i]));
  // elementi cambiati solo perche' un banner/overlay li copre o li scopre: una riga riassuntiva invece di una per elemento
  const noCop = (l) => l.replace(/ cop(?= |$)/, '');
  const covered = [];
  const uncovered = [];
  const cnt = new Map();
  for (const i of snap.items) cnt.set(i.role + i.name, (cnt.get(i.role + i.name) || 0) + 1);
  const addedIt = [];
  for (const [id, l] of cur.keys) {
    const it = byId.get(id);
    if (!prev.keys.has(id)) {
      // elementi gia' mostrati con il loro ref dalla lettura (schede): non si ripetono
      if (skip && skip.has(id)) skipped++;
      else if (grouped?.has(id) && !it.s) omitted++;
      else addedIt.push(it);
    } else if (prev.keys.get(id) !== l) {
      const t = touched.get(id);
      const was = prev.keys.get(id);
      if (t && t !== 'select' && prev.neut.get(id) === cur.neut.get(id)) expected++;
      else if (!t && noCop(was) === noCop(l)) (/ cop(?= |$)/.test(l) ? covered : uncovered).push(id);
      else changed.push(lineOf(it, false, 'chg'));
    }
  }
  for (const id of prev.keys.keys()) if (!cur.keys.has(id)) removed.push(id);
  // giorni di un calendario, pagine, taglie: una riga per sequenza
  const nAdded = addedIt.length;
  for (let k = 0; k < addedIt.length; ) {
    const rl = runAt(addedIt, k);
    if (rl) {
      added.push(runLine(addedIt.slice(k, k + rl)));
      k += rl;
    } else {
      added.push(lineOf(addedIt[k], cnt.get(addedIt[k].role + addedIt[k].name) > 1));
      k++;
    }
  }
  const churn = nAdded + removed.length + skipped;
  if (churn > Math.max(10, 0.5 * Math.max(prev.main, cur.main))) return null;

  const out = [];
  const n = nAdded + changed.length + removed.length + skipped + covered.length + uncovered.length;
  // il diff si produce solo se la pagina non e' cambiata: l'URL e' gia' noto a chi legge e non si ripete
  const parts = [];
  if (expected) parts.push(snap.en?`${expected} fields updated`:`${expected} campi impostati come richiesto`);
  parts.push(snap.en?(n?`${n} other changes`:'No other visible changes'):n ? `${n} altre variazioni` : 'nessun altro effetto visibile');
  if (tabs > 1) parts.push((snap.en?'tabs ':'schede ') + tabs);
  out.push(parts.join(' · '));
  if (snap.captcha) out.push(captchaLine(snap));
  if (snap.modal) out.push(`[${snap.en?'MODAL':'MODALE'} ${q(snap.modal)}]`);
  for (const a of snap.alerts) out.push('! ' + a);
  for (const t of fresh) out.push('» ' + t);
  for (const l of changed) out.push('~ ' + l);
  const ids = (a) => a.slice(0, 6).join(' ') + (a.length > 6 ? ' …' : '');
  if (covered.length) out.push(`~ ${covered.length} ${snap.en?"elements now covered (cop)":"elementi ora coperti da un banner o overlay (cop)"}: ${ids(covered)}`);
  if (uncovered.length) out.push(`~ ${uncovered.length} ${snap.en?"elements now uncovered":"elementi non piu' coperti"}: ${ids(uncovered)}`);
  for (const l of added.slice(0, 60)) out.push('+ ' + l);
  if (added.length > 60) out.push(`+ … ${snap.en?"more":"altri"} ${added.length - 60} (browse_view)`);
  if (skipped) out.push(`+ ${skipped} ${snap.en?"already listed with refs":"nuovi gia' elencati con il ref nella lettura"}`);
  if (omitted) out.push(`+ ${omitted} ${snap.en?"controls in omitted cards":"controlli nelle schede omesse"}`);
  if (removed.length) out.push(`- ${removed.length} ${snap.en?"removed":"rimossi"}: ` + removed.slice(0, 12).join(' ') + (removed.length > 12 ? ' …' : ''));
  return out.join('\n');
}
