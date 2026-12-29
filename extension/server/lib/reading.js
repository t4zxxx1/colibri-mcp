// La cache conserva una finestra di righe o caratteri, non un'anteprima gia' impaginata.
// L'offset del testo filtrato conta le righe corrispondenti, quello del testo libero i caratteri.
import { filterAlts, matchesFilter } from './render.js';

// 0.7.0: a table without max arrives whole when it is not large: small models lose rows when they join pages by hand
const TABLE_ROWS = 400, TABLE_CHARS = 16000, TABLE_MIN = 40;

// a range is not a filter: said, instead of an unexplained "no rows"
const looksRange = (f) => /\.\.|…/.test(f || '') || /^\s*\d[\d.,]*\s*[-–]\s*\d[\d.,]*\s*$/.test(f || '');

export function windowFor({ mode = 'text', en=false, summary=false, selector, ref, section, query, column, offset = 0, filter, max }, background = false) {
  const table = mode === 'table';
  const alts = filterAlts(filter);
  const limit = max || (table ? TABLE_ROWS : 3000);
  const size = Math.max(limit, background ? (table ? 400 : 80000) : (!table && !alts.length && !max ? 4500 : 0));
  // A text query is only a hint for an exact, unique heading. Give explicit
  // scopes precedence and isolate hinted reads from unscoped cache entries.
  const title = !table && !section && !selector && !ref && !alts.length &&
    typeof query === 'string' && query.length <= 200 ? query.trim() : '';
  const args = { summary, selector, ref, section, title, column, en, offset, alts, full: !!max || !!alts.length, cache: background };
  if (table) args.maxRows = size;
  else args.maxChars = size;
  const baseKey = JSON.stringify([mode, selector || '', section || '', !!selector && !table && args.full, title]);
  const key = JSON.stringify([baseKey, alts, column || 0, summary]);
  function covers(r) {
    if (!r || offset < r.start) return false;
    if (summary) return !!(r.complete || r.ends);
    const pos = offset - r.start;
    if (r.rows) return r.start + r.rows.length >= r.total || pos + limit <= r.rows.length;
    if (r.lines) return limit <= r.capacity && (r.start + r.lines.length >= r.total || pos === 0);
    return r.start + r.text.length >= r.total || pos + (max || 4500) <= r.text.length;
  }
  // without max: the whole table when it fits in TABLE_CHARS, otherwise its first TABLE_MIN rows; pages after the first are full
  const fit = (rows, whole) => {
    if (max || !table) return rows;
    if (!offset && (!whole || rows.reduce((n, l) => n + l.length + 1, 0) > TABLE_CHARS)) return rows.slice(0, TABLE_MIN);
    return rows.slice(0, fitNext(rows));
  };
  // how many rows a page after the first returns
  const fitNext = (rows) => {
    let used = 0, n = 0;
    while (n < rows.length && n < limit && (n < TABLE_MIN || used + rows[n].length <= TABLE_CHARS)) used += rows[n++].length + 1;
    return n;
  };
  function format(r) {
    const asText = table && looksRange(filter) ? (en ? '\n[read as text: filter has no ranges; compare in js]' : '\n[letto come testo: il filtro non ha intervalli; confronta in js]') : '';
    // 0.7.0: the rows are the ones the page shows now. When it says that there are others, the total alone would look complete
    const p = r.partial, quote = (l) => l.map((x) => JSON.stringify(x.replace(/[\[\]\p{C}]/gu, '').slice(0, 60))).join(', ');
    const partial = !p ? '' : '\n[' + (en ? 'only the rows shown now; the page also has: ' : 'solo le righe mostrate ora; la pagina ha anche: ') + [p.counts.length && (en ? 'text ' : 'testo ') + quote(p.counts), p.names.length && (en ? 'control ' : 'comando ') + quote(p.names) + (en ? ' (not pressed)' : ' (non premuto)')].filter(Boolean).join(' · ') + ']';
    if (summary) {
      const rows = r.ends || r.rows;
      const tableLabel = ref || (selector && !/^@\d+$/.test(selector)) ? 'Table' : '@'+r.selected;
      const out = [((r.note || '')+tableLabel+' data rows='+r.total).trim()];
      if (r.header) out.push('Header\t'+r.header);
      if (r.total) out.push('First\t'+rows[0], 'Last\t'+rows.at(-1));
      return out.join('\n') + partial;
    }
    if (r.across) {
      const out = ['Exact matches: '+r.total+' (column '+(column || 1)+')'];
      if (r.missing.length) out.push('Missing: '+r.missing.join(' | '));
      const rows = fit(r.rows.slice(offset-r.start,offset-r.start+limit), offset-r.start+limit>=r.total);
      let last;
      for (const hit of rows) {
        if (last!==hit.index) out.push('@'+hit.index+(hit.header?' '+hit.header:''));
        last=hit.index;
        out.push(hit.line);
      }
      return out.join('\n')+more(offset+rows.length,r.total);
    }
    // Solo una rappresentazione completa puo' essere riutilizzata per filtri diversi.
    if (r.complete && alts.length) {
      const match = (line) => matchesFilter(line, alts);
      if (table) {
        const rows = r.rows.filter(line => match(column ? line.split('\t')[column - 1] || '' : line));
        r = { ...r, rows, start: 0, original: r.total, total: rows.length };
      } else {
        const lines = r.text.split(/\n+/).map((l) => l.trim()).filter(match);
        const h = r.outline?.find(l=>alts.some(q=>q.length>=4 && l.toLowerCase().includes(q)));
        const hint = h && 'section:"'+h.split(' ')[0]+'" '+h.slice(h.indexOf(' ')+1);
        r = { lines, start: 0, total: lines.length, hint };
      }
    }
    const pos = offset - r.start;
    if (r.rows) {
      const info = (r.note || '') + (r.info ? r.info + '\n' : '');
      if (alts.length && !r.total) return (en ? info+'No matching rows out of '+r.original : info + `nessuna riga della tabella (${r.original}) contiene "${filter}"`) + asText + partial;
      const rows = fit(r.rows.slice(pos, pos + limit), pos + limit >= r.rows.length && r.start + r.rows.length >= r.total);
      const n = rows.length;
      const title = en ? (alts.length ? 'Matches '+n+'/'+r.total+' (rows: '+r.original+')' :
        'Rows '+(n ? (offset+1)+'-'+(offset+n) : 0)+'/'+r.total) : alts.length
        ? `righe con "${filter}": ${n} di ${r.total} (tabella: ${r.original})`
        : n ? `righe ${offset + 1}-${offset + n} di ${r.total}` : `righe 0 di ${r.total}`;
      if (r.indexOnly && en) return 'Tables: '+r.total+' · selector:"@N"\n'+rows.join('\n')+more(offset+n,r.total);
      if (r.indexOnly) return `tabelle: ${r.total} · scegli con selector:"@N"\n` + rows.join('\n') + more(offset + n, r.total);
      if (r.header) rows.unshift(r.header);
      // 0.7.0: what the next call returns: pages asked together by steps of 40 brought the same rows more than once
      const next = more(offset + n, r.total);
      let said = '';
      if (next && en && !max) {
        const rest = r.rows.slice(pos + n), k = fitNext(rest);
        // known only when the rows at hand reach the end of that page
        said = k < rest.length || k === limit || r.start + r.rows.length >= r.total ? ' (one call returns rows ' + (offset + n + 1) + '-' + (offset + n + k) + ')' : ' (one call returns up to ' + limit + ' rows)';
      }
      const pick = en && !max && !alts.length && r.total >= 40 && !offset ? '\n[if the request wants only some rows, select them with filter:"a|b" or in js: table("table").filter(...), not by eye]' : '';
      return info + title + '\n' + rows.join('\n') + partial + pick + next + said;
    }
    if (r.lines) {
      if (!r.total && en) return (r.hint || '')+' No matching lines';
      if (!r.total) return (r.hint ? r.hint + '\n' : '') + `nessuna riga del testo contiene "${filter}"`;
      let used = 0;
      const out = [];
      for (let k = pos; k < r.lines.length; k++) {
        const l = r.lines[k];
        if (out.length && used + l.length > limit) break;
        out.push(excerpt(l, limit, alts));
        used += l.length + 1;
      }
      if (en) return (r.hint?r.hint+'\n':'')+'Matches '+out.length+'/'+r.total+'\n'+out.join('\n')+more(offset+out.length,r.total);
      const title = filter.length > 16 ? 'righe filtrate' : `righe con "${filter}"`;
      return (r.hint ? r.hint + "\n" : "") + `${title}: ${out.length} di ${r.total}\n` + out.join('\n') + more(offset + out.length, r.total);
    }
    if (!r.total) return en ? 'No readable text' : 'nessun testo leggibile';
    if (offset >= r.total) return en ? 'End of text ('+r.total+' chars)' : `fine testo (${r.total} caratteri)`;
    const cap = !max && r.total - offset <= 4500 ? 4500 : limit;
    const hint = !offset && (!max || max>=500) && r.recordHint ? r.recordHint+'\n' : '';
    const text = r.text.slice(pos, pos + cap);
    if (!offset && r.total > cap && r.tail && r.tail.length < cap / 2) {
      const prefix = text.slice(0, cap - r.tail.length - 80);
      const end = prefix.lastIndexOf('\n');
      if (end > prefix.indexOf('\n')) {
        const head = prefix.slice(0, end);
        return hint + head + (en ? `\n… lines ${head.split('\n').length}-${r.count - 3} omitted (offset:${end + 1})\n` : `\n… righe ${head.split('\n').length}-${r.count - 3} omesse (offset:${end + 1})\n`) + r.tail;
      }
    }
    let guide = !offset && r.total > cap && r.guide ? '\n' + r.guide : '';
    if (guide && r.suggestions) {
      const shown = new Set(text.split('\n').map(l=>l.trim().replace(/\s*[¶#]$/,'')));
      const suggestions = r.suggestions.filter(l=>!shown.has(l.slice(l.indexOf(' ')+1)));
      for (const l of suggestions.slice(0,2)) {
        if (guide.length+l.length>95) break;
        guide+=' · '+l;
      }
    }
    // Preserve the literal source and offsets. Mark ambiguous values outside it.
    const literals = [...new Set(Array.from(text.matchAll(/(?:^| · )[^:\n·]{1,60}:[ \t]*(None|null|true|false)[ \t]*(?=$| · )/gim),m=>m[1]))];
    const types = literals.length ? '[literal text: '+literals.map(v=>JSON.stringify(v)).join(', ')+']\n' : '';
    return types + hint + text + guide + more(offset + text.length, r.total, true);
  }
  return { key, baseKey, args, covers, format };
}

function more(next, total, chars = false) {
  if (next >= total) return '';
  // Le righe totali sono già nell'intestazione. Il testo libero indica anche la lunghezza.
  return `\noffset:${next}${chars ? '/' + total : ''}`;
}

// Se la riga supera il budget mostra il termine cercato con il suo contesto.
export function excerpt(line, limit, terms, normalize = s => s.toLowerCase()) {
  if (line.length <= limit) return line;
  const text = normalize(line);
  let at = Infinity, size = 0;
  for (const term of terms) {
    const pos = text.indexOf(term);
    if (pos >= 0 && pos < at) { at = pos; size = term.length; }
  }
  if (!Number.isFinite(at)) return line.slice(0, limit);
  // fold unifica punteggiatura e spazi. Se gli indici sono cambiati, cerca
  // il primo prefisso contenente il termine prima di tagliare il testo originale.
  const term = text.slice(at, at + size);
  if (text.length !== line.length && normalize(line.slice(at, at + size)) !== term) {
    let lo = 0, hi = line.length;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (normalize(line.slice(0, mid)).includes(term)) hi = mid;
      else lo = mid + 1;
    }
    at = Math.max(0, hi - size);
  }
  const start = Math.max(0, Math.min(line.length - limit, at - Math.floor(Math.max(0, limit - size) / 3)));
  return line.slice(start, start + limit);
}

// Comprimi solo se la sequenza di etichette è ricostruibile esattamente.
export function optionList(options) {
  const full = () => options.join(' | ');
  if (options.length < 8) return full();
  const first = options[0];
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/;
  const time = clock.test(first);
  if (!time && !/^\d{1,6}$/.test(first)) return full();
  const value = s => time ? Number(s.slice(0,2))*60 + Number(s.slice(3)) : Number(s);
  const step = value(options[1]) - value(first);
  if (time ? ![1,5,10,15,20,30,60].includes(step) : Math.abs(step) !== 1) return full();
  for (let i=0; i<options.length; i++) {
    const n = value(first) + step*i;
    if (time ? !clock.test(options[i]) || value(options[i]) !== n :
        n < 0 || options[i] !== String(n).padStart(first.startsWith('0') ? first.length : 1, '0')) return full();
  }
  return first + '…' + options.at(-1) + (time ? ' ogni ' + step + ' min' : ' passo ' + step);
}
