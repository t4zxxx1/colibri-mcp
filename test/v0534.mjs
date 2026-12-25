// 0.5.34: no-store is never reused (text, table, find, laboratory, the open tab), a public page still is; fresh reloads past
// the browser's HTTP cache; with allowed domains no request reaches an excluded host (address, redirect, popup, meta refresh);
// a 429 with an empty body gives the status and Retry-After after one request. Loopback only (127.0.0.1 allowed, localhost not).
// In the user's own Chrome (cdp) a read that is still loading when another call ends keeps the domain check (redirect not followed).
// Laboratory: a short page covered by a loader is read rendered; text(css) never returns an element hidden with hidden.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { findChrome, findRunningChrome } from '../extension/server/lib/realchrome.js';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

const tmp = mkdtempSync(join(tmpdir(), 'colibri-534-'));
const hits = [];
const count = (p) => hits.filter((x) => x === p).length;
const outside = () => hits.filter((x) => x.startsWith('localhost ')).length;
let n = 0;
const server = createServer((req, res) => {
  req.resume();
  const path = req.url.split('?')[0];
  const host = String(req.headers.host || '').split(':')[0];
  hits.push(host === 'localhost' ? 'localhost ' + path : path);
  const k = hits.filter((x) => x === path).length;
  const far = (p) => 'http://localhost:' + server.address().port + p;
  const html = (cc, body) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cc }); res.end('<!doctype html><title>Prova</title><main>' + body + '</main>'); };
  const table = (v) => '<h1>Elenco</h1><table><tr><th>Nome</th><th>Valore</th></tr><tr><td>riga uno</td><td>VAL-' + v + '</td></tr></table>';
  if (path.startsWith('/ns/')) return html('no-store', table(k));
  if (path.startsWith('/pub/')) return html('public', table(k));
  if (path === '/away') { res.writeHead(302, { Location: far('/target') }); return res.end(); }
  if (path === '/meta') return html('public', '<meta http-equiv="refresh" content="0;url=' + far('/meta-target') + '">' + table(k));
  if (path === '/pop') return html('no-store', '<h1>Popup</h1><button onclick="window.open(\'' + far('/popup-target') + '\')">Open far</button>');
  if (path.startsWith('/cover/')) return html('no-store', '<style>.pl{display:none}.pl.on{display:block}.pl.on ~ *{visibility:hidden}</style><div class="pl on"></div><section><h1>Item ' + path.slice(7) + '</h1><p>Code: COD-' + path.slice(7) + '</p><span class="code" hidden>DECOY-' + path.slice(7) + '</span><span class="code">REAL-' + path.slice(7) + '</span></section><script>document.querySelector(".pl").classList.remove("on")</script>');
  if (path.startsWith('/allhidden/')) return html('no-store', '<h1>Item</h1><p>Some ordinary text on this page.</p><span class="code" hidden data-v="A-1">DECOY-1</span><div hidden><span class="code2">DECOY-2</span></div><span class="code3" hidden>DECOY-3</span><span class="code3">REAL-3</span>');
  // a product drawn hidden and shown by a script (even pages) or by a style sheet (/latecss/), with a tab that stays closed
  const menu = '<nav>' + [1, 2, 3, 4, 5, 6].map((i) => '<a href="/d/' + i + '">Department ' + i + '</a> ').join('') + '</nav>' + [1, 2, 3, 4].map((i) => '<article class="rel"><h3>Related ' + i + '</h3><span>€ ' + i + '0</span></article>').join('');
  if (path === '/show.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("document.getElementById('o').hidden=false"); }
  if (path === '/show.css') { res.writeHead(200, { 'Content-Type': 'text/css' }); return res.end('#o[hidden]{display:block!important}'); }
  if (path.startsWith('/late/') || path.startsWith('/latecss/') || path.startsWith('/latefail/')) {
    const i = path.split('/')[2], css = path.startsWith('/latecss/');
    if (path.startsWith('/latefail/') && k > 1) { res.writeHead(403, { 'Content-Type': 'text/html' }); return res.end('<p>no</p>'); }
    return html('no-store', (css ? '<link rel="stylesheet" href="/show.css">' : '') + menu + '<section id="o" ' + (i % 2 ? '' : 'hidden') + '><h1 class="name">Lamp ' + i + '</h1><span class="qty">' + (40 + +i) + '</span></section><div hidden><p class="spec">CLOSED-' + i + '</p></div>' + (css ? '' : '<script src="/show.js"></script>'));
  }
  if (path === '/siblings') return html('no-store', menu + '<style>.pj{display:none}</style><p class="row">Base 1</p><p class="row pj">Extra 2</p><p class="row" hidden>CLOSED-3</p>' + ['A', 'B', 'C'].map((x, i) => '<div class="room"><b>Room ' + x + '</b><span class="rate' + (i === 1 ? ' pj' : '') + '"' + (i === 2 ? ' hidden' : '') + '>' + (i === 2 ? 'CLOSED-C' : 'Rate ' + x) + '</span></div>').join('') + '<script src="/unhide.js"></script>');
  if (path === '/unhide.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("document.querySelectorAll('.pj').forEach(e=>e.classList.toggle('pj',false))"); }
  if (path === '/fewer') return html('no-store', menu + [1, 2, 3, 4, 5].map((i) => '<div class="row"><b>Row ' + i + '</b><span class="old" hidden>CLOSED-' + i + '</span></div>').join('') + '<script src="/drop.js"></script>');
  if (path === '/drop.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("document.querySelectorAll('.row').forEach((e,i)=>{if(i)e.outerHTML=''})"); }
  if (path === '/pager') return html('no-store', menu + '<div id="l"><p class="pg"><b>P1</b><span class="tip" hidden>CLOSED-1</span></p></div><button type="button" id="b">Next</button><script src="/pager.js"></script>');
  if (path === '/pager.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("let k=1;document.getElementById('b').onclick=()=>{fetch('/clicked');if(k<2){k++;document.getElementById('l').innerHTML='<p class=pg><b>P2</b><span class=tip hidden>CLOSED-2</span><i>ok</i></p>'}}"); }
  if (path === '/later') return html('no-store', menu + '<style>.wait{display:none}</style><h1>Rate</h1><b class="wait">EUR 48</b><script src="/later.js"></script>');
  if (path === '/later.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("setTimeout(()=>{document.querySelector('.wait').style.display='inline'},1400)"); }
  // looked at for a late text: it tries to send and then to move on
  if (path === '/restless') return html('no-store', menu + '<style>.wait{display:none}</style><h1>Origin</h1><b class="wait">EUR 51</b><p class="due" hidden>CLOSED-8</p><script src="/restless.js"></script>');
  if (path === '/restless.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("addEventListener('load',()=>{setTimeout(()=>{fetch('/posted',{method:'POST',body:'x'}).catch(()=>{document.querySelector('h1').textContent='Failed'});navigator.sendBeacon('/posted','x')},900);setTimeout(()=>{location.href='/moved'},1200);setTimeout(()=>{document.querySelector('.wait').style.display='inline'},1800)})"); }
  if (path === '/twofields') return html('no-store', menu + '<h1>Catalog</h1><p class="price" hidden>EUR 48</p><button id="b">Next</button><script>document.getElementById("b").onclick=function(){this.remove();document.querySelector(".price").hidden=false;const s=document.createElement("p");s.className="stock";s.textContent="In stock";s.style.display="none";document.querySelector("main").append(s);setTimeout(()=>{s.style.display=""},1200)}</script>');
  if (path === '/sizes') return html('no-store', menu + '<button data-k="S">SizeS</button><button data-k="M">SizeM</button><div id="d"></div><script>document.querySelectorAll("button").forEach(b=>b.onclick=()=>{document.getElementById("d").innerHTML="<b class=n>Size "+b.dataset.k+"</b><i class=s hidden>In stock</i>";setTimeout(()=>{document.querySelector(".s").hidden=false},1000)})</script>');
  // a text shown a moment later inside an open shadow root or a frame of the same origin
  if (path.startsWith('/inshadow/')) return html('no-store', '<h1>Lamp</h1><div id="host"></div><script>const r=document.getElementById("host").attachShadow({mode:"open"});r.innerHTML="<style>.wait{display:none}</style><b class=\\"cost wait\\">EUR ' + path.slice(10) + '</b>";setTimeout(()=>{r.querySelector(".cost").className="cost"},900)</script>');
  if (path.startsWith('/inframe/')) return html('no-store', menu + '<h1>Lamp</h1><iframe srcdoc="&lt;style&gt;.wait{display:none}&lt;/style&gt;&lt;b class=\'cost wait\'&gt;EUR ' + path.slice(9) + '&lt;/b&gt;&lt;script&gt;setTimeout(()=&gt;{document.querySelector(\'.cost\').className=\'cost\'},900)&lt;/script&gt;"></iframe>');
  if (path === '/redrawn') return html('no-store', menu + '<button data-i="0">List1</button><button data-i="1">List2</button><ul id="l"></ul><script>const D=[[["Zeta","CLOSED-1"]],[["Iota","2 pcs"]]];document.querySelectorAll("button").forEach(b=>b.onclick=()=>{document.getElementById("l").innerHTML=D[+b.dataset.i].map(([n,t])=>"<li class=r><b class=n>"+n+"</b><i class=o"+(t.startsWith("CL")?" hidden":"")+">"+t+"</i></li>").join("")})</script>');
  if (path === '/twopages') return html('no-store', menu + '<ul id="l"></ul><button id="s">Next</button><script>const D=[[["Screw",""],["Washer","CLOSED-1"]],[["Screw","Sale"],["Nail",""]]];const m=(g)=>{document.getElementById("l").innerHTML=D[g].map(([n,t])=>"<li class=r><b class=n>"+n+"</b><i class=o"+(t.startsWith("CL")?" hidden":"")+">"+t+"</i></li>").join("")};m(0);document.getElementById("s").onclick=(e)=>{m(1);e.target.remove()}</script>');
  if (path === '/accordion') return html('no-store', menu + [1, 2].map((i) => '<button data-i="' + i + '">Part' + i + '</button><div class="part" hidden><b class="n">Name ' + i + '</b><i class="p" hidden>EUR ' + i + '0</i></div>').join('') + '<script>document.querySelectorAll("button").forEach(b=>b.onclick=()=>{const p=document.querySelectorAll(".part")[b.dataset.i-1];p.hidden=false;setTimeout(()=>{p.querySelector(".p").hidden=false},1000)})</script>');
  if (path === '/mixed') return html('no-store', menu + '<style>.wait{display:none}</style><h1>Lamp</h1><b class="price">EUR 9</b><p class="wait">Free delivery</p><script>const p=document.querySelector(".price");p.textContent="...";fetch("/posted",{method:"POST",body:"{}"}).then(()=>{p.textContent="EUR 8"});setTimeout(()=>{document.querySelector(".wait").style.display="block"},900)</script>');
  if (path === '/asks') return html('no-store', menu + '<div id="app"><p>Loading…</p></div><script>fetch("/posted",{method:"POST",body:"{}"}).then(()=>{document.getElementById("app").innerHTML=[1,2].map(i=>"<div class=it><b class=n>Item "+i+"</b><s class=old hidden>CLOSED-"+i+"</s></div>").join("")})</script>');
  if (path === '/coveredlate') return html('no-store', '<style>.cover ~ *{visibility:hidden}.wait{display:none}</style><div class="cover"></div><h1>Room</h1><b class="wait">EUR 62</b><script>addEventListener("load",()=>{document.querySelector(".cover").className="";setTimeout(()=>{document.querySelector(".wait").style.display="inline"},1400)})</script>');
  if (path === '/panel') return html('no-store', menu + '<h1>Lamp</h1><button id="b">Specs</button><button id="n">Notes</button><p class="wait" hidden>Weight 2 kg</p><script>let t;const w=document.querySelector(".wait"),h=document.querySelector("h1");document.getElementById("b").onclick=()=>{h.textContent="Lamp, specs";t=setTimeout(()=>{w.hidden=false},900)};document.getElementById("n").onclick=()=>{h.textContent="Lamp, notes";clearTimeout(t);w.hidden=true}</script>');
  if (path === '/selfpost') return html('no-store', menu + '<h1>Item</h1><p class="due" hidden>CLOSED-9</p><form id="f" method="post" action="/posted"><input name="a" value="1"></form><script src="/post.js"></script>');
  if (path === '/post.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end("document.getElementById('f').submit()"); }
  if (path === '/busy') { res.writeHead(429, { 'Retry-After': '7' }); return res.end(); }
  if (path === '/slow-away') { setTimeout(() => { res.writeHead(302, { Location: far('/slow-target') }); res.end(); }, 1500); return; }
  return html('public', '<p>Altro ' + (++n) + '</p>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const u = (p) => 'http://127.0.0.1:' + server.address().port + p;
const c = await connect({ CB_MODE: 'launch', CB_ALLOWED_DOMAINS: '127.0.0.1', CB_HUMAN_WAIT: '0', CB_PROFILE_DIR: tmp });
let passed = 0;
let c2 = null;
let c3 = null;
let user = null;
const ok = (v, msg, detail = '') => { assert.ok(v, msg + ' ' + String(detail).slice(0, 400)); console.log('OK  ', msg); passed++; };
const read = (a) => c.call('browse_read', a);
const val = (t) => (String(t).match(/VAL-(\d+)/) || [])[1];
try {
  // no-store: every later read of the address loads it again and shows the current value
  await c.call('browse_open', { url: u('/ns/a') });
  let r = await read({ url: u('/ns/a') });
  ok(count('/ns/a') === 2 && val(r.text) === '2', 'no-store: text read after open loads again', r.text);
  r = await read({ url: u('/ns/a'), mode: 'table' });
  ok(count('/ns/a') === 3 && val(r.text) === '3', 'no-store: table read loads again', r.text);
  r = await read({ url: u('/ns/a'), mode: 'find', query: 'riga uno' });
  ok(count('/ns/a') === 4 && val(r.text) === '4', 'no-store: find loads again', r.text);
  r = await read({ url: u('/ns/a'), js: "return $$('td').map(e=>({v:e.textContent}))" });
  ok(count('/ns/a') === 5 && r.text.includes('VAL-5'), 'no-store: laboratory takes its own copy', r.text);
  r = await read({ url: u('/ns/a') });
  ok(count('/ns/a') === 6 && val(r.text) === '6', 'no-store: a second text read loads again', r.text);
  // public: the open tab and the copies are reused
  await c.call('browse_open', { url: u('/pub/a') });
  r = await read({ url: u('/pub/a') });
  ok(count('/pub/a') === 1 && val(r.text) === '1', 'public: text read reuses the open page', r.text);
  r = await read({ url: u('/pub/a'), mode: 'table' });
  ok(count('/pub/a') === 1 && val(r.text) === '1', 'public: table read reuses it', r.text);
  r = await read({ url: u('/pub/a'), js: "return $$('td').map(e=>({v:e.textContent}))" });
  ok(count('/pub/a') === 1 && r.text.includes('VAL-1'), 'public: laboratory uses the open tab', r.text);
  r = await read({ url: u('/pub/a'), fresh: true });
  ok(count('/pub/a') === 2 && val(r.text) === '2', 'fresh loads the public page again', r.text);
  // as in 0.5.33: a table read after a text read of an address that is not open loads it again (2); later reads reuse
  r = await read({ url: u('/pub/b') });
  r = await read({ url: u('/pub/b'), mode: 'table' });
  r = await read({ url: u('/pub/b'), mode: 'find', query: 'VAL' });
  ok(count('/pub/b') === 2 && val(r.text) === '1', 'public: background copy reused by find (the first text copy, as in 0.5.33)', count('/pub/b') + ' ' + r.text);
  r = await read({ url: u('/pub/b') });
  ok(count('/pub/b') === 2, 'public: background text copy reused', r.text);
  // no-store read twice at the same time: each read loads it (no shared answer), values 1 and 2
  const both = await Promise.all([read({ url: u('/ns/c') }), read({ url: u('/ns/c') })]);
  ok(count('/ns/c') === 2 && both.map((x) => val(x.text)).sort().join() === '1,2', 'no-store: two simultaneous reads load it twice', both.map((x) => x.text.slice(0, 120)).join(' || '));
  // allowed domains: nothing reaches localhost
  r = await read({ url: 'http://localhost:' + server.address().port + '/direct' });
  ok(r.isError && /allowed domains|domini consentiti/.test(r.text) && outside() === 0, 'excluded address: refused, no request', r.text);
  r = await read({ url: u('/away') });
  ok(/allowed domains|domini consentiti/.test(r.text) && outside() === 0, 'redirect to an excluded host: not followed, no request', r.text);
  r = await read({ url: u('/meta'), js: 'return [{t:document.body.innerText.slice(0,80)}]' });
  ok(/allowed domains|domini consentiti/.test(r.text) && outside() === 0 && !/is blocked|è bloccat|chromewebdata|ERR_BLOCKED_BY_CLIENT/i.test(r.text), 'meta refresh to an excluded host: reported, no request', r.text);
  await c.call('browse_open', { url: u('/pop') });
  r = await c.call('browse_do', { steps: [{ click: 'Open far' }, { wait: 300 }] });
  await new Promise((ok2) => setTimeout(ok2, 1200));
  ok(/allowed domains|domini consentiti/.test(r.text) && outside() === 0, 'popup to an excluded host: no request, reported', r.text);
  r = await c.call('browse_view', {});
  ok(r.text.includes(u('/pop')), 'popup to an excluded host: the starting tab stays active', r.text.slice(0, 200));
  // 429 with an empty body: one request, status and Retry-After written by Colibri
  r = await read({ url: u('/busy'), js: 'return [{t:document.title}]' });
  ok(count('/busy') === 1 && /HTTP 429\b/.test(r.text) && /Retry-After: 7 s/.test(r.text), '429 with an empty body: one request, status and Retry-After', r.text);
  ok(outside() === 0, 'no request ever reached the excluded host');
  // without allowed domains (the browser's HTTP cache stays on, as in the benchmark): the same rules
  c2 = await connect({ CB_MODE: 'launch', CB_HUMAN_WAIT: '0', CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-534b-')) });
  await c2.call('browse_open', { url: u('/ns/d') });
  r = await c2.call('browse_read', { url: u('/ns/d') });
  ok(count('/ns/d') === 2 && val(r.text) === '2', 'no allowed domains: no-store read after open loads again', r.text);
  r = await c2.call('browse_read', { url: u('/ns/d'), mode: 'table' });
  ok(count('/ns/d') === 3 && val(r.text) === '3', 'no allowed domains: no-store table read loads again', r.text);
  await c2.call('browse_open', { url: u('/pub/d') });
  r = await c2.call('browse_read', { url: u('/pub/d') });
  ok(count('/pub/d') === 1 && val(r.text) === '1', 'no allowed domains: public read reuses the open page', r.text);
  r = await c2.call('browse_read', { url: u('/pub/d'), mode: 'table' });
  ok(count('/pub/d') === 1, 'no allowed domains: public table read reuses it', r.text);
  // laboratory: a short page covered by a loader until its script runs is read rendered (real values, never the hidden decoy),
  // in a batch too; text(css) never returns an element hidden with the hidden attribute (on it or an ancestor) when no other
  // candidate exists, while attr() still reads it and a visible value is kept whatever the order
  r = await read({ urls: [u('/cover/1'), u('/cover/2')], js: "return {code:text('.code'), c:(document.body.innerText.match(/Code: (\\S+)/)||[])[1]||null}" });
  ok(/REAL-1/.test(r.text) && /REAL-2/.test(r.text) && /COD-1/.test(r.text) && /COD-2/.test(r.text) && !/DECOY/.test(r.text), 'laboratory: a short covered page in a batch gives the real values', r.text);
  r = await read({ url: u('/cover/3'), js: "return {code:text('.code')}", fresh: true });
  ok(/REAL-3/.test(r.text) && !/DECOY/.test(r.text), 'laboratory: a short covered page alone gives the real value', r.text);
  // the same page read without text(css): only the covered-page rule sends it to the rendered copy
  r = await read({ urls: [u('/cover/4'), u('/cover/5')], js: "return {c:(document.body.innerText.match(/Code: (\\S+)/)||[])[1]||null}" });
  ok(/COD-4/.test(r.text) && /COD-5/.test(r.text), 'laboratory: a short covered page read without text(css) gives the real text', r.text);
  r = await read({ url: u('/allhidden/1'), js: "return {a:text('.code'), b:text('.code2'), c:text('.code3'), v:attr('.code','data-v')}" });
  ok(/"a":""/.test(r.text) && /"b":""/.test(r.text) && !/DECOY/.test(r.text), 'laboratory: text() of elements all hidden with hidden is empty', r.text);
  ok(/"c":"REAL-3"/.test(r.text) && /"v":"A-1"/.test(r.text), 'laboratory: a visible value and attr() of a hidden element are kept', r.text);
  // text(css) that matches only hidden text: the page is rendered once and read there; text hidden there too is said, not shown
  r = await read({ url: u('/late/2'), js: "return {name:text('#o .name'), qty:Number(text('#o .qty')), none:text('.missing')}" });
  ok(/"name":"Lamp 2","qty":42,"none":""/.test(r.text) && count('/late/2') === 2 && !/\[(hidden|not )/.test(r.text), 'laboratory: a value shown by a script is read, also inside an object and a sum', r.text);
  r = await read({ urls: [u('/late/1'), u('/late/4'), u('/late/3')], js: "return {qty:Number(text('#o .qty'))}" });
  ok(/41.*44.*43/.test(r.text) && count('/late/1') === 1 && count('/late/4') === 2 && count('/late/3') === 1, 'laboratory: in a batch only the page with hidden text is rendered', r.text);
  r = await read({ url: u('/latecss/2'), js: "return {name:text('#o .name')}" });
  ok(/"name":"Lamp 2"/.test(r.text) && count('/latecss/2') === 2, 'laboratory: a value shown by a style sheet is read, without page scripts', r.text);
  r = await read({ url: u('/late/6'), js: "return {name:text('#o .name'), spec:text('.spec')}" });
  ok(/"name":"Lamp 6","spec":""/.test(r.text) && /^\[hidden: text\("\.spec"\)/m.test(r.text) && !/CLOSED/.test(r.text), 'laboratory: text that stays hidden is empty and named, not shown', r.text);
  r = await read({ url: u('/late/1'), js: "return {spec:text($('.spec'))}" });
  ok(/CLOSED-1/.test(r.text), 'laboratory: text(element) reads a hidden element on purpose', r.text);
  r = await read({ url: u('/latefail/2'), js: "return {name:text('#o .name')}" });
  ok(/"name":""/.test(r.text) && /^\[not verified: .*HTTP 403/m.test(r.text) && !/Lamp 2/.test(r.text) && count('/latefail/2') === 2, 'laboratory: a page that cannot be checked says so', r.text);
  r = await read({ url: u('/siblings'), js: "return {x:text('.row:contains(\"Extra\")'), c:text('.row:contains(\"CLOSED\")'), rates:$$('.room').map(e=>text('.rate',e))}" });
  ok(/"x":"Extra 2","c":"","rates":\["Rate A","Rate B",""\]/.test(r.text) && /^\[hidden: /m.test(r.text) && !/CLOSED-/.test(r.text), 'laboratory: hidden siblings with the same class, and one selector read in every card', r.text);
  r = await read({ url: u('/fewer'), js: "return $$('.row').map(e=>text('b',e)+text('.old',e))" });
  ok(/\["Row 1","Row 2","Row 3","Row 4","Row 5"\]/.test(r.text) && /^\[hidden: /m.test(r.text) && count('/fewer') === 2, 'laboratory: a check that settles nothing leaves the answer as read', r.text);
  r = await read({ url: u('/pager'), js: "return $$('.pg').map(e=>({p:text('b',e),t:text('.tip',e),i:e.querySelector('i').textContent}))", click: 'Next' });
  ok(r.isError && /TypeError/.test(r.text) && count('/clicked') === 0, 'laboratory: a page where the code fails for another reason is an error, not a page left out', r.text);
  r = await read({ url: u('/later'), js: "return {rate:text('.wait')||'none'}" });
  ok(/"rate":"EUR 48"/.test(r.text) && count('/later') === 2 && !/^\[hidden/m.test(r.text), 'laboratory: a text shown a moment after the page has settled is read', r.text);
  r = await read({ url: u('/restless'), js: "return {t:text('h1'),rate:text('.wait'),due:text('.due')}" });
  ok(/"t":"Origin","rate":"EUR 51","due":""/.test(r.text) && count('/posted') === 0 && count('/moved') === 0, 'laboratory: a page looked at for a late text sends nothing and stays at its address', r.text);
  r = await read({ url: u('/coveredlate'), js: "return {t:text('h1'),rate:text('.wait')}" });
  ok(/"t":"Room","rate":"EUR 62"/.test(r.text) && !/^\[/m.test(r.text.split('\n').slice(1).join('\n')), 'laboratory: a text shown a moment after a rendered page was copied is read', r.text);
  await c.call('browse_open', { url: u('/panel') });
  r = await read({ js: "return [text('.wait')].filter(Boolean)", click: 'Specs|Notes' });
  ok(/\["Weight 2 kg"\]/.test(r.text), 'laboratory: a text shown a moment after a click is read', r.text);
  await c.call('browse_open', { url: u('/twofields') });
  r = await read({ js: "return {price:text('.price'),stock:text('.stock')}", click: 'Next' });
  ok(/"price":"EUR 48","stock":"In stock"/.test(r.text), 'laboratory: a second text shown a moment after a click is read too', r.text);
  await c.call('browse_open', { url: u('/accordion') });
  r = await read({ js: "return $$('.part').map(e=>({n:text('.n',e),p:text('.p',e)}))", click: 'Part1|Part2' });
  ok(/\n\[\{"n":"Name 1","p":"EUR 10"\},\{"n":"Name 2","p":"EUR 20"\}\]/.test(r.text), 'laboratory: parts opened one after the other, each with a text shown a moment later, give full rows only', r.text);
  await c.call('browse_open', { url: u('/sizes') });
  r = await read({ js: "return {n:text('.n'),s:text('.s')}", click: 'SizeS|SizeM' });
  ok(/"n":"Size S","s":"In stock"/.test(r.text) && /"n":"Size M","s":"In stock"/.test(r.text), 'laboratory: parts with the same late text are each read', r.text);
  await c.call('browse_open', { url: u('/twopages') });
  r = await read({ js: "return $$('.r').map(e=>({n:text('.n',e),o:text('.o',e)}))", click: 'Next' });
  ok(/\[\{"n":"Screw","o":""\},\{"n":"Washer","o":""\},\{"n":"Screw","o":"Sale"\},\{"n":"Nail","o":""\}\]/.test(r.text) && /^\[hidden: /m.test(r.text) && !/CLOSED/.test(r.text), 'laboratory: rows of other pages never replace a row', r.text);
  await c.call('browse_open', { url: u('/twopages') });
  r = await read({ js: "return $$('.r').map(e=>({n:text('.n',e),o:text('.o',e)})).sort((a,b)=>b.o.localeCompare(a.o))", click: 'Next' });
  ok((r.text.match(/"n":/g) || []).length === 4 && !/CLOSED/.test(r.text), 'laboratory: rows sorted by a text that is hidden in one of them are all kept', r.text);
  r = await read({ url: u('/inshadow/31'), js: "return {t:text('h1'),cost:text('.cost')}" });
  ok(/"t":"Lamp","cost":"EUR 31"/.test(r.text) && !/^\[hidden/m.test(r.text), 'laboratory: a text shown a moment later in a shadow root is read', r.text);
  r = await read({ url: u('/inshadow/32'), js: "return {cost:text('#host .cost')}" });
  ok(/"cost":"EUR 32"/.test(r.text), 'laboratory: a text shown a moment later is read by a selector that enters the shadow root', r.text);
  r = await read({ urls: [u('/inframe/33'), u('/inframe/34')], js: "return {cost:text('.cost')}" });
  ok(/EUR 33/.test(r.text) && /EUR 34/.test(r.text) && !/^\[(hidden|not )/m.test(r.text), 'laboratory: a text shown a moment later in a frame is read, in a batch too', r.text);
  await c.call('browse_open', { url: u('/redrawn') });
  r = await read({ js: "return $$('.r').map(e=>({n:text('.n',e),o:text('.o',e)}))", click: 'List1|List2' });
  ok(/"n":"Zeta","o":""/.test(r.text) && /"n":"Iota","o":"2 pcs"/.test(r.text) && /^\[hidden: text\("\.o"\) in some states/m.test(r.text) && !/CLOSED/.test(r.text), 'laboratory: text that no label shows is empty and named, whatever the label', r.text);
  const before = count('/posted');
  r = await read({ url: u('/asks'), js: "return $$('.it').map(e=>({n:text('.n',e),old:text('.old',e)}))" });
  ok(/"n":"Item 1","old":""/.test(r.text) && /^\[hidden: text\("\.old"\)/m.test(r.text) && !/CLOSED/.test(r.text) && count('/asks') === 2 && count('/posted') - before === 1, 'laboratory: a page that asks for its data with POST is asked once', r.text);
  r = await read({ url: u('/selfpost'), js: "return {t:text('h1'), due:text('.due')}" });
  ok(/"t":"Item","due":""/.test(r.text) && /^\[(hidden|not verified): /m.test(r.text) && count('/posted') - before === 1, 'laboratory: the check of hidden text never submits a form', r.text);
  r = await read({ url: u('/mixed'), js: "return {price:text('.price'),wait:text('.wait')}" });
  ok(/"price":"EUR 9","wait":""/.test(r.text) && /^\[not verified: .*POST/m.test(r.text) && count('/posted') - before === 1, 'laboratory: a page opened only for a check sends nothing, and what was read before stays', r.text);
  // the user's own Chrome (cdp, a throwaway one here): a read that starts during another call and is redirected after that
  // call has ended keeps its domain hook: no request to the excluded host
  const exe = findChrome(process.env.TEST_CHROME);
  if (exe) {
    const dir = mkdtempSync(join(tmpdir(), 'colibri-534-cdp-'));
    user = spawn(exe, ['--remote-debugging-port=0', `--user-data-dir=${dir}`, '--headless=new', '--no-first-run', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
    let run = null;
    for (let k = 0; k < 80 && !run; k++) { await new Promise((ok2) => setTimeout(ok2, 250)); run = await findRunningChrome([dir]); }
    ok(!!run, 'cdp: throwaway Chrome found', dir);
    c3 = await connect({ CB_MODE: 'cdp', CB_CDP_URL: `http://127.0.0.1:${run.port}`, CB_ALLOWED_DOMAINS: '127.0.0.1', CB_HUMAN_WAIT: '0' });
    await c3.call('browse_do', { steps: [{ goto: u('/pub/cdp') }] });
    const other = c3.call('browse_do', { steps: [{ wait: 400 }] });
    await new Promise((ok2) => setTimeout(ok2, 120));
    r = await c3.call('browse_read', { url: u('/slow-away') });
    await other;
    await new Promise((ok2) => setTimeout(ok2, 1500));
    ok(/allowed domains|domini consentiti/.test(r.text) && outside() === 0, 'cdp: a read redirected after another call ended: not followed, no request', r.text);
  } else console.log('SKIP cdp: Chrome not found');
  console.log(`\nv0534: ${passed} checks passed`);
} finally {
  await c.close().catch(() => {});
  await c2?.close().catch(() => {});
  await c3?.close().catch(() => {});
  try { user?.kill(); } catch {}
  server.close();
}
