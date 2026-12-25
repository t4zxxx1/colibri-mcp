// 0.5.33: shadow DOM in the default read, find and text; browse_do on a tab with no page; no reload of a page already loaded
// for code reads; the real HTTP status of a failed navigation; click of browse_read limited to paging and tabs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'colibri-533-'));
const hits = [];
const posts = [];
const count = (p) => hits.filter((x) => x === p).length;
const page = (body, title = 'Lab') => `<!doctype html><title>${title}</title><body>${body}</body>`;
const ledger = 'class R extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:"open"});s.innerHTML="<style>b{color:red}</style><span class=k>"+this.dataset.k+"</span> <b>"+this.dataset.v+"</b>"}};customElements.define("ledger-row",R);' +
  'class L extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:"open"});s.innerHTML="<h2>Ledger</h2>"+[1,2,3,4,5,6].map(i=>"<ledger-row data-k=Entry"+i+" data-v=Amount"+i+"></ledger-row>").join("")+"<slot></slot>"}};customElements.define("ledger-list",L);';
const bodies = {
  // a page whose data is only inside open shadow roots (one nested), with a slotted light-DOM note
  '/shadow': '<header><nav><a href="/a">Home</a> <a href="/b">Ledger</a></nav></header><main><h1>Ledger portal</h1><ledger-list><p>Slotted note</p></ledger-list></main><footer>© Ledger Portal</footer><script>' + ledger + '</script>',
  // a documentation page: 40 documented functions (dl.api.fn), much more inline code and highlighted code around them
  '/docs': '<main><h1>API</h1>' + Array.from({ length: 30 }, (_, i) => '<p>Use <code>a' + i + '</code>, <code>b' + i + '</code>, <code>c' + i + '</code> and <a href="#x' + i + '">x' + i + '</a>, <a href="#y' + i + '">y' + i + '</a>, <a href="#z' + i + '">z' + i + '</a>.</p><pre><span class="k">def</span> <span class="n">f' + i + '</span><span class="p">(</span><span class="n">x</span><span class="p">)</span></pre>').join('') +
    '<section id="functions"><h2>Functions</h2>' + Array.from({ length: 40 }, (_, i) => '<dl class="api fn"><dt id="lib.fn' + i + '"><code>lib.fn' + i + '(x)</code></dt><dd><p>Does thing ' + i + '.</p></dd></dl>').join('') + '</section></main>',
  // a page with a closed shadow root
  '/closed': '<main><h1>Closed</h1><x-box></x-box></main><script>customElements.define("x-box",class extends HTMLElement{connectedCallback(){this.attachShadow({mode:"closed"}).innerHTML="<p>Secret 42</p>"}})</script>',
  // content drawn 2.5 s after load behind a loading notice
  '/slow': '<main><div id="a"><p>Loading…</p></div></main><script>setTimeout(()=>{document.getElementById("a").innerHTML="<ul>"+[1,2,3,4,5,6,7,8].map(i=>"<li class=it>Slow "+i+"</li>").join("")+"</ul>"},2500)</script>',
  // a pager, a tab, a Like button with a POST handler, Italian action buttons, a logout link
  '/actions': '<main><ul id="l"><li class=it>P1</li></ul><button id="next">Next</button> <div role="tablist"><button role="tab" id="t2">Specs</button></div>' +
    '<section id="panel"></section><button id="like" onclick="fetch(\'/like\',{method:\'POST\'})">Like</button> <button id="del" onclick="fetch(\'/like\',{method:\'POST\'})">Elimina</button> ' +
    '<button id="buy" onclick="fetch(\'/like\',{method:\'POST\'})">Acquista ora</button> <a href="/logout">Esci</a></main><script>let p=1;document.getElementById("next").onclick=()=>{if(p<3){p++;document.getElementById("l").innerHTML="<li class=it>P"+p+"</li>"}};' +
    'document.getElementById("t2").onclick=()=>{document.getElementById("panel").textContent="Weight 4 kg"}</script>',
};
// 0.5.33 (e2): Cache-Control private sent to an anonymous reader (Wikipedia, ASP.NET) and the strict variants
for (const k of ['/anon', '/nostore', '/mine']) bodies[k] = '<main><h1>' + k.slice(1) + '</h1><p>Body of ' + k.slice(1) + '</p></main>';
bodies['/login'] = '<main><p>Signed in</p></main>';
// pages drawn by scripts behind a loading text, read together with urls
for (let i = 1; i <= 6; i++) bodies['/p' + i] = '<main><div id="a"><p>Loading…</p></div></main><script>setTimeout(()=>{document.getElementById("a").innerHTML="<span class=v>V' + i + '</span>"},300)</script>';
// 0.5.34: /slow is public (its rendered copy may be reused); every other page keeps no-store
const cacheControl = { '/anon': 'private, s-maxage=0, max-age=0, must-revalidate', '/nostore': 'private, no-store', '/mine': 'private, max-age=0', '/slow': 'max-age=600' };
const server = createServer((req, res) => {
  req.resume();
  const path = req.url.split('?')[0];
  hits.push(path);
  if (req.method !== 'GET') posts.push(req.method + ' ' + path);
  if (path === '/gone') { res.writeHead(404, { 'Content-Type': 'text/html' }); res.end(); return; }
  if (path === '/forbidden') { res.writeHead(403, { 'Content-Type': 'text/html' }); res.end(); return; }
  const body = bodies[path];
  const head = { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': cacheControl[path] || 'no-store' };
  if (path === '/login') head['Set-Cookie'] = 'sid=1; Path=/';
  res.writeHead(body ? 200 : 404, head);
  res.end(page(body || 'missing'));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const u = (p) => 'http://127.0.0.1:' + server.address().port + p;
const start = (env = {}) => connect({ CB_PROFILE_DIR: join(tmp, 'p' + Math.random().toString(36).slice(2)), CB_ALLOWED_DOMAINS: '127.0.0.1', CB_HUMAN_WAIT: '0', CB_MODE: 'launch', CB_READ_LANG: 'en', ...env });
let checks = 0, fails = 0, c;
const ok = (v, m, s = '') => {
  if (v) { console.log('OK  ', m); checks++; return; }
  fails++;
  console.log('FAIL', m, JSON.stringify(s).slice(0, 700));
};
const read = (a) => c.call('browse_read', a);
const body = (t) => JSON.parse(t.text.slice(t.text.indexOf('\n') + 1).split('\n[')[0].split('\n')[0]);
try {
  c = await start();
  // 1. shadow DOM in the default read, text and find
  let r = await read({ url: u('/shadow') });
  ok(!r.isError && /Entry1\s+Amount1/.test(r.text) && /Entry6\s+Amount6/.test(r.text), 'Default read includes open shadow DOM content', r.text);
  ok(/Slotted note/.test(r.text) && (r.text.match(/Entry3/g) || []).length === 1, 'Slotted light DOM appears once, shadow rows once', r.text);
  r = await read({ url: u('/shadow'), mode: 'text' });
  ok(!r.isError && /Entry4\s+Amount4/.test(r.text), 'Text mode includes open shadow DOM content', r.text);
  r = await read({ url: u('/shadow'), mode: 'find', query: 'Entry5' });
  ok(!r.isError && /Amount5/.test(r.text), 'find searches open shadow DOM content', r.text);
  r = await read({ url: u('/closed') });
  ok(!r.isError && /closed shadow/i.test(r.text), 'A closed shadow root is reported, not silently missing', r.text);

  r = await read({ url: u('/docs'), mode: 'outline' });
  const lines = r.text.split('\n');
  const fn = lines.findIndex((l) => /dl\.api\.fn ×40/.test(l));
  const tok = lines.findIndex((l) => /pre > span|p > code|p > a/.test(l));
  ok(!r.isError && fn > 0 && (tok < 0 || tok > fn), 'Outline of a documentation page shows the documented items before inline code and highlighted code', r.text);

  // 2. browse_do on a tab with no page
  r = await c.call('browse_do', { steps: [{ scroll: 'all' }] });
  ok(r.isError && /No page open/i.test(r.text) && /browse_open/.test(r.text), 'browse_do with no page open says so instead of ok', r.text);
  r = await c.call('browse_do', { steps: [{ goto: u('/actions') }] });
  ok(!r.isError, 'browse_do starting with goto still works on an empty tab', r.text);

  // 3. code reads of a page already loaded: one load, the wait paid once
  const before = count('/slow');
  let t0 = Date.now();
  r = await read({ url: u('/slow'), mode: 'outline' });
  const first = Date.now() - t0;
  t0 = Date.now();
  r = await read({ url: u('/slow'), js: "return $$('li.it').map(e=>text(e))" });
  const second = Date.now() - t0;
  ok(!r.isError && body(r).length === 8, 'Code read after outline returns the delayed content', r.text);
  ok(count('/slow') - before <= 2 && second < first / 2 && /reused/i.test(r.text), 'The rendered copy is reused (no second load and wait)', { first, second, loads: count('/slow') - before, head: r.text.slice(0, 200) });
  r = await read({ url: u('/slow'), js: "return $$('li.it').length", fresh: true });
  ok(!r.isError && body(r) === 8 && !/reused/i.test(r.text.split('\n')[0]), 'fresh:true loads the page again', r.text);

  // 4. the real HTTP status of a failed navigation
  r = await read({ url: u('/gone'), js: 'return 1' });
  ok(r.isError && /404/.test(r.text) && !/status unavailable/.test(r.text), 'A 404 with an empty body is reported as HTTP 404', r.text);
  r = await read({ url: u('/forbidden') });
  ok(r.isError && /403/.test(r.text), 'A 403 with an empty body is reported as HTTP 403', r.text);

  // 5. click in browse_read: paging and tabs yes, actions no (any language, by the element's own name), no request sent
  await c.call('browse_open', { url: u('/actions') });
  r = await read({ js: "return $$('li.it').map(e=>text(e))", click: 'Next' });
  ok(!r.isError && JSON.stringify(body(r)) === '["P1","P2","P3"]', 'click:"Next" still pages', r.text);
  r = await read({ js: "return text('#panel')", click: 'Specs' });
  ok(!r.isError && /Weight 4 kg/.test(r.text), 'click on an ARIA tab still works', r.text);
  for (const [label, why] of [['Like', 'Like'], ['Elimina', 'Italian delete'], ['Acquista ora', 'Italian buy'], ['Esci', 'Italian logout'], ['#like', 'CSS selector of Like'], ['#buy', 'CSS selector of buy']]) {
    r = await read({ js: 'return 1', click: label });
    ok(r.isError && /refused/i.test(r.text), `click on ${why} is refused`, r.text);
  }
  ok(posts.length === 0, 'No request other than GET reached the server', posts);
  const tools = (await c.client.listTools()).tools;
  const br = tools.find((t) => t.name === 'browse_read');
  ok(/click and scroll act on the open tab/i.test(br.description), 'browse_read says click and scroll act on the open tab', br.description.slice(0, 600));
  // 0.5.34: a click runs the site's own handlers: no promise of read-only or of no destructive effect
  ok(br.annotations?.readOnlyHint === false && br.annotations?.destructiveHint === true, 'With click on, browse_read is declared neither read-only nor free of destructive effects', br.annotations);
  // 0.5.34: private (even for an anonymous reader), no-store, or a request with a cookie: read again every time
  for (let i = 0; i < 2; i++) r = await read({ url: u('/anon') });
  ok(!r.isError && /Body of anon/.test(r.text) && count('/anon') === 2, 'Cache-Control private is never reused, even without cookie or authorization', { n: count('/anon'), t: r.text });
  for (let i = 0; i < 2; i++) r = await read({ url: u('/nostore') });
  ok(!r.isError && /Body of nostore/.test(r.text) && count('/nostore') === 2, 'private, no-store is never reused', { n: count('/nostore') });
  await read({ url: u('/login') });
  for (let i = 0; i < 2; i++) r = await read({ url: u('/mine') });
  ok(!r.isError && /Body of mine/.test(r.text) && count('/mine') === 2, 'private on a request that sent a cookie is never reused', { n: count('/mine') });
  // 0.5.33 (e2): urls on a site whose pages are drawn by scripts: once known, the next pages are rendered without a static GET first
  const pages = [1, 2, 3, 4, 5, 6].map((i) => u('/p' + i));
  r = await read({ urls: pages, js: "return text('.v')" });
  const loads = [1, 2, 3, 4, 5, 6].reduce((n, i) => n + count('/p' + i), 0);
  ok(!r.isError && /V1/.test(r.text) && /V6/.test(r.text) && loads <= 9, 'urls renders the rest of a script-drawn site directly', { loads, t: r.text.slice(0, 300) });
  r = await read({ url: u('/shadow') });
  console.log('     default read of /shadow:\n' + r.text.split('\n').map((l) => '       ' + l).join('\n'));
  await c.close();
  // as on the user's own Chrome (attach, cdp: CB_READ_CLICK off by default), simulated with CB_READ_CLICK=0
  c = await start({ CB_READ_CLICK: '0' });
  await c.call('browse_open', { url: u('/actions') });
  r = await read({ js: "return $$('li.it').length", click: 'Next' });
  ok(r.isError && /are off \(CB_READ_CLICK=0\)/.test(r.text) && /browse_do/.test(r.text), 'With CB_READ_CLICK=0 click in browse_read is refused and browse_do is named', r.text); // 0.5.34: in launch the message no longer says "your own Chrome"
  r = await read({ js: "return $$('li.it').length" });
  ok(!r.isError && body(r) === 1, 'With CB_READ_CLICK=0 the code read of the tab still works', r.text);
  const br0 = (await c.client.listTools()).tools.find((t) => t.name === 'browse_read');
  ok(br0.annotations?.readOnlyHint === true, 'With CB_READ_CLICK=0 browse_read is declared read-only', br0.annotations);
} finally {
  await c?.close?.().catch(() => {});
  server.close();
}
console.log(`\n${checks} checks passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
