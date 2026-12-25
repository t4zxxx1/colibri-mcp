// Rendered windows only. In-flight requests belong to the session generation.
// Never store a live interaction as a reusable URL snapshot.
export class ReadCache extends Map {
  put(url, kind, v, stamp) {
    // Conserva anche il frammento: nelle SPA due viste possono differire solo per "#".
    const e = this.get(url) || new Map();
    e.delete(kind);
    const chars = (v.source?.length || 0) + (v.pairs || []).reduce((n,p)=>n+JSON.stringify(p).length,0) + (v.missing || []).reduce((n,k)=>n+k.length+1,0) + (v.text?.length || 0) + (v.tail?.length || 0) +
      (v.suggestions || []).reduce((n,l)=>n+l.length+1,0) + (v.outline || []).reduce((n,l)=>n+l.length+1,0) + (v.guide?.length || 0) + (v.hint?.length || 0) + (v.header?.length || 0) + (v.info?.length || 0) +
      (v.lines || v.rows || v.ends || []).reduce((n, s) => n + (typeof s === 'string' ? s.length :
        (s.line?.length || 0) + (s.header?.length || 0)) + 1, 0) +
      (v.items || []).reduce((n, it) => n + it.row.length, 0);
    e.set(kind, { at: Date.now(), v, chars, stamp });
    while (e.size > 12) e.delete(e.keys().next().value);
    this.delete(url);
    this.set(url, e);
    while (this.size > 30) this.delete(this.keys().next().value);
    // Oltre al limite per URL, limita il testo trattenuto da pagine e selettori diversi.
    let total = 0;
    for (const entries of this.values()) for (const x of entries.values()) total += x.chars;
    for (const [u, entries] of this) {
      if (total <= 8 * 1024 * 1024) break;
      for (const [k, x] of entries) {
        if (total <= 8 * 1024 * 1024) break;
        total -= x.chars;
        entries.delete(k);
      }
      if (!entries.size) this.delete(u);
    }
  }

  lookup(url, kind, ttl = 600000) {
    const x = this.entry(url, kind, ttl);
    return x ? x.v : null;
  }

  entry(url, kind, ttl = 600000) {
    const x = this.get(url)?.get(kind);
    return x && Date.now() - x.at < ttl ? x : null;
  }

}
