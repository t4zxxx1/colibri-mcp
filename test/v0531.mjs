// 0.5.31: DOM laboratory (browse_read js and mode "outline"), section reads, relative urls, English outputs.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'colibri-531-'));
const hits = [];
const count = (p) => hits.filter((x) => x === p).length;
const card = (i) => `<article class="product"><h2><a title="Full title ${i}" href="/item/${i}">Title ${i}…</a></h2><p class="price">${i}.00</p><span class="code" hidden>D${i}</span><span class="code">${i === 1 ? 'None' : 'X' + i}</span><span class="ghost">G${i}</span></article>`;
const page = (body, extra = '') => `<!doctype html><title>Lab</title><style>.ghost{display:none}</style>${extra}<body><main>${body}</main></body>`;
const server = createServer((req, res) => {
  req.resume();
  const path = req.url;
  hits.push(path);
  const bodies = {
    '/list': [1, 2, 3, 4, 5].map(card).join('') + '<nav><a href="/list2">Next</a></nav><img src="/img.png"><script>fetch("/script-fetch");document.title="changed"</script>',
    '/list2': [6, 7, 8].map(card).join('') + '<nav><a href="/list">Previous</a></nav>',
    '/later': '<p id="st">Loading…</p><div id="slot"></div><script>setTimeout(()=>{document.getElementById("slot").innerHTML=' + JSON.stringify([1, 2, 3].map(card).join('')) + ';document.getElementById("st").textContent="Done"},1500)</script>',
    '/filled': '<section id="list"></section><script type="application/json" id="cfg">{"i18n":{"a":"decoy"}}</script><script>document.getElementById("list").innerHTML=' + JSON.stringify([1, 2, 3].map(card).join('')) + '</script>',
    '/broken': '<nav><a href="http://127.0.0.1:9/x">Entry</a></nav><p>List</p>',
    '/big': Array.from({ length: 3000 }, (_, i) => `<li class="row">Row ${i} ${'x'.repeat(20)}</li>`).join(''),
    '/form': '<label>Name <input id="name"></label><input type="password" value="secret-pw"><select id="s"><option>A</option><option>B</option></select>',
    '/sections': '<h1>Doc</h1><section><h2>North depot</h2><p>Intro text.</p><div class="list">' + [1, 2, 3].map((i) => `<article class="e"><h2 class="key">RN${i}</h2><b>VN${i}</b></article>`).join('') + '</div></section>' +
      '<section><h2>South depot</h2><div class="list">' + [1, 2].map((i) => `<article class="e"><h2 class="key">RS${i}</h2><b>VS${i}</b></article>`).join('') + '</div></section>',
    '/logout': 'bye',
  };
  // 0.5.34: no-store copies are never reused, so the reuse case uses a public page; /list-nostore is the same page with no-store
  bodies['/list-nostore'] = bodies['/list'];
  const body = bodies[path.split('?')[0]];
  res.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': path === '/list' ? 'max-age=600' : 'no-store' });
  res.end(page(body || 'missing'));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const u = (p) => 'http://127.0.0.1:' + server.address().port + p;
const start = (lab) => connect({ CB_PROFILE_DIR: join(tmp, 'p' + lab), CB_ALLOWED_DOMAINS: '127.0.0.1', CB_HUMAN_WAIT: '0', CB_MODE: 'launch', CB_READ_LANG: 'en', CB_LAB: lab });
let checks = 0, c;
const ok = (v, m, s = '') => { assert.ok(v, m + ' ' + JSON.stringify(s).slice(0, 400)); console.log('OK  ', m); checks++; };
const read = (a) => c.call('browse_read', a);
const body = (t) => JSON.parse(t.text.slice(t.text.indexOf('\n') + 1).split('\n[')[0]);
const props = async () => (await c.client.listTools()).tools.find((t) => t.name === 'browse_read').inputSchema.properties;
try {
  c = await start('0');
  const p0 = await props();
  ok(!p0.js && !p0.mode.enum.includes('outline'), 'CB_LAB=0 hides js and outline');
  await c.close();

  c = await start('1');
  const p1 = await props();
  ok(p1.js && p1.mode.enum.includes('outline') && p1.urls.maxItems === 30, 'Laboratory exposed: js, outline, 30 urls');

  // static copy: one GET of the document, no subresources, no page scripts
  let r = await read({ url: u('/list'), js: "return $$('article.product').map(e=>({t:attr('h2 a','title',e),p:text('.price',e),c:text('.code',e)}))" });
  ok(!r.isError && r.text.startsWith('[js · static HTML') && body(r).length === 5 && body(r)[0].t === 'Full title 1' && body(r)[0].c === 'None', 'Static js read returns literal values', r.text);
  ok(count('/list') === 1 && count('/img.png') === 0 && count('/script-fetch') === 0, 'Only the document is requested', hits);
  r = await read({ url: u('/list'), js: 'return document.title' });
  ok(body(r) === 'Lab' && count('/list') === 1, 'Second call uses the cached copy and page scripts never ran', r.text);
  for (let i = 0; i < 2; i++) r = await read({ url: u('/list-nostore'), js: 'return document.title' });
  ok(body(r) === 'Lab' && count('/list-nostore') === 2, 'A no-store page is copied again at every call (0.5.34)', { n: count('/list-nostore'), t: r.text });

  // no network from the code
  r = await read({ url: u('/list'), js: "try{await fetch('/from-code');return 'fetched'}catch(e){return 'blocked'}" });
  ok(body(r) === 'blocked' && count('/from-code') === 0, 'fetch from the code is blocked', r.text);
  r = await read({ url: u('/list'), js: "const i=new Image();i.src='/beacon';await new Promise(r=>setTimeout(r,300));return 1" });
  ok(count('/beacon') === 0, 'Images created by the code are not requested');

  // the live tab is never touched
  await c.call('browse_open', { url: u('/list') });
  const before = count('/list2');
  r = await read({ js: "document.querySelector('nav a').click();document.body.innerHTML='';return location.href" });
  ok(!r.isError && r.text.startsWith('[js · tab'), 'js without url copies the tab', r.text);
  const after = await read({ mode: 'text' });
  ok(count('/list2') === before && after.text.includes('Title 1'), 'Clicks and DOM changes in the copy do not reach the tab', after.text.slice(0, 200));

  // a click on the page body is skipped, the following steps run
  const bodyClick = await c.call('browse_do', { steps: [{ click: 'body' }, { scroll: 'bottom' }], view: 'none' });
  ok(!bodyClick.isError && /^ok 2\/2/.test(bodyClick.text) && /skipped/.test(bodyClick.text) && count('/list2') === before, 'click on body is skipped, later steps run', bodyClick.text);
  // a step that lands on the browser error page stops the batch
  await c.call('browse_open', { url: u('/broken') });
  const broken = await c.call('browse_do', { steps: [{ click: 'Entry' }, { scroll: 'all' }], view: 'none' });
  ok(/navigation failed/.test(broken.text) && !/does not grow/.test(broken.text), 'Navigation to an error page stops the remaining steps', broken.text);
  // since 0.5.32 the tab goes back to the page before the click; an error page reached by browse_open is still reported
  const back = await read({ mode: 'outline' });
  ok(!back.isError && /\/broken\]/.test(back.text), 'After the failed click the tab is back on the page before it', back.text);
  await c.call('browse_open', { url: 'http://127.0.0.1:9/' });
  const onError = await read({ mode: 'outline' });
  ok(onError.isError && /browser error page/.test(onError.text), 'Reading a tab on an error page says so', onError.text);
  await c.call('browse_open', { url: u('/list') });
  // hidden elements and form state
  r = await read({ js: "return {all:$$('.ghost').length, shown:$$('.ghost').filter(visible).length}" });
  ok(body(r).all === 5 && body(r).shown === 0, 'CSS-hidden elements are marked hidden in the copy', r.text);
  await c.call('browse_open', { url: u('/form') });
  await c.call('browse_do', { steps: [{ fill: 'Name', text: 'Ada' }, { select: 's', option: 'B' }] });
  r = await read({ js: "return {name:$('#name').value, pw:$('input[type=password]').getAttribute('value'), s:$('#s').value}" });
  ok(body(r).name === 'Ada' && body(r).pw === null && body(r).s === 'B', 'Form values copied, password values never', r.text);

  // text() and attr() with CSS take the first visible match (hidden decoys first in the markup)
  r = await read({ url: u('/list'), js: "return $$('article.product').map(e=>text('.code',e)).slice(0,2)" });
  ok(JSON.stringify(body(r)) === '["None","X2"]', 'text(css) skips a hidden first match', r.text);
  // several pages: next link, relative urls
  r = await read({ url: u('/list'), next: 'Next', js: "return $$('article.product').map(e=>text('.price',e))" });
  ok(body(r).length === 8 && /2 pages/.test(r.text), 'next follows the pagination and joins arrays', r.text);
  await c.call('browse_open', { url: u('/list') });
  r = await read({ urls: ['/list2', 'list'], js: "return $$('article.product').length" });
  ok(!r.isError && JSON.stringify(body(r)).includes('3') && JSON.stringify(body(r)).includes('5'), 'Relative urls resolve against the tab', r.text);
  r = await read({ urls: [u('/logout')], js: 'return 1' });
  ok(r.isError && count('/logout') === 0, 'Action-like links are refused', r.text);
  r = await read({ url: 'https://example.com/', js: 'return 1' });
  ok(r.isError, 'Domains outside the allowed list are refused', r.text);

  // outline, empty results, errors, undefined, clipping
  r = await read({ url: u('/list'), mode: 'outline' });
  ok(!r.isError && /article\.product ×5/.test(r.text) && /pagination: a "Next"/.test(r.text) && /title="Full title 1"/.test(r.text), 'Outline shows repeated elements, title attributes and pagination', r.text);
  r = await read({ url: u('/list'), js: "return $$('.nothing').map(e=>text(e))" });
  ok(!r.isError && /nothing found/.test(r.text) && /article\.product/.test(r.text), 'Empty result comes with the outline', r.text);
  r = await read({ url: u('/list'), js: "return $('.nothing').textContent" });
  ok(r.isError && /js error/.test(r.text) && /Page outline/.test(r.text), 'Errors are marked and come with the outline', r.text);
  r = await read({ url: u('/list'), js: "const n=$$('article').length" });
  ok(/returned undefined/.test(r.text), 'Missing return is explained', r.text);
  r = await read({ url: u('/big'), js: "return $$('li.row').map(e=>text(e))" });
  ok(/\[first \d+ of 3000 items/.test(r.text) && r.text.length < 26000, 'Large results are clipped by whole items', r.text.slice(-200));

  // content built by page scripts: rendered once in the background, after the loading text
  r = await read({ url: u('/later'), js: "return $$('article.product').map(e=>text('.price',e))" });
  ok(!r.isError && body(r).length === 3 && /rendered page/.test(r.text), 'Script-built content is read from the rendered page', r.text);

  // a static copy without repeated content but with scripts: the outline comes from the rendered page
  r = await read({ url: u('/filled'), mode: 'outline' });
  ok(!r.isError && /rendered page/.test(r.text) && /article\.product ×3/.test(r.text), 'Outline of a list filled by scripts uses the rendered page', r.text);
  // 0.5.31 fixes available without the laboratory too
  r = await read({ url: u('/sections'), section: 'North depot' });
  ok(!r.isError && /RN1/.test(r.text) && /RN3/.test(r.text) && !/RS1/.test(r.text), 'A section includes the entries under it, not the next section', r.text);
  r = await read({ url: u('/sections'), mode: 'describe' });
  ok(!r.isError && /outline/.test(r.text), 'describe with url shows the outline', r.text);
} finally {
  await c?.close();
  server.close();
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${checks} checks passed (v0531)`);
