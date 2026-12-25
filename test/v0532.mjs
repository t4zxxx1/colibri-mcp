// 0.5.32: shadow DOM and same-origin frames in the laboratory, follow, click/scroll collection on the tab,
// tabs in one call, outline with buttons, counts and places, auto-back after an error page, waits that end when
// the page stops changing, tolerant parameters.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'colibri-532-'));
const hits = [];
const count = (p) => hits.filter((x) => x === p).length;
const page = (body, title = 'Lab') => `<!doctype html><title>${title}</title><body><main>${body}</main></body>`;
const rows = (from, to, cls = 'row') => Array.from({ length: to - from + 1 }, (_, i) => `<li class="${cls}">Item ${from + i}</li>`).join('');
const DATA = JSON.stringify(Array.from({ length: 23 }, (_, i) => 'Item ' + (i + 1)));
const bodies = {
  // custom elements with open shadow roots, one nested
  '/shadow': '<ledger-list></ledger-list><script>' +
    'class R extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:"open"});s.innerHTML="<style>b{color:red}</style><span class=k>"+this.dataset.k+"</span> <b>"+this.dataset.v+"</b>"}};customElements.define("ledger-row",R);' +
    'class L extends HTMLElement{connectedCallback(){const s=this.attachShadow({mode:"open"});s.innerHTML=[1,2,3,4].map(i=>"<ledger-row data-k=K"+i+" data-v=V"+i+"></ledger-row>").join("")+"<p hidden>K9 hidden</p>"}};customElements.define("ledger-list",L);</script>',
  // same-origin frame with the data, a decoy list outside it
  '/frame': '<h2>Recent activity</h2><ul>' + rows(1, 3, 'decoy') + '</ul><iframe src="/embed" title="Inventory"></iframe>',
  '/embed': '<ul>' + rows(1, 5, 'stock') + '</ul>',
  // links to detail pages
  '/index': '<ul>' + [1, 2, 3].map((i) => `<li><a class="prod" href="/item/${i}">Product ${i}</a></li>`).join('') + '<li><a href="https://example.org/out">Elsewhere</a></li></ul>',
  '/item/1': '<h1>Alpha</h1><p class="price">10</p>',
  '/item/2': '<h1>Beta</h1><p class="price">20</p>',
  '/item/3': '<h1>Gamma</h1><p class="price">30</p>',
  // client-side pagination with buttons: 23 items, 10 per page
  '/pager': '<ul id="l"></ul><p id="c"></p><button id="prev">Previous</button> <button id="next">Next</button><script>const D=' + DATA + ';let p=0;' +
    'function r(){document.getElementById("l").innerHTML=D.slice(p*10,p*10+10).map(x=>"<li class=it>"+x+"</li>").join("");document.getElementById("c").textContent=(p*10+1)+"–"+Math.min(D.length,p*10+10)+" of "+D.length;document.getElementById("next").disabled=p*10+10>=D.length}' +
    'document.getElementById("next").onclick=()=>{p++;r()};document.getElementById("prev").onclick=()=>{if(p)p--;r()};r()</script>',
  // virtualized list: only 12 children at a time, more appear on scroll
  '/virtual': '<div id="box" style="height:300px;overflow-y:auto"><div id="pad" style="height:3000px;position:relative"></div></div><script>const box=document.getElementById("box"),pad=document.getElementById("pad");' +
    'function r(){const first=Math.floor(box.scrollTop/30);pad.innerHTML=Array.from({length:12},(_, i)=>first+i).filter(i=>i<100).map(i=>"<div class=v style=\\"position:absolute;top:"+i*30+"px\\">Row "+(i+1)+"</div>").join("")}box.onscroll=r;r()</script>',
  // ARIA tabs, Specs filled on click
  '/tabs': '<div role="tablist"><button role="tab" aria-selected="true" id="t1">Overview</button><button role="tab" id="t2">Specs</button><button role="tab" id="t3">History</button></div><section id="panel"><p class="o">Overview text</p></section><script>' +
    'const P={t1:"<p class=o>Overview text</p>",t2:"<dl><dt>Weight</dt><dd class=s>4 kg</dd></dl>",t3:"<ol><li class=h>2019 launch</li></ol>"};for(const id in P)document.getElementById(id).onclick=()=>setTimeout(()=>{document.getElementById("panel").innerHTML=P[id]},200)</script>',
  // two sections with the same repeated items, a count text and a search button
  '/places': '<h2>North depot</h2><div class="list">' + [1, 2, 3].map((i) => `<article class="e"><b>N${i}</b></article>`).join('') + '</div><h2>South depot</h2><div class="list">' + [1, 2, 3, 4].map((i) => `<article class="e"><b>S${i}</b></article>`).join('') + '</div><p>Showing 7 of 31 results</p><form><input name="q"><button>Search</button></form>',
  '/broken': '<nav><a href="http://127.0.0.1:9/x">Entry</a></nav><p>List page</p>',
  // the count stops at "All 5 entries loaded"
  '/ends': '<ul id="l"></ul><p id="s">Loading…</p><script>let n=0;const t=setInterval(()=>{n++;document.getElementById("l").insertAdjacentHTML("beforeend","<li>E"+n+"</li>");if(n===5){clearInterval(t);document.getElementById("s").textContent="All 5 entries loaded"}},300)</script>',
  // infinite list: 10 more near the bottom, the first ones dropped above 30 (as many feeds do), 60 in all
  '/feed': '<h1>Feed</h1><ul id="l"></ul><p id="end"></p><script>let n=0,busy=false;const L=document.getElementById("l");' +
    'function more(){for(let k=0;k<10&&n<60;k++){n++;L.insertAdjacentHTML("beforeend","<li class=f style=\\"height:100px\\">F"+n+"</li>")}while(L.children.length>30)L.firstElementChild.remove();if(n>=60)document.getElementById("end").textContent="End of feed"}more();' +
    'addEventListener("scroll",()=>{if(busy||n>=60)return;if(innerHeight+scrollY>=document.body.offsetHeight-300){busy=true;setTimeout(()=>{more();busy=false},300)}})</script>',
  // the feed with a Reset button that refills the list from the start
  '/feedreset': '<h1>Feed</h1><button id="rs">Reset</button><ul id="l"></ul><p id="end"></p><script>let n=0,busy=false;const L=document.getElementById("l");' +
    'function more(){for(let k=0;k<10&&n<60;k++){n++;L.insertAdjacentHTML("beforeend","<li class=f style=\\"height:100px\\">F"+n+"</li>")}while(L.children.length>30)L.firstElementChild.remove();if(n>=60)document.getElementById("end").textContent="End of feed"}more();' +
    'document.getElementById("rs").onclick=()=>{L.innerHTML="";n=0;scrollTo(0,0);more()};' +
    'addEventListener("scroll",()=>{if(busy||n>=60)return;if(innerHeight+scrollY>=document.body.offsetHeight-300){busy=true;setTimeout(()=>{more();busy=false},300)}})</script>',
  // a list loaded in 6 steps of 2.5 s with a progress text (15 s in all)
  '/progress': '<p id="st">Loading… 0 of 60</p><ul id="l"></ul><script>let i=0;function step(){const L=document.getElementById("l");' +
    'for(let k=0;k<10;k++)L.insertAdjacentHTML("beforeend","<li class=g>G"+(i*10+k+1)+"</li>");i++;' +
    'document.getElementById("st").textContent=i<6?"Loading… "+(i*10)+" of 60":"All 60 entries loaded";if(i<6)setTimeout(step,2500)}setTimeout(step,2500)</script>',
  // a Specs tab in every card, its panel filled on click
  '/cards': [1, 2, 3, 4, 5].map((i) => `<article class="card"><h2>P${i}</h2><div role="tablist"><button role="tab" aria-selected="true">Overview</button><button role="tab" data-i="${i}">Specs</button></div><div class="panel">Overview ${i}</div></article>`).join('') +
    '<script>for(const b of document.querySelectorAll("[data-i]"))b.onclick=()=>setTimeout(()=>{b.closest("article").querySelector(".panel").textContent="Serial S"+b.dataset.i;b.setAttribute("aria-selected","true")},100)</script>',
  // content drawn by a timer behind a loading notice
  '/late': '<article id="a"><p>Loading product…</p></article><script>setTimeout(()=>{document.getElementById("a").innerHTML="<h2>Product Q7</h2><p>Current serial V42</p>"},900)</script>',
  ...Object.fromEntries([1, 2, 3, 4, 5, 6].map((i) => ['/late/' + i, `<article id="a"><p>Loading product…</p></article><script>setTimeout(()=>{document.getElementById("a").innerHTML="<h2>Product L${i}</h2>"},900)</script>`])),
  '/btnpager': '<ul>' + rows(1, 3) + '</ul><button id="nx">Next ›</button><script>document.getElementById("nx").onclick=()=>{}</script>',
  '/blocks': [1, 2, 3, 4, 5, 6].map((i) => `<article class="entry"><h2 class="key">K${i}</h2><span class="region">${i % 2 ? 'West' : 'East'}</span></article>`).join('') + '<p><a href="/index">Next page</a></p>',
  '/preload': '<p>Fast pre-loading of images is enabled.</p><ul>' + rows(1, 4) + '</ul><script>void 0</script>',
  '/submit': '<form><ul>' + rows(1, 3) + '</ul><button>Next</button></form>',
  // a hidden decoy before the visible value (same tag and class), hidden panels with content, a hidden button
  '/decoy': [1, 2, 3].map((i) => `<article class="rec"><a href="/r/${i}">R${i}</a> <span class="code" hidden>X${i}</span><span class="code">V${i}</span></article>`).join('') +
    '<div class="panel"><p>A</p></div><div class="panel" hidden><p>B</p></div><button class="nav" hidden>Previous</button><button class="nav">Next</button>',
};
const server = createServer((req, res) => {
  req.resume();
  const path = req.url.split('?')[0];
  hits.push(path);
  const body = bodies[path];
  res.writeHead(body ? 200 : 404, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'public' });
  res.end(page(body || 'missing'));
});
await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
const u = (p) => 'http://127.0.0.1:' + server.address().port + p;
const start = (lab) => connect({ CB_PROFILE_DIR: join(tmp, 'p' + lab), CB_ALLOWED_DOMAINS: '127.0.0.1', CB_HUMAN_WAIT: '0', CB_MODE: 'launch', CB_READ_LANG: 'en', CB_LAB: lab });
let checks = 0, c;
const ok = (v, m, s = '') => { assert.ok(v, m + ' ' + JSON.stringify(s).slice(0, 600)); console.log('OK  ', m); checks++; };
const read = (a) => c.call('browse_read', a);
const body = (t) => JSON.parse(t.text.slice(t.text.indexOf('\n') + 1).split('\n[')[0].split('\n')[0]);
try {
  c = await start('1');
  const props = (await c.client.listTools()).tools.find((t) => t.name === 'browse_read').inputSchema.properties;
  ok(props.follow && props.click && props.scroll, 'follow, click and scroll exposed with the laboratory', Object.keys(props));

  // shadow DOM: copied into div[data-cb-shadow], styles dropped, hidden content marked
  let r = await read({ url: u('/shadow'), js: "return $$('[data-cb-shadow] .k').filter(visible).map(e=>e.textContent+'='+text('b',e.parentElement))" });
  ok(!r.isError && JSON.stringify(body(r)) === '["K1=V1","K2=V2","K3=V3","K4=V4"]', 'Nested open shadow roots are readable in the laboratory', r.text);
  r = await read({ url: u('/shadow'), mode: 'outline' });
  ok(/shadow DOM: \d+ shadow roots/.test(r.text), 'Outline reports shadow roots', r.text);

  // same-origin frame: the static copy has no frame content, the rendered page has it in place
  r = await read({ url: u('/frame'), js: "return $$('[data-cb-frame] li').map(e=>text(e))" });
  ok(!r.isError && body(r).length === 5 && body(r)[0] === 'Item 1' && /rendered/.test(r.text), 'Same-origin frame content is copied in place', r.text);
  r = await read({ url: u('/frame'), mode: 'outline' });
  ok(/frames \(copied in place\): \[data-cb-frame="\/embed"\] "Inventory"/.test(r.text), 'Outline lists the copied frame', r.text);

  // follow: links chosen by CSS, other origins dropped, js on each page
  const before = count('/index');
  r = await read({ url: u('/index'), follow: 'a.prod', js: "return {name:text('h1'),price:text('.price')}" });
  ok(!r.isError && /followed 3 links/.test(r.text) && JSON.stringify(body(r).map((x) => x.result.name)) === '["Alpha","Beta","Gamma"]', 'follow runs js on each linked page', r.text);
  ok(count('/index') === before + 1, 'The page with the links is fetched once', hits);
  r = await read({ url: u('/index'), follow: "return $$('a').map(a=>a.getAttribute('href')).filter(h=>h.includes('/item/2'))", js: "return text('h1')" });
  ok(!r.isError && /followed 1 links/.test(r.text) && /Beta/.test(r.text), 'follow accepts code returning the URLs', r.text);
  r = await read({ url: u('/index'), follow: 'a.none', js: 'return 1' });
  ok(r.isError && /no links matched/.test(r.text), 'follow with no match says so', r.text);

  // click on the tab: every page of a button pager in one call
  await c.call('browse_open', { url: u('/pager') });
  r = await read({ js: "return $$('li.it').map(e=>text(e))", click: 'Next' });
  ok(!r.isError && body(r).length === 23 && body(r)[22] === 'Item 23' && /3 states/.test(r.text), 'click:"Next" collects every page of a button pager', r.text);

  // scroll on the tab: a virtualized list is collected while scrolling
  await c.call('browse_open', { url: u('/virtual') });
  r = await read({ js: "return $$('.v').map(e=>text(e))", scroll: true });
  ok(!r.isError && body(r).length === 100 && body(r).includes('Row 100') && body(r).includes('Row 1'), 'scroll:true collects a virtualized list', r.text.slice(0, 300));

  // tabs: each label clicked once, results labeled by state
  await c.call('browse_open', { url: u('/tabs') });
  r = await read({ js: "return text('#panel')", click: 'Specs|History' });
  ok(!r.isError && /Weight 4 kg/.test(r.text) && /2019 launch/.test(r.text) && /after Specs/.test(r.text), 'click:"Specs|History" reads each tab', r.text);

  // a submit button is not clicked by the laboratory
  await c.call('browse_open', { url: u('/submit') });
  r = await read({ js: "return $$('li').length", click: 'Next' });
  ok(/refused: it submits a form/.test(r.text), 'The laboratory does not click submit buttons', r.text);

  // outline: places by heading, counts and buttons
  r = await read({ url: u('/places'), mode: 'outline', selector: '.e' });
  ok(/places: "North depot" 3 · "South depot" 4/.test(r.text) && /counts: "Showing 7 of 31 results"/.test(r.text) && /buttons \(1\): "Search"/.test(r.text) && /selector ignored/.test(r.text), 'Outline shows places, counts and buttons; selector ignored', r.text);

  // "pre-loading" is not a loading screen
  r = await read({ url: u('/preload'), js: "return $$('li').length" });
  ok(!r.isError && !/page shows/.test(r.text) && body(r) === 4, '"pre-loading" is not read as loading', r.text);

  // a click that leads to an error page goes back to the page before
  await c.call('browse_open', { url: u('/broken') });
  r = await c.call('browse_do', { steps: [{ click: 'Entry' }, { scroll: 'all' }], view: 'none' });
  ok(/navigation failed/.test(r.text) && /went back to http:\/\/127\.0\.0\.1:\d+\/broken/.test(r.text), 'After an error page the tab goes back', r.text);
  r = await read({ js: "return text('p')" });
  ok(!r.isError && body(r) === 'List page', 'The tab is usable again without reopening', r.text);

  // a wait for text that will not come ends when the page stops changing, and says what the page shows
  await c.call('browse_open', { url: u('/ends') });
  const t0 = Date.now();
  r = await c.call('browse_do', { steps: [{ waitFor: '6 of 6' }], view: 'none' });
  const took = Date.now() - t0;
  ok(/stopped changing/.test(r.text) && /All 5 entries loaded/.test(r.text) && took < 12000, 'waitFor ends early when the page is stable (' + took + ' ms)', r.text);

  // tolerant parameters
  r = await c.call('browse_do', { steps: [{ step: 'scroll:bottom' }], view: 'view:none' });
  ok(!r.isError, '{"step":"scroll:bottom"} and view:"view:none" are accepted', r.text);
  r = await c.call('browse_do', { steps: [] });
  ok(!r.isError && /no steps: current page/.test(r.text), 'Empty steps show the current page', r.text);
  r = await read({ url: u('/index'), follow: 'a.prod' });
  ok(r.isError && /follow needs js/.test(r.text), 'follow without js explains what is missing', r.text);
  // hidden duplicates: CSS written from what the page shows matches what the user sees, even with plain DOM code
  r = await read({ url: u('/decoy'), js: "return $$('article.rec').map(e=>e.querySelector('span.code').textContent)" });
  ok(!r.isError && JSON.stringify(body(r)) === '["V1","V2","V3"]', 'A hidden decoy with the same class is not matched by CSS', r.text);
  r = await read({ url: u('/decoy'), js: "return {d:$$('[data-cb-class=code]').map(e=>e.textContent), panels:$$('.panel').length, nav:$$('button.nav').length}" });
  ok(!r.isError && JSON.stringify(body(r)) === '{"d":["X1","X2","X3"],"panels":2,"nav":1}', 'Decoys stay reachable; hidden panels with content keep their class', r.text);
  r = await read({ url: u('/decoy'), mode: 'js', js: "return $$('span.code').length" });
  ok(!r.isError && body(r) === 3, 'mode:"js" with js runs the code', r.text);

  // d2: url + scroll in one call; a growing feed is followed by jumps (one state per batch), the dropped items are kept
  const f0 = Date.now();
  r = await read({ url: u('/feed'), js: "return $$('li.f').map(e=>text(e))", scroll: true });
  const fTook = Date.now() - f0;
  const states = +(/· (\d+) states/.exec(r.text) || [])[1];
  ok(!r.isError && body(r).length === 60 && body(r)[59] === 'F60' && body(r)[0] === 'F1' && states <= 7, 'url + scroll:true follows a growing feed in one call (' + states + ' states, ' + fTook + ' ms)', r.text.slice(0, 300));
  // the windowed list (content replaced in place) is still read screen by screen
  r = await read({ url: u('/virtual'), js: "return $$('.v').map(e=>text(e))", scroll: true });
  ok(!r.isError && body(r).length === 100, 'url + scroll:true still reads a windowed list screen by screen', r.text.slice(0, 300));

  // d2: browse_do scroll:"all" goes on while a feed drops old items (same height), and says they are gone
  await c.call('browse_open', { url: u('/feed') });
  r = await c.call('browse_do', { steps: [{ scroll: 'all' }], view: 'none' });
  const fin = await read({ js: "return text('#end')" });
  ok(/removed \d+ earlier lines/.test(r.text) && /30 removed items are put back/.test(r.text) && body(fin) === 'End of feed', 'scroll:"all" reaches the end of a feed that drops old items and says so', r.text + ' | ' + fin.text);
  // d5: the items the feed removed are back in the copy of a js read on the tab, in order, once each
  r = await read({ js: "return $$('li.f').map(e=>text(e))" });
  ok(!r.isError && body(r).length === 60 && body(r)[0] === 'F1' && body(r)[59] === 'F60' && /30 items the page removed/.test(r.text), 'After scroll:"all" a js read on the tab sees the items the page removed', r.text.slice(0, 300));
  // a later change to the list (here: the page refills it) drops the records: no stale items
  await c.call('browse_open', { url: u('/feedreset') });
  await c.call('browse_do', { steps: [{ scroll: 'all' }], view: 'none' });
  r = await read({ js: "return $$('li.f').length" });
  ok(body(r) === 60, 'Restored items before the list changes', r.text.slice(0, 200));
  await c.call('browse_do', { steps: [{ click: 'Reset' }, { wait: 300 }], view: 'none' });
  r = await read({ js: "return $$('li.f').map(e=>text(e))" });
  ok(!r.isError && body(r).length === 10 && body(r)[0] === 'F1' && !/removed while scrolling/.test(r.text), 'A list changed after scroll:"all" has no restored items', r.text.slice(0, 300));
  await c.call('browse_open', { url: u('/feed') });
  r = await read({ js: "return $$('li.f').map(e=>text(e))" });
  ok(!r.isError && body(r).length === 10 && !/removed while scrolling/.test(r.text), 'A reopened page has no restored items', r.text.slice(0, 300));

  // d2b: url + scroll:true starts from the top even when the tab was already scrolled to the end
  r = await read({ url: u('/feed'), js: "return $$('li.f').map(e=>text(e))", scroll: true });
  ok(!r.isError && body(r).length === 60 && body(r)[0] === 'F1', 'url + scroll:true reopens the page: every item after a scroll:"all"', r.text.slice(0, 300));

  // d2b: urls whose static copies say "Loading…" are rendered in parallel, in order
  const l0 = Date.now();
  r = await read({ urls: [1, 2, 3, 4, 5, 6].map((i) => u('/late/' + i)), js: "return text('h2')" });
  const lTook = Date.now() - l0;
  ok(!r.isError && JSON.stringify(body(r).map((x) => x.result)) === '["Product L1","Product L2","Product L3","Product L4","Product L5","Product L6"]', 'urls with loading pages are rendered, in order (' + lTook + ' ms)', r.text.slice(0, 400));

  // d2: a label on many elements is clicked once on each
  r = await read({ url: u('/cards'), js: "return $$('.panel').map(e=>text(e))", click: 'Specs' });
  const all = new Set(body(r).flat());
  ok(!r.isError && [1, 2, 3, 4, 5].every((i) => all.has('Serial S' + i)), 'click:"Specs" opens the Specs tab of every card', r.text.slice(0, 400));

  // d2: a numeric row and n as text in a click target are accepted
  r = await c.call('browse_do', { steps: [{ click: { name: 'Specs', row: 1, n: '2' } }], view: 'none' });
  ok(!r.isError && !/Invalid input/.test(r.text), 'click {name, row:1, n:"2"} is accepted', r.text);

  // d2b: role "tab" finds ARIA tabs (listed as buttons); clicks written in js get an explanation
  r = await read({ url: u('/cards'), js: "$$('[data-i]').forEach(b=>b.click()); return $$('.panel').map(e=>text(e))" });
  ok(!r.isError && /clicks in js change nothing/.test(r.text), 'Clicks in js are explained', r.text);
  await c.call('browse_open', { url: u('/cards') });
  r = await c.call('browse_do', { steps: [{ click: { name: 'Specs', role: 'tab', n: 1 } }], view: 'none' });
  ok(!r.isError && !/No matching/.test(r.text), 'role:"tab" finds an ARIA tab', r.text);
  // d2b: next without url on the open tab
  await c.call('browse_open', { url: u('/pager') });
  r = await read({ js: "return $$('li.it').map(e=>text(e))", next: 'Next', pages: 5 });
  // 0.6.0: on the open tab next follows a link; this pager is made of buttons, which are listed and not clicked
  ok(!r.isError && body(r).length < 23 && /is not a link to another page here/.test(r.text) && /"Next"/.test(r.text), 'next without url on the open tab does not click a button', r.text.slice(0, 300));
  r = await read({ js: "return $$('li.it').map(e=>text(e))", click: 'Next', pages: 5 });
  ok(!r.isError && body(r).length === 23, 'click with the exact name of that button reads the pages', r.text.slice(0, 300));

  // d2b: next that matches no link names the pager buttons and the call that works
  r = await read({ url: u('/btnpager'), next: 'Next', js: "return $$('li').length" });
  ok(/matched no link on the first page; buttons there: "Next ›" \(none was clicked/.test(r.text), 'A failed next lists the buttons, without clicking or recommending one', r.text);

  // d3: scroll:true without url on a tab scrolled down starts from the top; the normal end is said
  await c.call('browse_open', { url: u('/feed') });
  await c.call('browse_do', { steps: [{ scroll: 'bottom' }, { wait: 800 }], view: 'none' });
  r = await read({ js: "return $$('li.f').map(e=>text(e))", scroll: true });
  ok(!r.isError && /from the top/.test(r.text) && /to the end/.test(r.text) && body(r).length === 60 && body(r)[0] === 'F1', 'scroll:true on a scrolled tab starts from the top and says it reached the end', r.text.slice(0, 300));
  // d3: script-mode limits in English
  r = await c.call('browse_do', { steps: [], script: 'for (let i = 0; i < 61; i++) await colibri.stats(); return 1', view: 'none' });
  ok(/more than 60 calls in the script/.test(r.text) && !/oltre|chiamate/.test(r.text), 'Script call limit message in English', r.text);

  // d4: mode:"table" on repeated blocks reads them as rows (filter too)
  r = await read({ url: u('/blocks'), mode: 'table', filter: 'West' });
  ok(!r.isError && /no table: 6 repeated blocks "article\.entry" read as rows/.test(r.text) && /K1\tWest/.test(r.text) && !/K2/.test(r.text), 'mode:"table" without a table reads repeated blocks as rows', r.text);
  // d4: :contains() in lab selectors; outline ignores query; scrolling in js is explained
  r = await read({ url: u('/blocks'), js: "return {a:attr('a:contains(\"Next\")','href'), n:$$('article:contains(West)').length, t:text(':contains(K3)')}" });
  ok(!r.isError && JSON.stringify(body(r)) === '{"a":"/index","n":3,"t":"K3"}', ':contains() works in $, $$, text and attr', r.text);
  r = await read({ url: u('/blocks'), mode: 'outline', query: 'next button' });
  ok(!r.isError && /query ignored/.test(r.text), 'outline ignores query', r.text.slice(0, 200));
  r = await read({ url: u('/blocks'), js: "window.scrollTo(0,9999); return $$('article').length" });
  ok(!r.isError && /scrolling in js loads nothing/.test(r.text), 'Scrolling in js is explained', r.text);

  // d5: a wait written in the code is skipped (the copy does not change) and said
  const w0 = Date.now();
  r = await read({ url: u('/blocks'), js: "await new Promise(r=>setTimeout(r,4000)); for (let i=0;i<20;i++) await new Promise(r=>setTimeout(r,1000)); return $$('article').length" });
  ok(!r.isError && body(r) === 6 && Date.now() - w0 < 4000 && /waits in js are skipped/.test(r.text), 'Waits in js are skipped and explained', r.text + ' ' + (Date.now() - w0) + ' ms');

  // d5: follow written as an expression (no return) is code; CSS selectors work as browse_do targets; repeated tabs are hinted
  r = await read({ url: u('/index'), follow: "$$('a.prod').map(a=>a.getAttribute('href'))", js: "return text('h1')" });
  ok(!r.isError && /followed 3 links/.test(r.text), 'follow as an expression without return', r.text.slice(0, 300));
  r = await read({ url: u('/cards'), mode: 'outline' });
  // 0.6.0: the repeated labels are listed with their count and the way to click them, without recommending one
  ok(/"Specs" ×5/.test(r.text) && /the same label in many items; url \+ js \+ click with such a name/.test(r.text) && !/click:"/.test(r.text), 'Outline lists a label repeated in every card, without recommending it', r.text);
  await c.call('browse_open', { url: u('/feedreset') });
  await c.call('browse_do', { steps: [{ scroll: 'bottom' }, { wait: 800 }], view: 'none' });
  r = await c.call('browse_do', { steps: [{ click: '#rs' }, { wait: 300 }], view: 'none' });
  const afterReset = await read({ js: "return $$('li.f').length" });
  ok(!r.isError && /ok 2\/2/.test(r.text) && body(afterReset) >= 10 && body(afterReset) <= 20 && /New text: F1 \|/.test(r.text), 'browse_do click accepts a CSS selector', r.text + ' | ' + afterReset.text);

  // d6: url + scroll again with new code reuses the states just collected; objects per state are merged; fresh:true scrolls again
  r = await read({ url: u('/feed'), js: "return $$('li.f').map(e=>text(e))", scroll: true });
  ok(!r.isError && body(r).length === 60, 'Collect the feed once', r.text.slice(0, 200));
  const q0 = Date.now();
  r = await read({ url: u('/feed'), js: "return {n:$$('li.f').length, items:$$('li.f').map(e=>text(e)).filter(x=>/5$/.test(x))}", scroll: true });
  const q1 = Date.now() - q0;
  ok(!r.isError && /reused/.test(r.text) && /states merged/.test(r.text) && JSON.stringify(body(r).items) === '["F5","F15","F25","F35","F45","F55"]' && /; n differ between states and describe the last state only/.test(r.text) && q1 < 2500, 'Same url + scroll with new code reuses the states, merges objects and flags per-state counts', r.text.slice(0, 400) + ' ' + q1 + ' ms');
  r = await read({ url: u('/feed'), js: "return $$('li.f').length", scroll: true, fresh: true });
  ok(!r.isError && !/reused/.test(r.text) && /scrolled \d+× to the end/.test(r.text), 'fresh:true scrolls again', r.text.slice(0, 200));

  // d6: text() of a missing element is an empty string
  r = await read({ url: u('/blocks'), js: "return [text('.nothing-here'), (text('.nothing-here').match(/x/)||[]).length]" });
  ok(!r.isError && JSON.stringify(body(r)) === '["",0]', 'text() of a missing element is an empty string', r.text);

  // d7: a loading text that counts up is waited for past the usual 12 s, until the list is complete
  await c.call('browse_open', { url: u('/progress') });
  const g0 = Date.now();
  r = await read({ js: "return {n:$$('li.g').length, st:text('#st')}" });
  ok(!r.isError && body(r).n === 60 && body(r).st === 'All 60 entries loaded' && Date.now() - g0 < 25000, 'A progressing loading text is waited for until the end', r.text + ' ' + (Date.now() - g0) + ' ms');

  // d2: max below 200 is ignored and said, not an error
  r = await read({ url: u('/index'), js: "return $$('a.prod').map(e=>text(e))", max: 5 });
  ok(!r.isError && /ignored: max 5/.test(r.text) && body(r).length === 3, 'max below 200 is ignored with a note', r.text);

  // d2: a plain read waits for a loading notice to go
  r = await read({ url: u('/late') });
  ok(!r.isError && /Current serial V42/.test(r.text) && !/Loading product/.test(r.text), 'A plain read waits for "Loading…" to be replaced', r.text);

  // d2: DOM helpers in a browse_do script: English error with a pointer to browse_read js
  await c.call('browse_open', { url: u('/index') });
  r = await c.call('browse_do', { steps: [{ scroll: 'bottom' }], script: "return $$('a').length", view: 'none' });
  ok(/script: error:/.test(r.text) && /browse_read with js/.test(r.text) && !/errore/.test(r.text), 'A script using $$ gets an English error and a pointer to browse_read js', r.text);
} finally {
  await c?.close();
  server.close();
  rmSync(tmp, { recursive: true, force: true });
}
console.log(`\n${checks} checks passed (v0532)`);
