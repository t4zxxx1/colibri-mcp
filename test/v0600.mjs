// 0.6.0: faster paging without losing a row, and fewer wasted calls. Loopback only, local pages written for this test.
// Speed: paging clicks, labels that change nothing, pictures that wait for a lazy load, closed <details>.
// Traps: pages drawn in two steps, slow pages, twin rows, rows that stay, no-store, forms filled in before a read.
// Calls: next on a button, labels that differ by a symbol, swapped helper arguments, urls without js, extra parameters.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { connect } from './mcp-client.mjs';

// The time limits are set on a desktop computer. A shared CI machine gets twice the time; what is read must be the same.
const SLOW = process.env.CI ? 2 : 1;

const tmp = mkdtempSync(join(tmpdir(), 'colibri-600-'));
const hits = [];
const sent = [];
const count = (p) => hits.filter((x) => x === p).length;
const ITEMS = Array.from({ length: 24 }, (_, i) => ['Bolt ' + (i + 1), 'EUR ' + (i + 1)]);
const chunk = (l, n) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));
const row = "const row=([n,p])=>'<li class=r><b class=n>'+n+'</b> <i class=p>'+p+'</i></li>';";
// a list whose pages are replaced by numbered buttons and a next button; the current number stays enabled, as many pagers do
const numbered = (pages, { next = 'Next', delay = '()=>120', draw = 'l.innerHTML=D[g].map(row).join("")' } = {}) =>
  '<ul id="l"></ul><p id="nav">' + pages.map((_, i) => '<button data-i="' + i + '">' + (i + 1) + '</button>').join('') + (next ? '<button id="nx">' + next + '</button>' : '') + '</p><script>const D=' + JSON.stringify(pages) + ';' + row +
  'const l=document.getElementById("l"),nx=document.getElementById("nx");let g=0;const mark=()=>document.querySelectorAll("[data-i]").forEach((b,i)=>b.classList.toggle("active",i===g));' +
  'const show=()=>{' + draw + ';mark();if(nx)nx.disabled=g===D.length-1};show();const delay=' + delay + ';' +
  'document.getElementById("nav").onclick=(e)=>{const b=e.target;if(b.localName!=="button")return;const t=b===nx?g+1:+b.dataset.i;if(t===g)return;setTimeout(()=>{g=t;show()},delay(t))}</script>';
const RICH = '<h1>Oak table</h1><p class="price">EUR 90</p>' + [1, 2, 3, 4].map((i) => '<article class="rel"><h3>Related ' + i + '</h3><span>EUR ' + i + '0</span></article>').join('');
const LATE = '<div id="s"></div><script>setTimeout(()=>{document.getElementById("s").innerHTML="<b class=stock>49 left</b>"},300)</script>';
const TABS = (mark, li) => '<h1>Plans</h1>' + (li ? '<ul>' : '<p>') + [1, 2, 3].map((i) => (li ? '<li' + (i === 1 ? ' class="active"' : '') + '>' : '') + '<button data-i="' + i + '"' + (i === 1 ? ' ' + mark : '') + '>Tab' + i + '</button>' + (li ? '</li>' : '')).join('') + (li ? '</ul>' : '</p>') +
  '<p class="st">Choose</p><p class="pz"></p><script>document.querySelectorAll("[data-i]").forEach(b=>b.onclick=()=>setTimeout(()=>{document.querySelector(".st").textContent="Plan "+b.dataset.i;document.querySelector(".pz").textContent="EUR "+b.dataset.i+"0"},2000))</script>';
const PAGES = {
  '/numbers': () => numbered(chunk(ITEMS, 3)),
  '/arrow': () => numbered(chunk(ITEMS.slice(0, 9), 3), { next: 'Next ›' }),
  '/only-arrow': () => numbered(chunk(ITEMS.slice(0, 9), 3), { next: '›' }),
  '/older': () => numbered(chunk(ITEMS.slice(0, 9), 3), { next: 'Older entries' }),
  '/two-words': () => numbered(chunk(ITEMS.slice(0, 9), 3), { next: 'Next page' }).replace('</p><script>', '<button>Older posts</button></p><script>'),
  // answers after 2 s, without any request: the wait learned from the first click must not cut it
  '/slow': () => numbered(chunk(ITEMS.slice(0, 9), 3), { delay: '()=>2000' }),
  // the first pages are drawn at one stroke, the fourth and the fifth in two: the rest of the rows comes 90 ms later
  '/two-strokes': () => numbered(chunk(ITEMS, 4), { draw: 'if(g<3)l.innerHTML=D[g].map(row).join("");else{l.innerHTML=D[g].slice(0,1).map(row).join("");setTimeout(()=>{l.innerHTML=D[g].map(row).join("")},90)}' }),
  // the same number of rows at once, the prices a moment later, and only from the fourth page on
  '/late-prices': () => numbered(chunk(ITEMS, 4), { draw: 'l.innerHTML=D[g].map(([n,p])=>row([n,g<3?p:""])).join("");if(g>2)setTimeout(()=>{l.innerHTML=D[g].map(row).join("")},90)' }),
  // from the fourth page on the rows are first those of another page, corrected 40 ms later (same count, no gap)
  '/corrected': () => numbered(chunk(ITEMS, 4), { draw: 'l.innerHTML=D[g<3?g:0].map(row).join("");if(g>2){const k=g;setTimeout(()=>{l.innerHTML=D[k].map(row).join("")},40)}' }),
  // one page in the middle is slow, without any request
  '/uneven': () => numbered(chunk(ITEMS.slice(0, 18), 3), { delay: 't=>t===4?2600:60' }),
  // buttons that are not pagers: each click sends something and changes the page
  '/act': (q) => { const label = decodeURIComponent(q || ''); return '<ul><li class=r><b class=n>A</b><i class=p>1</i></li></ul><p id="o">0</p><button id="x">' + label + '</button><script>let k=0;document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"});document.getElementById("o").textContent="done "+(++k)}</script>'; },
  // a "Next ›" beside page numbers that only sends: one click at most
  '/fake': () => '<ul><li class=r><b class=n>A</b><i class=p>1</i></li></ul><p id="o">0</p><p><button>1</button><button>2</button><button id="x">Next ›</button></p><script>let k=0;document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"});document.getElementById("o").textContent="done "+(++k)}</script>',
  // a procedure and a poll built like a pager, with consecutive numbers: every click saves something
  '/steps': () => '<ul><li class=r><b class=n>A</b><i class=p>1</i></li></ul><h2 id="o">Step 1</h2><p><button>1</button><button>2</button><button>3</button><button id="x">Next ›</button></p><script>let k=1;document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"});document.getElementById("o").textContent="Step "+(++k)}</script>',
  '/poll': () => '<ul><li class=r><b class=n>A</b><i class=p>1</i></li></ul><p id="o">Your vote</p><p>' + [1, 2, 3, 4, 5].map((i) => '<button>' + i + '</button>').join('') + '<button id="x">Older entries</button></p><script>let k=0;document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"});document.getElementById("o").textContent="Votes "+(++k)}</script>',
  // three tabs, the first already marked as current; each fills in 2 s after its click, without any request
  '/tabs-class': () => TABS('class="active"'),
  '/tabs-aria': () => TABS('aria-selected="true" role="tab"'),
  '/tabs-li': () => TABS('', true),
  // the price is drawn 300 ms after the load, or never; the rest is static
  '/late1': () => RICH + LATE, '/late2': () => RICH + LATE, '/late3': () => RICH + LATE,
  // drawn by a timer after the load, without a request: the open tab shows it, a page read again needs the same time
  '/timer': () => '<h1 class="n">Lamp</h1><p class="st">Stock 1</p><div id="box"></div><script>setTimeout(()=>{document.getElementById("box").innerHTML="<b class=pz>EUR 12</b>"},700)</script>',
  '/timer2': () => PAGES['/timer'](),
  // the price is asked for with a click: something changes at once, the price comes 800 ms later
  '/ask': () => '<h1 class="n">Lamp</h1><p class="st">Stock 1</p><button id="x">Show price</button><div id="box"></div><script>document.getElementById("x").onclick=()=>{document.querySelector(".st").textContent="Asked";setTimeout(()=>{document.getElementById("box").innerHTML="<b class=pz>EUR 12</b>"},800)}</script>',
  '/timer6': () => PAGES['/timer']().replace('},700)', '},6000)'),
  '/timer-row': () => RICH + '<ul id="l"><li class=r><b class=n>A</b><i class=p>1</i></li><li class=r><b class=n>B</b><i class=p>2</i></li></ul><script>setTimeout(()=>{document.getElementById("l").insertAdjacentHTML("beforeend","<li class=r><b class=n>C</b><i class=p>3</i></li>")},700)</script>',
  '/timer-links': () => RICH + '<ul id="l"><li><a class=d href="/doc1">One</a></li></ul><script>setTimeout(()=>{document.getElementById("l").insertAdjacentHTML("beforeend","<li><a class=d href=/doc2>Two</a></li>")},700)</script>',
  '/provisional': () => '<h1 class="n">Lamp</h1><p class="pz">EUR 0</p><script>setTimeout(()=>{document.querySelector(".pz").textContent="EUR 12"},700)</script>',
  // what changes is not a text of its own: an address, an attribute, the options of a list, the end of a long text
  '/timer-attr': () => '<h1 class="n">Manual</h1><p><a class="f" href="#">Download</a> <img class="i" alt=""></p><select class="o"><option>Choose</option></select><script>setTimeout(()=>{document.querySelector(".f").href="/doc2";document.querySelector(".i").alt="Red lamp";document.querySelector(".o").insertAdjacentHTML("beforeend","<option>Blue</option>")},1500)</script>',
  '/timer-long': () => '<h1 class="n">Lamp</h1><p class="pz">' + 'A table lamp of painted metal with a shade that turns and a heavy foot. '.repeat(3) + 'Price: being updated</p><script>setTimeout(()=>{const e=document.querySelector(".pz");e.textContent=e.textContent.replace("being updated","EUR 12")},1500)</script>',
  '/timer-big': () => '<h1 class="n">Log</h1><div>' + '<i>x</i>'.repeat(21000) + '</div><p class="pz"></p><script>setTimeout(()=>{document.querySelector(".pz").textContent="EUR 12"},1500)</script>',
  // the timer asks the site for the price: with a GET, or with a POST, which a page read again does not send
  '/timer-get': () => '<h1 class="n">Lamp</h1><p class="pz"></p><script>setTimeout(()=>fetch("/rows?0").then(r=>r.json()).then(()=>{document.querySelector(".pz").textContent="EUR 12"}),900)</script>',
  '/timer-post': () => '<h1 class="n">Lamp</h1><p class="pz"></p><script>setTimeout(()=>fetch("/sent",{method:"POST",body:"x"}).then(()=>{document.querySelector(".pz").textContent="EUR 12"}),900)</script>',
  '/clock': () => '<h1 class="n">Lamp</h1><p class="pz">EUR 12</p><p class="c">0</p><script>let k=0;setInterval(()=>{document.querySelector(".c").textContent=++k},400)</script>',
  // every request gets another number
  '/visit': () => '<h1 class="n">Lamp</h1><p class="v">Visit ' + count('/visit') + '</p>',
  // the second request of this page is refused
  '/refused': () => RICH + LATE, '/refused2': () => RICH + LATE,
  '/opens': () => '<h1>Manual</h1><details><summary>More</summary><p class="ex">EUR 14</p></details><script>setTimeout(()=>{document.querySelector("details").open=true},900)</script>',
  // the price of every page is shown 900 ms after its click, already in the page but hidden until then
  '/late-shown': () => numbered(chunk(ITEMS.slice(0, 12), 3), { draw: 'l.innerHTML=D[g].map(row).join("");l.querySelectorAll(".p").forEach(e=>{e.hidden=true});setTimeout(()=>l.querySelectorAll(".p").forEach(e=>{e.hidden=false}),900)' }),
  // three labels, each with a text of its own shown a moment later
  '/sizes': () => '<button data-k="S">SizeS</button><button data-k="M">SizeM</button><button data-k="L">SizeL</button><div id="d"></div><script>document.querySelectorAll("button").forEach(b=>b.onclick=()=>{const k=b.dataset.k;document.getElementById("d").innerHTML="<b class=st>Size "+k+"</b><i class=pz hidden>EUR "+k+"</i>";setTimeout(()=>{document.querySelector(".pz").hidden=false},800)})</script>',
  // each item is a wrapper with a card inside, both taken by one selector; one page has two equal products
  '/nested': () => numbered([[['Nut', 'EUR 1'], ['Pin', 'EUR 2']], [['Cap', 'EUR 3'], ['Cap', 'EUR 3']], [['Rod', 'EUR 4'], ['Hub', 'EUR 5']]], { draw: 'l.innerHTML=D[g].map(([n,p])=>"<li class=wrap><div class=card><b class=n>"+n+"</b><i class=p>"+p+"</i></div></li>").join("")' }),
  // a frame of the same origin whose text changes by itself: not the effect of a click
  '/ticker': () => numbered(chunk(ITEMS.slice(0, 6), 3)) + '<iframe id="ad"></iframe><script>setInterval(()=>{document.getElementById("ad").contentDocument.body.textContent="ad "+Date.now()},70)</script>',
  // equal rows that are different items: every one twice, or three times
  '/pairs': () => numbered(['AABB', 'CC', 'DDEE'].map((x) => [...x].map((k) => ['Art ' + k, 'EUR 1']))),
  '/triples': () => numbered(['AAA', 'BBB', 'CCC'].map((x) => [...x].map((k) => ['Art ' + k, 'EUR 1']))),
  '/pairs-nested': () => numbered(['AABB', 'CC', 'DDEE'].map((x) => [...x].map((k) => ['Art ' + k, 'EUR 1'])), { draw: 'l.innerHTML=D[g].map(([n,p])=>"<li class=wrap><div class=card><b class=n>"+n+"</b><i class=p>"+p+"</i></div></li>").join("")' }),
  // a pager that asks for its rows with POST, and a procedure whose button saves
  '/post-pager': () => '<ul id="l"></ul><button id="nx">Next</button><script>' + row + 'let g=0;const l=document.getElementById("l"),nx=document.getElementById("nx");const go=async()=>{const r=await fetch("/rows?"+g,{method:"POST",body:"x"});const d=await r.json();l.innerHTML=d.map(row).join("");nx.disabled=g===3};go();nx.onclick=()=>{g++;go()}</script>',
  // a pager with rows of its own that reports every click with a fetch POST to the same site
  '/counted': () => numbered(chunk(ITEMS.slice(0, 12), 3)).replace('setTimeout(()=>{g=t;show()}', 'fetch("/sent",{method:"POST",body:"x"});setTimeout(()=>{g=t;show()}'),
  // pagers that send a POST for each page, in the shapes a list can have: four pages of three items
  '/sends': (q) => {
    const shape = q.split('&')[0], each = {
      links: '`<div class="grid">${d.map(([n,p])=>`<a class="r" href="/x"><div class="i"><h3 class="n">${n}</h3><p class="p">${p}</p></div></a>`).join("")}</div>`',
      pictures: '`<div class="grid">${d.map(([n,p])=>`<div class="r"><img class="n" alt="${n}" width="9" height="9"></div>`).join("")}</div>`',
      quantity: '`<div>${d.map(([n,p])=>`<div class="r"><b class="n">${n}</b> <i class="p">${p}</i> <label>Qty <input type="number" value="1"></label><button>Add</button></div>`).join("")}</div>`',
      size: '`<div>${d.map(([n,p])=>`<div class="r"><b class="n">${n}</b> <select><option>S</option><option>M</option></select></div>`).join("")}</div>`',
      colour: '`<div>${d.map(([n,p])=>`<div class="r"><b class="n">${n}</b> <label><input type="radio" name="c-${n}">Red</label><label><input type="radio" name="c-${n}">Blue</label></div>`).join("")}</div>`',
      ticks: '`<table>${d.map(([n,p])=>`<tr class="r"><td><input type="checkbox"></td><td class="n">${n}</td></tr>`).join("")}</table>`',
      frame: null, shadow: null, table: null, one: '`<div class="r"><b class="n">${d[0][0]}</b></div>`' }[shape];
    const draw = shape === 'shadow' ? 'const h=document.createElement("x-list");h.attachShadow({mode:"open"}).innerHTML="<ul>"+d.map(row).join("")+"</ul>";b.replaceChildren(h)'
      : shape === 'frame' ? 'let f=b.querySelector("iframe");if(!f){f=document.createElement("iframe");b.append(f)}f.contentDocument.body.innerHTML="<ul>"+d.map(row).join("")+"</ul>"'
      : shape === 'table' ? 'if(!g)b.innerHTML="<table>"+Array.from({length:600},(_,i)=>"<tr>"+"<td>x"+i+"</td>".repeat(1)+"<td>a</td>".repeat(7)+"</tr>").join("")+"</table>";b.querySelector("tbody").insertAdjacentHTML("beforeend",d.map(([n,p])=>"<tr class=r><td class=n>"+n+"</td><td class=p>"+p+"</td></tr>").join(""))'
      : 'b.innerHTML=' + each;
    const body = shape === 'one' ? 'JSON.stringify({query:"query List($p:Int){items(page:$p){name}}"})' : '"x"';
    return '<div id="b"></div><p id="s">Page 1</p><button id="nx">Next</button><script>' + row + 'const D=' + JSON.stringify(chunk(ITEMS.slice(0, 12), 3)) + ';let g=0;const b=document.getElementById("b"),nx=document.getElementById("nx");const show=()=>{const d=D[g];' + draw + ';document.getElementById("s").textContent="Page "+(g+1);nx.disabled=g===3};show();nx.onclick=()=>{fetch("/sent",{method:"POST",body:' + body + '});setTimeout(()=>{g++;show()},90)}</script>';
  },
  // actions that change something in a list of the page, and are no pagers
  '/acts': (q) => {
    const [html, step] = { cart: ['<ul id="l"><li class=r><b class=n>Pen</b> <i class=p>1 pc</i></li><li class=r><b class=n>Cup</b> <i class=p>1 pc</i></li></ul>', 'l.firstElementChild.querySelector(".p").textContent=k+" pcs"'],
      summary: ['<ol id="l"><li>Personal data: done</li></ol>', 'l.insertAdjacentHTML("beforeend","<li>Step "+k+": done</li>")'],
      vote: ['<ul id="l"><li>Yes: 10</li><li>No: 5</li></ul>', 'l.firstElementChild.textContent="Yes: "+(10+k)'],
      quiz: ['<ul id="l"></ul>', 'l.innerHTML=[1,2,3].map(i=>"<li><label><input type=radio name=q> Answer "+k+"."+i+"</label></li>").join("")'],
      answers: ['<ul id="l"></ul>', 'l.innerHTML=[1,2,3].map(i=>"<li><input type=radio name=q> Answer "+k+"."+i+"</li>").join("")'],
      fields: ['<div id="l"></div>', 'l.innerHTML=[1,2,3].map(i=>"<div class=field><label>Question "+k+"."+i+"</label><input></div>").join("")'],
      choices: ['<div id="l"></div>', 'l.innerHTML=[1,2,3].map(i=>"<div class=field><label>Choice "+k+"."+i+" <select><option>Yes "+k+"</option><option>No</option></select></label></div>").join("")'],
      mutation: ['<ul id="l"><li>One</li></ul>', 'l.title=k'] }[q.split('&')[0]];
    const body = q.startsWith('mutation') ? 'JSON.stringify({query:"fragment F on Step{id} mutation Next{advance{...F}}"})' : '"x"';
    return html + '<h2 id="o">Step 1</h2><button id="x">Avanti</button><script>let k=1;const l=document.getElementById("l");document.getElementById("x").onclick=()=>{if(k>7)return;k++;fetch("/sent",{method:"POST",body:' + body + '});setTimeout(()=>{' + step + ';document.getElementById("o").textContent="Step "+k},90)}</script>';
  },
  '/order': () => '<ul><li class=r><b class=n>Chair</b><i class=p>EUR 30</i></li></ul><h2 id="o">Step 1</h2><button id="x">Avanti</button><script>let k=1;document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"});document.getElementById("o").textContent="Step "+(++k)}</script>',
  // links in the tab: a real pager, and a link that goes nowhere
  '/links1': () => '<ul><li class=r><b class=n>L1</b><i class=p>1</i></li></ul><a href="/links2">Next</a>',
  '/links2': () => '<ul><li class=r><b class=n>L2</b><i class=p>2</i></li></ul><a href="/links3">Next</a>',
  '/links3': () => '<ul><li class=r><b class=n>L3</b><i class=p>3</i></li></ul>',
  '/nolink': () => '<ul><li class=r><b class=n>L1</b><i class=p>1</i></li></ul><a href="#" id="x">Next</a><script>document.getElementById("x").onclick=()=>{fetch("/sent",{method:"POST",body:"x"})}</script>',
  // corrected 110 ms after it was drawn: later than the copy, sooner than the 150 ms of the check
  '/corrected-late': () => numbered(chunk(ITEMS, 4), { draw: 'l.innerHTML=D[g<3?g:0].map(row).join("");if(g>2){const k=g;setTimeout(()=>{l.innerHTML=D[k].map(row).join("")},110)}' }),
  '/later1': () => RICH + LATE.replace('},300)', '},900)'), '/later2': () => RICH + LATE.replace('},300)', '},900)'),
  // a price drawn by a script and corrected 700 ms later
  '/revised1': () => RICH + '<div id="s"></div><script>const w=(t)=>{document.getElementById("s").innerHTML="<b class=stock>"+t+"</b>"};setTimeout(()=>w("10 left"),200);setTimeout(()=>w("12 left"),900)</script>',
  '/revised2': () => RICH + '<div id="s"></div><script>const w=(t)=>{document.getElementById("s").innerHTML="<b class=stock>"+t+"</b>"};setTimeout(()=>w("10 left"),200);setTimeout(()=>w("12 left"),900)</script>',
  // five labels: the first two fill in at one stroke, the others show an old price for 110 ms
  '/old-price': () => [1, 2, 3, 4, 5].map((i) => '<button data-i="' + i + '">Tab' + i + '</button>').join('') + '<p class="st">Choose</p><p class="pz"></p><script>document.querySelectorAll("[data-i]").forEach(b=>b.onclick=()=>setTimeout(()=>{const i=+b.dataset.i,z=document.querySelector(".pz");document.querySelector(".st").textContent="Plan "+i;z.textContent="EUR "+(i<3?i+"0":"99");if(i>2)setTimeout(()=>{z.textContent="EUR "+i+"0"},110)},60))</script>',
  // the first two clicks give clean pages; from the fourth page on every row shows an old price for 110 ms: as many rows, no empty text, no request
  '/old-rows': () => numbered(chunk(ITEMS, 4), { draw: 'l.innerHTML=D[g].map(([n,p])=>row([n,g<3?p:"EUR 999"])).join("");if(g>2){const k=g;setTimeout(()=>{l.innerHTML=D[k].map(row).join("")},110)}' }),
  '/revised3': () => PAGES['/revised1'](),
  '/revised4': () => PAGES['/revised1'](),
  '/revised5': () => PAGES['/revised1'](),
  '/twins': () => numbered([[['Nut', 'EUR 1'], ['Nut', 'EUR 1'], ['Pin', 'EUR 2']], [['Cap', 'EUR 3'], ['Rod', 'EUR 4'], ['Hub', 'EUR 5']], [['Hub', 'EUR 5'], ['Key', 'EUR 6'], ['Nut', 'EUR 1']], [['Cam', 'EUR 7'], ['Jig', 'EUR 8'], ['Lug', 'EUR 9']]]),
  // a row that stays on every page, and a list that grows
  '/stays': () => numbered(chunk(ITEMS.slice(0, 12), 3), { draw: 'l.innerHTML=[["Offer","EUR 0"],...D[g]].map(row).join("")' }),
  '/grows': () => numbered(chunk(ITEMS.slice(0, 12), 3), { next: 'Load more', draw: 'l.innerHTML=D.slice(0,g+1).flat().map(row).join("")' }).replace(/<button data-i="\d+">\d+<\/button>/g, ''),
  '/search': () => '<input id="q" aria-label="Word"><button id="go" type="button">Find</button>' + numbered(chunk(ITEMS, 3)).replace('let g=0;', 'let g=0;const ALL=D.flat();document.getElementById("go").onclick=()=>{const w=document.getElementById("q").value;const f=ALL.filter(([n])=>n.endsWith(w));D.length=0;for(let i=0;i<f.length;i+=2)D.push(f.slice(i,i+2));g=0;show()};'),
  '/lazy': () => '<h1>Oak table</h1><p class="price">EUR 90</p>' + '<img class="loader-spinner lazy" width="220" height="220" data-src="/missing.png" src="/missing.png" alt="">' + '<script>document.querySelector(".price").title="ready"</script>',
  '/spinner': () => '<h1>Oak table</h1><p class="price">EUR 1</p><img class="spinner" width="32" height="32" src="/missing.png" alt=""><script>setTimeout(()=>{document.querySelector(".price").textContent="EUR 91";document.querySelector(".spinner").style.display="none"},1500)</script>',
  '/closed': () => '<h1>Manual</h1><p class="sum">Short</p><details><summary>Example</summary><pre class="ex">CLOSED-1</pre></details><script>document.title="ok"</script>',
  '/plain': () => '<h1>Report</h1><p>Nothing to page here.</p><button>Print</button><script>document.title="ok"</script>',
  // a rich static page whose stock is drawn by a script; with ?none nothing draws it
  '/drawn': () => RICH + '<div id="s"></div><script>document.getElementById("s").innerHTML="<b class=stock>7 left</b>"</script>',
  '/drawn2': () => RICH + '<div id="s"></div><script>document.getElementById("s").innerHTML="<b class=stock>9 left</b>"</script>',
  '/undrawn': () => RICH + '<script>document.title="ok"</script>',
  '/undrawn2': () => RICH + '<script>document.title="ok"</script>',
  '/partly': () => RICH + '<b class="stock">3 left</b><script>document.title="ok"</script>',
  '/framed': () => RICH + '<iframe src="/inner"></iframe>',
  '/framed2': () => RICH + '<iframe src="/inner"></iframe>',
  '/inner': () => '<b class="stock">5 left</b>',
  // an open tab with frames and components that have nothing to do with the hidden text
  '/still': () => '<h1>Oak table</h1><p class="price">EUR 90</p><p class="never" hidden>CLOSED-2</p><iframe></iframe><iframe></iframe><div id="h"></div><script>document.getElementById("h").attachShadow({mode:"open"}).innerHTML="<i>x</i>"</script>',
  // a component whose pager changes only what is inside its shadow root
  '/component': () => '<h1>Parts</h1><div id="h"></div><button id="nx">Next</button><script>const D=' + JSON.stringify(chunk(ITEMS.slice(0, 9), 3)) + ';' + row + 'const r=document.getElementById("h").attachShadow({mode:"open"});let g=0;const show=()=>{r.innerHTML="<ul>"+D[g].map(row).join("")+"</ul>"};show();document.getElementById("nx").onclick=()=>{if(g<D.length-1){g++;show()}}</script>',
  '/doc1': () => '<h1>First</h1><p>The limit is 40 users.</p><p>Other text one.</p>',
  '/doc2': () => '<h1>Second</h1><p>Other text two.</p><p>The limit is 75 users.</p>',
};
const server = createServer((req, res) => {
  req.resume();
  const [path, query] = req.url.split('?');
  hits.push(path);
  if (req.method !== 'GET' && path !== '/rows') sent.push(req.method + ' ' + path);
  if (path === '/rows') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(chunk(ITEMS.slice(0, 12), 3)[+query] || [])); }
  if (path.startsWith('/refused') && count(path) > 1) { res.writeHead(429); return res.end(); }
  if (!PAGES[path]) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', ...(query === 'ns' ? { 'Cache-Control': 'no-store' } : {}) });
  res.end('<!doctype html><title>Test</title><style>.active{font-weight:bold}</style><main>' + PAGES[path](query) + '</main>');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const u = (p) => 'http://127.0.0.1:' + server.address().port + p;
const env = { CB_MODE: 'launch', CB_HUMAN_WAIT: '0', CB_READ_LANG: 'en' };
const c = await connect({ ...env, CB_PROFILE_DIR: tmp });
let c2 = null, passed = 0;
// TEST_ALL=1 goes on after a failed check (used on rejected builds, which must fail)
const ok = (v, msg, detail = '') => { if (!v && process.env.TEST_ALL) { console.log('NO  ', msg); sent.length = 0; return; } assert.ok(v, msg + ' ' + String(detail).slice(0, 600)); console.log('OK  ', msg); passed++; };
const read = async (a, who = c) => { const t0 = Date.now(), r = await who.call('browse_read', a); r.ms = Date.now() - t0; for (const l of r.text.split('\n').slice(1)) { try { r.v = JSON.parse(l); break; } catch {} } return r; };
const JS = "return $$('.r').map(e=>({n:text('.n',e),p:text('.p',e)}))";
const names = (r) => (Array.isArray(r.v) ? r.v.map((x) => x.n + '=' + x.p).join() : '');
const all = (l) => l.map(([n, p]) => n + '=' + p).join();
try {
  // ---- paging: every row, in less time
  let r = await read({ url: u('/numbers'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS) && r.ms < 5000 * SLOW, 'paging: Next to the end gives every row', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/numbers'), js: JS, click: '1|2|3|4|5|6|7|8', fresh: true });
  ok(names(r) === all(ITEMS), 'paging: a list of labels that starts with the current page gives every row', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/numbers'), js: JS, click: '5', fresh: true });
  ok(names(r) === all([...ITEMS.slice(0, 3), ...ITEMS.slice(12, 15)]) && r.ms < 3500 * SLOW, 'paging: one page number is clicked once', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/slow'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 9)), 'paging: a page that answers after 2 s loses nothing', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/uneven'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 18)), 'paging: one slow page in the middle does not end the reading', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/two-strokes'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS), 'paging: pages drawn in two steps after quick ones are read whole', r.text);
  r = await read({ url: u('/late-prices'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS), 'paging: texts that come after the rows are read', r.text);
  r = await read({ url: u('/corrected'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS), 'paging: a page corrected right after it was drawn is read again', r.text);
  r = await read({ url: u('/corrected-late'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS), 'paging: a page corrected 110 ms after it was drawn is read again', r.text);
  r = await read({ url: u('/old-rows'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS), 'paging: an old price corrected 110 ms after its page was drawn never comes out', r.text);
  r = await read({ url: u('/late-shown'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 12)), 'paging: texts shown a moment after every click are read', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/ticker'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 6)) && /2 states/.test(r.text), 'paging: a frame that changes by itself is not taken for a new page', r.ms + ' ms ' + r.text);
  // ---- rows with the same values
  r = await read({ url: u('/twins'), js: JS, click: 'Next' });
  ok(r.v?.length === 12 && names(r).split('Nut=EUR 1').length === 4 && names(r).split('Hub=EUR 5').length === 3, 'rows: items with the same values on a page, or on two pages, are all kept', r.text);
  r = await read({ url: u('/stays'), js: JS, click: 'Next' });
  ok(names(r) === 'Offer=EUR 0,' + all(ITEMS.slice(0, 12)) && /\[3 rows equal to rows of the page before counted once/.test(r.text), 'rows: a row that stays on every page is counted once', r.text);
  r = await read({ url: u('/grows'), js: JS, click: 'Load more' });
  ok(names(r) === all(ITEMS.slice(0, 12)), 'rows: a list that grows gives each row once', r.text);
  r = await read({ url: u('/nested'), js: "return $$('.wrap,.card').map(e=>({n:text('.n',e),p:text('.p',e)}))", click: 'Next' });
  ok(names(r) === 'Nut=EUR 1,Pin=EUR 2,Cap=EUR 3,Cap=EUR 3,Rod=EUR 4,Hub=EUR 5', 'rows: a selector that takes every item twice does not double them, twins stay', r.text);
  for (const [page, n] of [['/pairs', 10], ['/triples', 9]]) {
    r = await read({ url: u(page), js: JS, click: 'Next' });
    ok(r.v?.length === n && /every row comes \d times/.test(r.text), 'rows: ' + page + ', equal but different items: all ' + n + ' are kept, and the doubt is said', r.text);
    r = await read({ url: u(page), js: "return $$('.r').map(e=>text('.n',e))", click: 'Next', fresh: true });
    ok(r.v?.length === n, 'rows: ' + page + ', as plain texts too', r.text);
  }
  const TWO = "$$('.wrap,.card').map(e=>({n:text('.n',e),p:text('.p',e)}))";
  r = await read({ url: u('/pairs-nested'), js: 'return ' + TWO, click: 'Next' });
  ok(r.v?.length === 10, 'rows: equal items under a selector that takes wrapper and card: the ten items, once each', r.text);
  r = await read({ url: u('/pairs-nested'), js: 'return ' + TWO + ".filter(x=>x.n!=='Art C').sort((a,b)=>b.n.localeCompare(a.n))", click: 'Next', fresh: true });
  ok(r.v?.length === 8, 'rows: the same after a filter and a sort in the code', r.text);
  r = await read({ url: u('/pairs-nested'), js: 'const l=' + TWO + ';return {count:l.length,items:l}', click: 'Next', fresh: true });
  ok(r.v?.items?.length === 10, 'rows: the same inside an object', r.text);
  r = await read({ url: u('/pairs-nested'), js: 'return ' + TWO });
  ok(r.v?.length === 8 && /\[4 rows come from an element inside another one/.test(r.text), 'rows: without paging the repeated ones stay, and are said', r.text);
  // ---- labels
  r = await read({ url: u('/arrow'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 3)) && /not found on the page/.test(r.text) && /"Next ›"/.test(r.text) && /none was clicked/.test(r.text), 'labels: "Next ›" is not clicked for "Next", it is listed', r.text);
  r = await read({ url: u('/arrow'), js: JS, click: 'Next ›' });
  ok(names(r) === all(ITEMS.slice(0, 9)), 'labels: the exact name works', r.text);
  r = await read({ url: u('/only-arrow'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 3)) && /not found on the page/.test(r.text) && /"›"/.test(r.text), 'labels: a bare arrow is not clicked for "Next", it is listed', r.text);
  r = await read({ url: u('/two-words'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 3)) && /not found on the page/.test(r.text) && /Older posts/.test(r.text), 'labels: with two candidates none is clicked and they are listed', r.text);
  r = await read({ url: u('/older'), js: JS, next: 'Next' });
  ok(/matched no link/.test(r.text) && /buttons there: "Older entries" \(none was clicked/.test(r.text) && !/clicked/.test(r.text.split('\n')[0]), 'next: a pager made of buttons is named, never clicked', r.text);
  r = await read({ url: u('/older'), js: JS, click: 'Older entries' });
  ok(names(r) === all(ITEMS.slice(0, 9)), 'next: naming that button in click reads every page', r.text);
  // ---- a click is an action: a button that was not named to the letter is never clicked, not even once
  for (const label of ['→', '›', 'Next ›', 'Avanti', 'Weiter', 'Next step', 'Continue →', 'Procedi all\'ordine →', 'More']) {
    const a = await read({ url: u('/act?' + encodeURIComponent(label)), js: JS, next: 'a.next', pages: 3 });
    const b = await read({ url: u('/act?' + encodeURIComponent(label)), js: JS, click: label === 'Avanti' || label === 'Weiter' ? 'Next' : label === 'More' ? 'more' : label === 'Next ›' ? 'Next' : 'Successiva' });
    ok(sent.length === 0 && /matched no link/.test(a.text) && /not found on the page/.test(b.text), 'safety: "' + label + '" is not clicked unless it is named to the letter', sent.join() + ' ' + a.text.slice(0, 200) + b.text.slice(0, 200));
  }
  for (const page of ['/fake', '/steps', '/poll', '/order', '/nolink', '/act?' + encodeURIComponent('Next')]) {
    await c.call('browse_open', { url: u(page) });
    r = await read({ js: JS, next: page === '/order' ? 'Avanti' : page === '/poll' ? 'Older entries' : page === '/fake' || page === '/steps' ? 'Next ›' : 'Next', pages: 5 });
    ok(sent.length === 0 && /is not a link to another page here/.test(r.text) && !/click:"/.test(r.text), 'safety: next on the open tab, ' + page.split('?')[0] + ': a button is not clicked even if named', sent.join() + r.text);
  }
  await c.call('browse_open', { url: u('/links1') });
  r = await read({ js: JS, next: 'Next' });
  ok(names(r) === 'L1=1,L2=2,L3=3', 'next: on the open tab the links are followed to the end', r.text);
  r = await read({ url: u('/order'), js: JS, click: 'Avanti' });
  ok(sent.length === 1 && /sent data to the site and brought no new items to a list: not clicked again/.test(r.text), 'safety: a named button that sends and brings no row is clicked once', sent.length + r.text);
  sent.length = 0;
  r = await read({ url: u('/order'), js: "return {s:text('h2')}", click: 'Avanti', fresh: true });
  ok(sent.length === 1, 'safety: the same when the code reads the title of the step', sent.length + r.text);
  sent.length = 0;
  r = await read({ url: u('/post-pager'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 12)), 'paging: a pager that asks for its rows with POST is read to the end', r.text);
  r = await read({ url: u('/post-pager'), js: JS + ".filter(x=>x.n==='Bolt 11')", click: 'Next', fresh: true });
  ok(names(r) === 'Bolt 11=EUR 11', 'paging: a POST pager goes on when the code filters, since the list of the page changes', r.text);
  r = await read({ url: u('/post-pager'), js: "return {first:text('.n')}", click: 'Next', fresh: true });
  ok(r.v?.map?.((x) => x.result.first).join() === 'Bolt 1,Bolt 4,Bolt 7,Bolt 10', 'paging: a POST pager goes on when the code returns an object', r.text);
  for (const [shape, js] of [['links', "return $$('.r').filter(e=>text('.n',e)==='Bolt 11').map(e=>text('.n',e))"], ['pictures', "return $$('.n').map(e=>attr(e,'alt')).filter(x=>x==='Bolt 11')"],
    ['shadow', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['frame', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"],
    ['table', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['quantity', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['size', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['colour', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['ticks', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 11')"], ['one', "return $$('.n').map(e=>text(e)).filter(x=>x==='Bolt 10')"]]) {
    r = await read({ url: u('/sends?' + shape), js, click: 'Next' });
    ok(r.v?.length === 1 && /^Bolt 1[01]$/.test(r.v[0]), 'paging: a pager that sends a POST is read to the end, ' + shape, r.text);
  }
  for (const act of ['cart', 'summary', 'vote', 'quiz', 'answers', 'fields', 'choices', 'mutation']) {
    sent.length = 0;
    r = await read({ url: u('/acts?' + act), js: "return {s:text('h2')}", click: 'Avanti' });
    ok(sent.length === 1 && /not clicked again \(if it turns the page/.test(r.text), 'safety: an action that changes one item of a list is clicked once, ' + act, sent.length + r.text);
  }
  r = await read({ url: u('/counted'), js: "return {first:text('.n')}", click: 'Next' });
  ok(r.v?.map?.((x) => x.result.first).join() === 'Bolt 1,Bolt 4,Bolt 7,Bolt 10', 'paging: clicks reported by the page with a POST do not end the reading', r.text);
  sent.length = 0;
  r = await read({ url: u('/post-pager'), js: JS + ".filter(x=>x.n==='Bolt 11')", click: 'Next', pages: 4, fresh: true });
  ok(names(r) === 'Bolt 11=EUR 11', 'paging: with pages the caller decides, also when a page gives no row', r.text);
  for (const page of ['/fake', '/steps', '/poll']) {
    const a = await read({ url: u(page), js: JS, next: 'a.next', pages: 5 }), b = await read({ url: u(page), js: JS, next: 'Next' }), d2 = await read({ url: u(page), js: JS, click: page === '/poll' ? 'Older' : 'Next' });
    ok(sent.length === 0, 'safety: ' + page + ', built like a pager with page numbers: no click and nothing sent', sent.join() + a.text.slice(0, 160) + b.text.slice(0, 160) + d2.text.slice(0, 160));
  }
  r = await read({ url: u('/sizes'), js: "return {s:text('.st'),p:text('.pz')}", click: 'SizeS|SizeM|SizeL' });
  ok(['S', 'M', 'L'].every((k) => r.v?.some((x) => x.state === 'after Size' + k && x.result.s === 'Size ' + k && x.result.p === 'EUR ' + k)), 'tabs: a text shown a moment after each label belongs to that label', r.text);
  r = await read({ url: u('/old-price'), js: "return {s:text('.st'),p:text('.pz')}", click: 'Tab1|Tab2|Tab3|Tab4|Tab5' });
  ok([1, 2, 3, 4, 5].every((i) => r.v?.some((x) => x.state === 'after Tab' + i && x.result.s === 'Plan ' + i && x.result.p === 'EUR ' + i + '0')), 'tabs: an old price corrected 110 ms after the click never stays under its label', r.text);
  for (const page of ['/tabs-class', '/tabs-aria', '/tabs-li']) {
    r = await read({ url: u(page), js: "return {s:text('.st'),p:text('.pz')}", click: 'Tab1|Tab2|Tab3' });
    const got = Object.fromEntries((r.v || []).map((x) => [x.state, x.result.s + '/' + x.result.p]));
    ok([1, 2, 3].every((i) => got['after Tab' + i] === 'Plan ' + i + '/EUR ' + i + '0'), 'tabs: ' + page + ', filled 2 s after the click: each label has its own text and price', r.ms + ' ms ' + r.text);
  }
  c2 = await connect({ ...env, CB_READ_CLICK: '0', CB_PROFILE_DIR: mkdtempSync(join(tmpdir(), 'colibri-600b-')) });
  r = await read({ url: u('/older'), js: JS, next: 'Next' }, c2);
  ok(/buttons there: "Older entries"/.test(r.text), 'next: with clicks off the button is only named', r.text);
  // ---- the open tab: what was collected, what was typed
  await c.call('browse_open', { url: u('/numbers') });
  await read({ js: JS, click: 'Next' });
  r = await read({ js: "return $$('.r').map(e=>({n:text('.n',e),p:'x'}))", click: 'Next' });
  ok(r.v?.length === 24 && /reused/.test(r.text) && r.ms < 1500 * SLOW, 'open tab: other code on the pages already collected', r.ms + ' ms ' + r.text);
  await c.call('browse_do', { steps: [{ click: { name: '2', role: 'button' } }], view: 'none' });
  await new Promise((done) => setTimeout(done, 400));
  r = await read({ js: JS, click: 'Next' });
  ok(!/reused/.test(r.text) && names(r) === all(ITEMS.slice(3)), 'open tab: after an action nothing collected before is reused', r.text);
  await c.call('browse_open', { url: u('/numbers?ns') });
  await read({ js: JS, click: 'Next' });
  r = await read({ js: JS, click: 'Next' });
  ok(!/reused/.test(r.text), 'open tab: pages of a no-store document are never reused', r.text);
  await c.call('browse_open', { url: u('/search') });
  const typed = { steps: [{ fill: 'Word', text: '2' }, { click: { name: 'Find', role: 'button' } }], view: 'none' };
  let d = await c.call('browse_do', typed);
  const found = all(ITEMS.filter(([n]) => n.endsWith('2')));
  r = await read({ url: u('/search'), js: JS, click: 'Next' });
  ok(names(r) === found && /what you entered/.test(r.text), 'open tab: url with click keeps the search typed before', d.text + '\n' + r.text);
  r = await read({ url: u('/search'), js: JS, click: 'Next', fresh: true });
  ok(names(r) === all(ITEMS) && /opened again/.test(r.text), 'open tab: with fresh the address is opened again, and said', r.text);
  await c.call('browse_open', { url: u('/search?ns') });
  await c.call('browse_do', typed);
  r = await read({ url: u('/search?ns'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS) && /opened again/.test(r.text), 'open tab: a no-store page is opened again after a search, and the lost filter is said', r.text);
  // ---- waits
  r = await read({ url: u('/lazy'), js: "return {p:text('.price')}" });
  ok(r.v?.p === 'EUR 90' && r.ms < 3000 * SLOW, 'waits: a large picture waiting for its lazy load holds nothing back', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/spinner'), mode: 'text', selector: '.price' });
  ok(/EUR 91/.test(r.text), 'waits: a small spinner is still waited for', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/closed'), js: "return {s:text('.sum'),e:text('.ex')}" });
  ok(r.v?.s === 'Short' && r.v?.e === '' && /^\[hidden: text\("\.ex"\)/m.test(r.text) && !/CLOSED/.test(r.text) && r.ms < 2500 * SLOW, 'waits: a text inside a closed <details> is empty and named, without a wait', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/opens'), js: "return {e:text('.ex')}" });
  ok(r.v?.e === 'EUR 14', 'waits: a <details> that the page opens by itself is read', r.ms + ' ms ' + r.text);
  await c.call('browse_open', { url: u('/still') });
  await new Promise((done) => setTimeout(done, 3500));
  r = await read({ js: "return {p:text('.price'),n:text('.never')}" });
  ok(r.v?.p === 'EUR 90' && /^\[hidden: /m.test(r.text) && r.ms < 1500 * SLOW, 'waits: frames and components elsewhere on a tab that has been still add no wait', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/component'), js: JS, click: 'Next' });
  ok(names(r) === all(ITEMS.slice(0, 9)), 'paging: a click that changes only the inside of a component is seen', r.ms + ' ms ' + r.text);
  // ---- fields that the static copy does not have
  const ST = "return {p:text('.price'),s:text('.stock')}";
  r = await read({ url: u('/drawn'), js: ST });
  ok(r.v?.p === 'EUR 90' && r.v?.s === '7 left', 'missing fields: one drawn by a script is read', r.text);
  r = await read({ urls: [u('/drawn'), u('/drawn2')], js: ST, fresh: true });
  ok(r.v?.map((x) => x.result.s).join() === '7 left,9 left', 'missing fields: drawn by a script, on every page of a batch', r.text);
  let before = count('/undrawn') + count('/undrawn2');
  r = await read({ urls: [u('/undrawn'), u('/undrawn2')], js: ST });
  ok(r.v?.every((x) => x.result.p === 'EUR 90' && x.result.s === '') && !/^\[(hidden|not )/m.test(r.text) && count('/undrawn') + count('/undrawn2') - before === 4, 'missing fields: each page without the field is looked at once more', count('/undrawn') + count('/undrawn2') - before + ' ' + r.text);
  const S5 = { '/undrawn': '', '/undrawn2': '', '/late1': '49 left', '/late2': '49 left', '/late3': '49 left', '/drawn2': '9 left', '/partly': '3 left' };
  for (const order of [['/undrawn', '/late1', '/late2', '/late3', '/undrawn2'], ['/late1', '/undrawn', '/undrawn2', '/late2'], ['/partly', '/undrawn', '/late3', '/drawn2']]) {
    r = await read({ urls: order.map(u), js: ST, fresh: true });
    ok(r.v?.map((x) => x.result.s).join('|') === order.map((x) => S5[x]).join('|'), 'missing fields: ' + order.map((x) => x.slice(1)).join(', ') + ': every page has its own', r.text);
  }
  r = await read({ urls: [u('/later1'), u('/later2')], js: ST, fresh: true });
  ok(r.v?.map((x) => x.result.s).join() === '49 left,49 left', 'missing fields: drawn 900 ms after the load', r.text);
  r = await read({ urls: [1, 2, 3, 4, 5].map((i) => u('/revised' + i)), js: ST, fresh: true });
  ok(r.v?.map((x) => x.result.s).join() === '12 left,12 left,12 left,12 left,12 left', 'missing fields: one corrected a moment after it was drawn gives the last value', r.text);
  r = await read({ urls: [u('/late1'), u('/refused'), u('/late2'), u('/refused2')], js: ST, fresh: true });
  ok(r.v?.map((x) => x.result.p).join() === 'EUR 90,EUR 90,EUR 90,EUR 90' && r.v?.[0].result.s === '49 left' && /^\[not in the static copy: text\("\.stock"\) on pages? 2/m.test(r.text) && /unknown, not absent/.test(r.text), 'missing fields: a page that refuses the check keeps its data and is named with the field', r.text);
  r = await read({ urls: [u('/framed'), u('/framed2')], js: ST });
  ok(r.v?.map((x) => x.result.s).join() === '5 left,5 left', 'missing fields: one inside a frame is read in a batch too', r.text);
  // ---- the address of the open tab, read again because its document may not be reused: what the tab shows is waited for, never copied
  const nap = (ms) => new Promise((done) => setTimeout(done, ms)), PZ = "return {n:text('.n'),pz:text('.pz')}", AGAIN = /^\[read again from the address: the open tab gives something/m;
  const openTab = async (path, ms) => { await c.call('browse_open', { url: u(path), rows: false }); await nap(ms); };
  await openTab('/timer?ns', 1200);
  r = await read({ url: u('/timer?ns'), js: PZ });
  ok(r.v?.pz === 'EUR 12' && !AGAIN.test(r.text), 'open tab, no-store: a field drawn by a timer is there with js too', r.text);
  r = await read({ url: u('/timer?ns') });
  ok(/EUR 12/.test(r.text) && !AGAIN.test(r.text), 'open tab, no-store: and in the text', r.text);
  r = await read({ url: u('/timer?ns'), mode: 'find', query: 'EUR' });
  ok(/EUR 12/.test(r.text), 'open tab, no-store: and with find', r.text);
  r = await read({ url: u('/timer?ns'), mode: 'fields', fields: { n: '.n', pz: '.pz' } });
  ok(/EUR 12/.test(r.text), 'open tab, no-store: and in the records', r.text);
  r = await read({ url: u('/timer?ns'), js: PZ, fresh: true });
  ok(r.v?.pz === 'EUR 12', 'open tab, no-store: and with fresh:true', r.text);
  await openTab('/timer-row?ns', 1200);
  r = await read({ url: u('/timer-row?ns'), js: JS });
  ok(names(r) === 'A=1,B=2,C=3', 'open tab, no-store: a row added by a timer is in the list', r.text);
  await openTab('/timer-links?ns', 1200);
  r = await read({ url: u('/timer-links?ns'), follow: 'a.d', js: "return text('h1')" });
  ok(/First/.test(r.text) && /Second/.test(r.text), 'open tab, no-store: a link added by a timer is followed', r.text);
  await openTab('/provisional?ns', 1200);
  r = await read({ url: u('/provisional?ns'), js: PZ });
  ok(r.v?.pz === 'EUR 12', 'open tab, no-store: a provisional value gets the time to become the one the tab shows', r.text);
  await openTab('/provisional?ns', 1200);
  r = await read({ url: u('/provisional?ns'), js: PZ, fresh: true });
  ok(r.v?.pz === 'EUR 12', 'open tab, fresh:true: a provisional value gets that time too', r.text);
  await openTab('/timer-attr?ns', 2000);
  r = await read({ url: u('/timer-attr?ns'), js: "return {f:attr('.f','href'),i:attr('.i','alt'),o:$$('.o option').map(e=>e.textContent)}" });
  ok(/doc2$/.test(r.v?.f) && r.v?.i === 'Red lamp' && r.v?.o?.join() === 'Choose,Blue', 'open tab, no-store: addresses, attributes and options set by a timer', r.text);
  await openTab('/timer-long?ns', 2000);
  r = await read({ url: u('/timer-long?ns'), js: PZ });
  ok(/Price: EUR 12$/.test(r.v?.pz), 'open tab, no-store: the end of a long text set by a timer', r.text);
  r = await read({ url: u('/timer-long?ns') });
  ok(/Price: EUR 12/.test(r.text), 'open tab, no-store: and in the text of the page', r.text);
  await openTab('/timer-big?ns', 2000);
  r = await read({ url: u('/timer-big?ns'), js: PZ });
  ok(r.v?.pz === 'EUR 12', 'open tab, no-store: on a page with 21,000 elements', r.ms + ' ms ' + r.text);
  await openTab('/timer-get?ns', 1600);
  r = await read({ url: u('/timer-get?ns'), js: PZ });
  ok(r.v?.pz === 'EUR 12', 'open tab, no-store: a value that a timer asks for with a GET', r.text);
  await openTab('/timer-post?ns', 1600);
  sent.length = 0;
  r = await read({ url: u('/timer-post?ns'), js: PZ });
  ok(r.v?.pz === '' && AGAIN.test(r.text) && !sent.length, 'open tab, no-store: while it waits the page sends nothing, and what is missing is said', sent.length + ' sent ' + r.text);
  r = await read({ url: u('/timer-post?ns') });
  ok(AGAIN.test(r.text) && !sent.length, 'open tab, no-store: the same in the text modes', sent.length + ' sent ' + r.text);
  await openTab('/clock?ns', 1500);
  r = await read({ url: u('/clock?ns'), js: PZ });
  ok(r.v?.pz === 'EUR 12' && !AGAIN.test(r.text) && r.ms < 2000 * SLOW, 'open tab, no-store: a clock that the code does not read costs nothing', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/clock?ns') });
  ok(/EUR 12/.test(r.text) && r.ms < 4000 * SLOW, 'open tab, no-store: a clock in the text is not run after', r.ms + ' ms ' + r.text);
  await openTab('/timer6?ns', 6300);
  r = await read({ url: u('/timer6?ns'), js: PZ });
  ok(r.v?.pz === '' && AGAIN.test(r.text) && !/EUR 12/.test(r.text) && r.ms < 6500 * SLOW, 'open tab, no-store: what does not come in 3 s is missing and said', r.ms + ' ms ' + r.text);
  r = await read({ url: u('/timer6?ns') });
  ok(AGAIN.test(r.text) && !/EUR 12/.test(r.text), 'open tab, no-store: said in the text modes too', r.text);
  r = await read({ url: u('/timer6?ns'), mode: 'fields', fields: { n: '.n', pz: '.pz' } });
  ok(/read again from the address/.test(r.text) && !/EUR 12/.test(r.text), 'open tab, no-store: and in the records', r.text);
  await openTab('/visit?ns', 300);
  const seen = count('/visit');
  r = await read({ url: u('/visit?ns'), js: "return text('.v')" });
  ok(r.v === 'Visit ' + (seen + 1) && AGAIN.test(r.text), 'open tab, no-store: the value is the one of the new request, never the one of the tab', r.text);
  r = await read({ url: u('/visit?ns'), js: "return text('.v')", fresh: true });
  ok(r.v === 'Visit ' + (seen + 2) && !AGAIN.test(r.text) && r.ms < 2500 * SLOW, 'open tab, fresh:true: a new value is no news and takes no wait', r.ms + ' ms ' + r.text);
  // the same field without a tab, and on a tab just opened
  r = await read({ url: u('/timer2'), js: PZ });
  ok(r.v?.pz === 'EUR 12', 'missing fields: drawn by a timer on a page rendered at once', r.text);
  await openTab('/timer2', 0);
  r = await read({ js: PZ });
  ok(r.v?.pz === 'EUR 12', 'missing fields: drawn by a timer on a tab just opened', r.text);
  await openTab('/ask', 0);
  await c.call('browse_do', { steps: [{ click: 'Show price' }], view: 'none' });
  r = await read({ js: PZ });
  ok(r.v?.pz === 'EUR 12', 'missing fields: asked for with a click in the tab, a moment later', r.text);
  await nap(1500);
  r = await read({ js: "return {n:text('.n'),x:text('.nowhere')}" });
  ok(r.v?.n === 'Lamp' && r.v?.x === '' && r.ms < 900 * SLOW, 'missing fields: a tab that has been still is not waited for', r.ms + ' ms ' + r.text);
  // ---- calls that used to fail
  r = await read({ url: u('/arrow'), js: "return $$('.r').map(e=>({a:text(e,'.n'),b:attr('.n',e,'class'),c:attr(e,'.p','class'),d:$(e,'.n').localName,e:$$(e,'.p').length}))" });
  ok(JSON.stringify(r.v?.[0]) === '{"a":"Bolt 1","b":"n","c":"p","d":"b","e":1}', 'helpers: the root may come first or in the middle', r.text);
  r = await read({ url: u('/arrow'), js: "const e=$('.r');return {a:text(e,''),b:text(e,', '),c:text(e),d:attr(e,'class',''),e:attr(e,'class')}" });
  ok(r.v && r.v.a === r.v.c && r.v.b === r.v.c && /Bolt 1/.test(r.v.c) && r.v.d === 'r' && r.v.e === 'r', 'helpers: a second argument that is not a selector changes nothing', r.text);
  r = await read({ url: u('/arrow'), js: JS, query: 'Bolt', filter: 'x' });
  ok(names(r) === all(ITEMS.slice(0, 3)) && /ignored: .*query/.test(r.text.split('\n')[0]) && /filter/.test(r.text.split('\n')[0]), 'js with extra parameters: they are ignored and said', r.text);
  r = await read({ urls: [u('/doc1'), u('/doc2')], mode: 'find', query: 'limit' });
  ok(!r.isError && /## \S+\/doc1\n[\s\S]*40 users[\s\S]*## \S+\/doc2\n[\s\S]*75 users/.test(r.text), 'urls without js: each page read, one section per address', r.text);
  for (const page of ['/plain', '/older', '/poll', '/order']) {
    r = await read({ url: u(page), mode: 'outline' });
    ok(!/click:"/.test(r.text) && /exact name of a button that turns the page/.test(r.text), 'outline: ' + page + ', no label is recommended', r.text);
  }
  console.log(`\nv0600: ${passed} checks passed`);
} finally {
  await c.close().catch(() => {});
  await c2?.close().catch(() => {});
  server.close();
}
