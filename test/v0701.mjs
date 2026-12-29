// 0.7.0: section() in js, the root of one section of the page. Loopback only.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';
let n = 0; const ok = (c, m, x) => { n++; assert.ok(c, m + (x !== undefined ? '\n' + String(x).slice(0, 700) : '')); };
const li = (...a) => '<ul>' + a.map((x) => '<li>' + x + '</li>').join('') + '</ul>';
const PAGE = '<!doctype html><title>t</title><nav><h2>Fruit</h2>' .replace('<h2>Fruit</h2>', '<h3>Menu</h3>') + li('nav') + '</nav><main>' +
  '<h1>Shop</h1>' + li('intro') +
  '<h2 id="fruit">Fruit<a class="headerlink" href="#fruit">¶</a></h2>' + li('apple', 'pear') + '<h3>Dried</h3>' + li('fig') + '<div class="wrap"><p>note</p></div>' +
  '<div class="hdr"><h2>“Root” Vegetables <a href="#x" class="anchor"><span class="sr-only">Link to this heading</span>#</a></h2></div><div class="body">' + li('carrot') + '</div>' +
  '<section><h2>Same</h2>' + li('one') + '</section><section id="s2"><h2 id="same2">Same</h2>' + li('two') + '</section>' +
  '<div role="heading" aria-level="2">Aria part</div>' + li('aria') +
  '<h2 hidden>Fruit</h2><h2>Last one</h2><table><tr><th>K</th><th>V</th></tr><tr><td>a</td><td>1</td></tr></table>' + li('end') +
  '</main><footer>' + li('foot') + '</footer>';
const AD = '<!doctype html><title>t</title><main><h2 id="res">Results</h2>' + li('r1', 'r2') + '<aside><h2>Newsletter</h2><p>x</p></aside>' + li('r3', 'r4') + '<div id="late">text</div><h2>Notes</h2>' + li('n1') +
  '<a id="anchor"></a><h2>Anchored</h2>' + li('k1') + '<section id="wrap"><h2>Wrapped</h2>' + li('w1') + '</section>' + li('outside') + '</main>';
const APART = '<!doctype html><title>t</title><main><h2>Results</h2>' + li('r1') + '<aside class="note"><p>note</p>' + li('n0') + '</aside>' + li('r2') + '<aside><h2>Related</h2>' + li('rel') + '</aside><nav>' + li('menu') + '</nav>' + li('r3') + '<h2>Reviews</h2>' + li('v1') +
  '<div id="prices"><h3>Monthly</h3>' + li('m1') + '<h3>Yearly</h3>' + li('y1') + '</div><div id="faq"><p>before</p><h3>Q</h3>' + li('q1') + '</div><h2>Glued</h2><div style="display:none"><p>popup</p></div><h2>$5</h2>' + li('g') + '</main><aside><h3>Popular</h3>' + li('p1') + '</aside><aside><h3>New</h3>' + li('w1') + '</aside><footer><h2>Products</h2>' + li('f1') + '<h2>Help</h2>' + li('f2') + '</footer>';
const web = createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(q.url === '/post' ? '<!doctype html><title>t</title><article><h2>Post</h2>' + li('one') + '<footer>' + li('ann') + '</footer></article><footer>' + li('pagefoot') + '</footer>' : q.url === '/ad' ? AD : q.url === '/apart' ? APART : PAGE); });
await new Promise((r) => web.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + web.address().port + '/';
const c = await connect({ CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-701-')), CB_READ_LANG: 'en', CB_AUTO_CHROME: 'false', CB_CDP_URL: 'http://127.0.0.1:9' });
const js = async (code) => { const r = await c.call('browse_read', { url, js: code }); let v; try { v = JSON.parse(r.text.slice(r.text.indexOf(']\n') + 2).split('\n')[0]); } catch { /* not JSON */ } return { ...r, v }; };
const items = async (code) => (await js(code)).v?.join();
try {
  const L = (a) => 'return $$("li",section(' + a + ')).map(e=>text(e))';
  ok(await items(L('"Fruit"')) === 'apple,pear,fig', 'until the next heading of the same level, subsections included', await items(L('"Fruit"')));
  ok(await items(L('"fruit ¶"')) === 'apple,pear,fig', 'case and marks do not count');
  ok(await items(L('"#fruit"')) === 'apple,pear,fig', '#id');
  ok(await items(L('$("#fruit")')) === 'apple,pear,fig', 'a heading element');
  ok(await items(L('"Dried"')) === 'fig', 'a subsection stops at a higher heading');
  ok(await items(L("'\"Root\" Vegetables'")) === 'carrot', 'curly quotes, a link inside the heading, a heading in its own box');
  ok(await items(L('"“Root” Vegetables"')) === 'carrot', 'the same quotes as on the page');
  ok(await items(L('"Aria part"')) === 'aria', 'role=heading');
  ok(await items(L('"Last one"')) === 'end', 'the last section stops at the end of main: no footer');
  ok(await items(L('"#same2"')) === 'two' && await items(L('"Same",$("#s2")')) === 'two', 'twin headings: by id or by root');
  let r = await js(L('"Same"')); ok(r.isError && /2 headings/.test(r.text) && /h2#same2/.test(r.text), 'twin headings are never guessed', r.text);
  r = await js(L('"Frui"')); ok(r.isError && /no such heading/.test(r.text) && /"Fruit"/.test(r.text) && /"Dried"/.test(r.text), 'a missing heading lists the others', r.text);
  r = await js('const s=section("Fruit");return {t:s.title,n:s.querySelectorAll("li").length,one:text("li",s),p:text(".wrap p",s),none:text("li.x",s),kids:s.children.length}');
  ok(JSON.stringify(r.v) === '{"t":"Fruit","n":3,"one":"apple","p":"note","none":"","kids":4}', 'as a root of text, $ and children', r.text);
  r = await js('return table("table",section("Last one"))'); ok(JSON.stringify(r.v) === '[{"K":"a","V":"1"}]', 'as a root of table', r.text);
  r = await js('return {a:section("Dried")}'); ok(r.v?.a === 'fig note', 'returned as it is: its text', r.text);
  r = await js('const section=3;return [section]'); ok(r.v?.[0] === 3, 'a variable with the same name still works', r.text);
  r = await js('return section()'); ok(r.isError && /heading text/.test(r.text), 'wrong argument explained', r.text);
  const ad = async (code) => { const q = await c.call('browse_read', { url: url + 'ad', js: code }); let v; try { v = JSON.parse(q.text.slice(q.text.indexOf(']\n') + 2).split('\n')[0]); } catch { /* error */ } return { ...q, v }; };
  r = await ad(L('"Results"')); ok(r.v?.join() === 'r1,r2,r3,r4', 'a heading in an aside does not end the section', r.text);
  r = await ad(L('"Newsletter"')); ok(!r.isError && !r.v?.includes('n1'), 'the section of the aside itself', r.text);
  r = await ad(L('"#late"')); ok(r.isError && /no such heading/.test(r.text), '#id of a plain block is refused', r.text);
  r = await ad(L('"#anchor"')); ok(r.v?.join() === 'k1', 'an empty anchor right before its heading', r.text);
  r = await ad(L('"#wrap"')); ok(r.v?.join() === 'w1', 'the #id of a block: only that block', r.text);
  r = await ad('return $$(":scope > ul",section("Notes")).length'); ok(r.isError && /:scope/.test(r.text), ':scope is refused, not empty', r.text);
  r = await js('return table(section("Last one"))'); ok(JSON.stringify(r.v) === '[{"K":"a","V":"1"}]', 'table(section)', r.text);
  r = await js('return $$("li",section("Dried","main")).length'); ok(r.isError && /must be an element/.test(r.text), 'a root given as text is explained', r.text);
  const ap = async (code) => { const q = await c.call('browse_read', { url: url + 'apart', js: code }); let v; try { v = JSON.parse(q.text.slice(q.text.indexOf(']\n') + 2).split('\n')[0]); } catch { /* error */ } return { ...q, v }; };
  r = await ap(L('"Results"')); ok(r.v?.join() === 'r1,n0,r2,menu,r3', 'a note and a list in a nav stay, a block with its own title does not', r.text); ok(/leaves out the separate block "Related"/.test(r.text), 'and it is said', r.text);
  for (const [h, x] of [['Related', 'rel'], ['Popular', 'p1'], ['New', 'w1'], ['Products', 'f1'], ['Help', 'f2'], ['Monthly', 'm1']]) { r = await ap(L(JSON.stringify(h))); ok(r.v?.join() === x, 'section ' + h, r.text); }
  r = await ap('return $$("li",section("Glued")).length'); ok(/is empty: the next heading "\$5"/.test(r.text), 'an empty section is said', r.text);
  r = await ap(L('"Monthly"')); ok(!/leaves out|is empty/.test(r.text), 'no note when nothing is left out', r.text);
  r = await c.call('browse_read', { url: url + 'post', js: L('"Post"') }); ok(/"ann"/.test(r.text) && !/pagefoot/.test(r.text), 'the footer of an article stays, the one of the page does not', r.text);
  r = await ap('return $$("li",section("Q")).length+$$("li.zzz",section("Q")).length'); ok(!/has none/.test(r.text), 'no note when found, or absent from the whole page', r.text);
  r = await ap('return $$("footer li",section("Reviews")).length'); ok(/has none of the 2 "footer li" of the page: it ends at the next heading "Glued"/.test(r.text), 'what is searched lies after the section: said', r.text);
  for (const id of ['#prices', '#faq']) { r = await ap(L(JSON.stringify(id))); ok(r.isError && /more than one section/.test(r.text), id + ' is a block: said', r.text); }
} finally { await c.close(); web.close(); }
console.log('v0701: ' + n + '/' + n);
process.exit(0);
