// 0.7.0: cells of a table read as text, a documentation word "loading", pages of a long table, choosing rows in the code. Loopback only.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';
let n = 0; const ok = (c, m, x) => { n++; assert.ok(c, m + (x ? '\n' + String(x).slice(0, 900) : '')); };
const row = (a, t = 'td') => '<tr>' + a.map((x) => `<${t}>${x}</${t}>`).join('') + '</tr>';
const items = (k) => '<ul>' + Array.from({ length: k }, (_, i) => `<li class=it>Item ${i}</li>`).join('') + '</ul>';
const script = '<script>void 0</script>';
const P = {
  '/opts': '<h1>Doc</h1><h2 id=o>Options</h2><table>' + row(['Option', 'Type', 'Default', 'Description'], 'th') + row(['layers', 'String', "''", '(required) Comma list']) + row(['styles', 'String', '', 'Styles $& list']) +
    row(['', 'Number', '<p>1</p>', '<p>one</p><p>two</p>']) + row(['cb', 'Function', '', 'function(a){ return {b:1}; } var x = 2; y = {};']) + '</table><p>After</p><h2>Code</h2><pre>if x:\n\tgo\tnow</pre>',
  '/two': '<h1>Two</h1><table>' + row(['Key', 'Value'], 'th') + row(['a', '1']) + row(['b', '']) + '</table>',
  '/layout': '<table><tr><td><h2>Left</h2><p>One</p><p>Two</p></td><td>Right</td></tr><tr><td>x</td><td>y</td></tr></table>',
  '/event': '<h1>Events</h1><table>' + row(['Event', 'Text'], 'th') + row(['<code>loading</code>', 'Fired when loading starts']) + '</table><dl><dt>loading</dt><dd>x</dd></dl><a href="/x">Loading images</a>' + items(12) + script,
  // found by the review: a status in a cell beside other cells, in a heading with its text, and one that stays still for 7 s
  '/cellfetch': '<table>' + row(['Name', 'State'], 'th') + '<tr><td class=n>alpha</td><td class=q>Loading</td></tr></table><script>setTimeout(()=>{document.querySelector(".q").textContent="Online 11"},3000)</script>',
  '/heading': '<h2>Loading your data</h2><p>The list of your orders is on its way, it takes a moment to arrive.</p><div id=d></div><script>setTimeout(()=>{document.body.innerHTML="<h2>Orders</h2><p class=q>Lamp 45</p>"},4000)</script>',
  '/still': '<p>Loading…</p><script>setTimeout(()=>{document.body.innerHTML="<p class=q>Lamp 7</p>"},7500)</script>',
  '/busy': '<div aria-busy=true id=b>wait</div><script>setTimeout(()=>{document.body.innerHTML="<p class=q>Lamp 8</p>"},7500)</script>',
  '/cell': '<table id=t>' + row(['Name', 'Qty'], 'th') + '<tr><td colspan=2>Loading</td></tr></table><script>setTimeout(()=>{document.querySelector("#t").innerHTML="<tr><th>Name</th><th>Qty</th></tr><tr><td class=q>Lamp</td><td>4</td></tr>"},2500)</script>',
  '/head': '<h1>Loading</h1><div id=a></div><script>setTimeout(()=>{document.body.innerHTML="<h1>Ready</h1><p class=q>Lamp</p>"},2500)</script>',
  '/slow': '<h1>S</h1><p id=s>Loading</p><script>fetch("/wait").then(r=>r.text()).then(t=>{document.body.innerHTML="<p class=q>"+t+"</p>"})</script>',
  '/fns': table(144, 120), '/nine': table(900, 30), '/names': table(50, 5), '/few': table(12, 5),
  '/list': items(60), '/short': items(10),
};
function table(k, w) { return '<h1>F</h1><table>' + row(['Name', 'Text'], 'th') + Array.from({ length: k }, (_, i) => row(['r' + i, 'x'.repeat(w)])).join('') + '</table>'; }
const web = createServer((q, r) => {
  if (q.url === '/wait') return void setTimeout(() => r.end('Late lamp'), 8500);
  r.setHeader('content-type', 'text/html; charset=utf-8'); r.end('<!doctype html><title>t</title>' + (P[q.url] || ''));
});
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + web.address().port;
const c = await connect({ CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-705-')), CB_HEADLESS: 'true', CB_READ_LANG: 'en', CB_AUTO_CHROME: 'false', CB_CDP_URL: 'http://127.0.0.1:9' });
const read = async (p, a) => { const t = Date.now(), r = await c.call('browse_read', { ...(p ? { url: base + p } : {}), ...a }); return { t: r.text, ms: Date.now() - t }; };
try {
  let r;
  for (const a of [{}, { section: 'Options' }, { section: '#o' }]) {
    r = (await read('/opts', { mode: 'text', ...a })).t; const w = JSON.stringify(a) + ' ';
    ok(r.includes("\nlayers|String|''|(required) Comma list"), w + 'cells are kept apart', r);
    ok(r.includes('\nstyles|String||Styles $& list'), w + 'an empty cell keeps its place', r);
    ok(r.includes('\n|Number|1|one · two'), w + 'first cell empty, paragraphs in a cell: one line', r);
    ok(r.includes('\ncb|Function||function(a)'), w + 'a row with code is not dropped', r);
  }
  r = (await read('/opts', { mode: 'text', section: 'Code' })).t; ok(/go now/.test(r) && !/go ?\| ?now/.test(r), 'tabs of preformatted text are not cells', r);
  r = (await read('/two', { mode: 'text' })).t; ok(r.includes('\na | 1') && /\nb \|/.test(r), 'two columns', r);
  r = (await read('/layout', { mode: 'text' })).t; ok(/One\n+Two/.test(r), 'a layout table keeps its paragraphs', r);
  r = await read('/event', { js: 'return $$("li.it").length' }); ok(/\n12/.test(r.t) && !/page shows/.test(r.t) && r.ms < 6000, 'loading as a documented name is no status', r.t + r.ms);
  r = await read('/event', { mode: 'text' }); ok(/Item 11/.test(r.t) && r.ms < 6000, 'the same in a plain read', r.t + r.ms);
  for (const [p, v] of [['/cellfetch', 'Online 11'], ['/heading', 'Lamp 45'], ['/still', 'Lamp 7'], ['/busy', 'Lamp 8']]) {
    r = await read(p, { js: 'return text(".q")' }); ok(r.t.includes(v), p + ' js: the data, not the status', r.t);
    r = await read(p, { mode: 'text', fresh: true }); ok(r.t.includes(v), p + ' text: the data, not the status', r.t);
  }
  for (const p of ['/cell', '/head']) { r = await read(p, { js: 'return text(".q")' }); ok(/"Lamp"/.test(r.t), p + ' a real loading status is waited for', r.t); }
  r = await read('/slow', { js: 'return text(".q")' }); ok(/"Late lamp"/.test(r.t), 'a request still open is waited for beyond 6 s', r.t + r.ms);
  r = (await read('/fns', { mode: 'table' })).t; ok(/Rows 1-40\/144/.test(r) && /\noffset:40 \(one call returns rows 41-144\)/.test(r) && /filter:"a\|b"/.test(r), 'a long table says what the next call returns', r.slice(-300));
  r = (await read('/fns', { mode: 'table', offset: 40 })).t; ok(/Rows 41-144\/144/.test(r) && !/\noffset/.test(r) && !/by eye/.test(r), 'and that is what it returns', r);
  r = (await read('/nine', { mode: 'table' })).t; ok(/\noffset:40 \(one call returns up to 400 rows\)/.test(r), 'the size of the next page when its end is not known yet', r.slice(-200));
  r = (await read('/nine', { mode: 'table', offset: 40 })).t; ok(r.includes('Rows 41-440/900'), 'and it is that size', r.slice(0, 80));
  r = (await read('/names', { mode: 'table' })).t; ok(/Rows 1-50\/50/.test(r) && /by eye/.test(r), 'a whole table of 50 rows says how to choose', r.slice(-300));
  r = (await read('/names', { mode: 'table', filter: 'r1' })).t; ok(!/by eye/.test(r), 'not with a filter', r);
  r = (await read('/few', { mode: 'table' })).t; ok(!/by eye/.test(r), 'not for a short table', r);
  r = (await read('/list', { js: 'return $$("li").map(e=>text(e))' })).t; ok(/60 items: if the request/.test(r), 'a long list not narrowed says so', r.slice(-200));
  r = (await read('/list', { js: 'return $$("li").filter(e=>/Item/.test(text(e))).map(e=>text(e))' })).t; ok(!/not by eye/.test(r), 'not when the code filters', r.slice(-200));
  r = (await read('/short', { js: 'return $$("li").map(e=>text(e))' })).t; ok(!/not by eye/.test(r), 'not for a short list', r);
  await c.call('browse_open', { url: base + '/names' });
  const x = await c.call('browse_do', { steps: [], script: 'const t=await colibri.tables({}); return {n:t.length,last:t.at(-1)}' }); ok(!/by eye/.test(x.text) && /r49/.test(x.text), 'script tables: only rows', x.text);
} finally { await c.close?.(); web.close(); }
console.log('v0705: ' + n + '/' + n);
