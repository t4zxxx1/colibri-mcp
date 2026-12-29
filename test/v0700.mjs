// 0.7.0: whole tables in one answer, and a filter that is only of words. Loopback only.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';
let n = 0; const ok = (c, m, x) => { n++; assert.ok(c, m + (x ? '\n' + String(x).slice(0, 700) : '')); };
const names = Array.from({ length: 106 }, (_, i) => String.fromCharCode(97 + Math.floor(i / 4.1)) + 'fun' + i);
const table = (rows, extra = '') => '<table><tr><th>Name</th><th>Price</th></tr>' + rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join('') + '</table>' + extra;
const prices = [['Coat', 'Rs. 1050'], ['Hat', 'Rs. 849'], ['Bag', 'Rs. 850'], ['Belt', 'Rs. 1100'], ['Shoe', 'Rs. 1101'], ['Sock', '900 - 950'], ['Élan', 'Rs. 1000'], ['zip', 'sold out']];
const P = {
  '/names': table(names.map((x, i) => [x, i])),
  '/prices': table(prices),
  '/wide': table(Array.from({ length: 300 }, (_, i) => ['r' + i, 'x'.repeat(200)])),
  '/shop': '<div>' + prices.map(([a, b]) => '<div class="item"><h2>' + b + '</h2><p>' + a + '</p></div>').join('') + '</div>',
  '/big': table(Array.from({ length: 1000 }, (_, i) => ['r' + i, i])),
  '/dots': table([['0..9', 'digits'], ['x', 'y']]),
};
const web = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>t</title><h1>T</h1>' + (P[q.url] || '')); });
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + web.address().port;
const c = await connect({ CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-700-')), CB_HEADLESS: 'true', CB_READ_LANG: 'en', CB_AUTO_CHROME: 'false', CB_CDP_URL: 'http://127.0.0.1:9' });
const read = async (a) => { const r = await c.call('browse_read', a); return typeof r === 'string' ? r : r.text ?? r.content?.map((x) => x.text).join('\n') ?? JSON.stringify(r); };
try {
  for (const live of [false, true]) {
    const at = async (p, a) => { if (live) await c.call('browse_open', { url: base + p }); return read({ mode: 'table', ...(live ? {} : { url: base + p }), ...a }); };
    const w = live ? 'tab: ' : 'url: ';
    let r = await at('/names'); ok(names.every((x) => r.includes(x + '\t')) && !/\noffset:/.test(r), w + '106 rows in one answer', r);
    r = await at('/names', { max: 40 }); ok(r.includes('offset:40') && !r.includes(names[40] + '\t'), w + 'max is respected', r);
    r = await at('/prices', { filter: '850..1100', column: 2 }); ok(/No matching/.test(r) && /read as text/.test(r) && r.includes('compare in js'), w + 'numbers: no range, said with the way to do it', r);
    r = await at('/names', { filter: 'm..p' }); ok(/No matching/.test(r) && r.includes('compare in js'), w + 'letters: no range either', r);
    r = await at('/dots', { filter: '0..9' }); ok(/Matches 1\/1/.test(r) && r.includes('digits'), w + 'dots are text', r);
    r = await at('/prices', { filter: 'coat|hat' }); ok(r.includes('Coat') && r.includes('Hat') && !r.includes('Bag'), w + 'word filter unchanged', r);
    let off = 0, seen = [], k = 0; do { r = await at('/wide', off ? { offset: off } : {}); seen.push(...[...r.matchAll(/^(r\d+)\t/gm)].map((m) => m[1])); off = Number(r.match(/\noffset:(\d+)/)?.[1] || 0); } while (off && ++k < 12);
    ok(seen.length === 300 && new Set(seen).size === 300 && k >= 1, w + 'a large table is paged with no row lost or repeated', seen.length + ' ' + k);
    if (live) {
      const script = async (code) => { const x = await c.call('browse_do', { steps: [], script: code }); return x.text ?? JSON.stringify(x); };
      const u = JSON.stringify(base);
      r = await script('return await colibri.tables({url:' + u + '+"/prices",filter:"850..1100"})'); ok(/read as text/.test(r), 'script: a range of numbers is refused aloud', r);
    }
    r = await at('/big', {}); ok(r.includes('Rows 1-40/1000') && r.includes('offset:40'), w + 'a table that does not fit: its first 40 rows', r);
  }
} finally { await c.close?.(); web.close(); }
console.log('v0700: ' + n + '/' + n);
process.exit(0);
