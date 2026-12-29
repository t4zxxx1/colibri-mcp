// 0.7.0: opening a very large page. Many links with no name of their own under one big container must not recount the page for each. Loopback only.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';
let n = 0; const ok = (c, m, x) => { n++; assert.ok(c, m + (x !== undefined ? '\n' + String(x).slice(0, 900) : '')); };
const N = 6000;
const manual = '<!doctype html><meta charset="utf-8"><title>Manual</title><div class="doc"><h1>Manual</h1>' +
  Array.from({ length: N }, (_, i) => `<a class="anchor" name="k${i}" href="#k${i}"></a><div class="keyword"><b><a href="#k${i}">details</a></b> word ${i}</div>`).join('') + '</div>';
// the count decides which links are told apart by their card: the names must stay the same
const cards = '<!doctype html><title>Cards</title><main><h1>Shop</h1><div class="grid">' + ['Pine', 'Oak', 'Elm'].map((x) => `<div class="card"><h3>${x}</h3><a href="/${x}">Details</a></div>`).join('') + '</div></main>';
const web = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/cards' ? cards : manual); });
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + web.address().port;
const c = await connect({ CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-703-')), CB_READ_LANG: 'en', CB_AUTO_CHROME: 'false', CB_CDP_URL: 'http://127.0.0.1:9' });
try {
  let r = await c.call('browse_open', { url: base + '/cards' });
  for (const x of ['Pine', 'Oak', 'Elm']) ok(r.text.includes(x), 'the card of each generic link is still named', r.text);
  const t = Date.now(); r = await c.call('browse_open', { url: base + '/manual' }); const s = (Date.now() - t) / 1000;
  ok(/Manual/.test(r.text) && !/Error/.test(r.text), 'a page with 12,000 links opens', r.text);
  ok(s < 12, 'in a few seconds, not in a time that grows with the square of the links: ' + s.toFixed(1) + ' s');
  console.log('open of the large page: ' + s.toFixed(1) + ' s');
} finally { await c.close(); web.close(); }
console.log('v0703: ' + n + '/' + n);
process.exit(0);
