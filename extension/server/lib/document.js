// osservatore delle modifiche della pagina (attese e diff): nelle pagine nuove come init script, in quelle gia'
// aperte dell'utente con evaluate; una sola volta per documento
export const MUT_INIT = () => {
  if (window.__cbAdded) return;
  window.__cbMut = performance.now();
  window.__cbRevision = 0;
  window.__cbAdded = [];
  // Dati leggibili anche quando il sito abbrevia un titolo o disegna le stelle.
  const norm = s => (s || '').replace(/\s+/g, ' ').trim();
  const fullTitle = (el, text) => {
    const raw = norm(text);
    if (raw && !/(?:\.{3}|…)\s*$/.test(raw)) return raw;
    const prefix = raw.replace(/(?:\.{3}|…)\s*$/, '').trimEnd();
    const link = el.closest('a') || el.querySelector('a');
    const label = e => e && [e.getAttribute('title'), e.getAttribute('aria-label'), e.getAttribute('alt')];
    const pool = [...label(el), ...(link && link !== el ? label(link) : []), el.querySelector('img[alt]')?.alt];
    if (link?.href && prefix) {
      const card = link.closest('article,li,[role=listitem],.card,[class*="product"]');
      const img = card && [...card.querySelectorAll('a[href] img[alt]')].find(i => i.closest('a').href === link.href);
      if (img) pool.push(img.alt);
    }
    const key = s => s.replace(/[’‘]/g, "'").toLowerCase();
    return pool.map(norm).find(v => v.length > prefix.length && key(v).startsWith(key(prefix)) && !/(?:\.{3}|…)$/.test(v)) || raw;
  };
  const ratingSelector = '[class*="rating" i],[aria-label*="star" i],[aria-label*="stell" i],[aria-label*="out of 5" i]';
  const rating = el => {
    for (const e of [el, ...el.querySelectorAll(ratingSelector)]) {
      const cls = e.getAttribute('class') || '';
      const aria = e.getAttribute('aria-label') || '';
      const m = /(?:^|\s)(?:star[-_]?rating|rating)[-_\s]+(zero|one|two|three|four|five|[0-5])(?:\s|$)/i.exec(cls);
      const n = /\b([0-5](?:[.,]\d+)?)\s*(?:(?:out of|su|\/)\s*5\b|stars?\b|stell[ae]\b)/i.exec(aria);
      if (!m && !n) continue;
      const token = (n || m)[1].toLowerCase().replace(',', '.');
      const value = /^\d/.test(token) ? Number(token) : ['zero','one','two','three','four','five'].indexOf(token);
      if (value >= 0 && value <= 5) return value + '/5 ★';
    }
    return '';
  };
  const vis = el => !el.closest('[hidden],[inert],[aria-hidden=true]') &&
    el.getClientRects().length && getComputedStyle(el).visibility==='visible';
  // The accessible name remains the action target. Split only explicit,
  // visible badges outside a unique heading. A title may itself start with ECO.
  function cardLabel(el) {
    if (!el.firstElementChild) return;
    const badges = [...el.querySelectorAll('.badge,[class*="-badge"],[class*="badge-"],[data-badge]')];
    if (!badges.length) return;
    const headings = [...el.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading],.card-title')].filter(vis);
    if (headings.length !== 1) return;
    const head = headings[0];
    const title = norm(head.innerText);
    if (!title || title.length > 200) return;
    const tags = badges.filter(b=>!head.contains(b) && !b.contains(head) && vis(b))
      .map(b=>norm(b.innerText)).filter(t=>t && t.length<=40 && t!==title);
    if (tags.length) return {title, tags:[...new Set(tags)]};
  }

  // A single, local product scope. Never take a price from a sibling card.
  function product() {
    const main = document.querySelector('main,[role=main]') || document.body;
    if (!main?.querySelector('.price,[itemprop=price],[data-price]')) return;
    const heads = [...main.querySelectorAll('h1,h2,[role=heading][aria-level="1"]')]
      .filter(e=>!e.closest('aside,nav,footer,[role=navigation]') && vis(e));
    const first = heads.filter(e=>e.matches('h1,[aria-level="1"]'));
    const candidates = first.length ? first : heads;
    if (candidates.length!==1) return;
    const head = candidates[0];
    if (head.closest('a[href],.card,[role=listitem]')) return;
    const title = norm(head.innerText);
    if (!title || title.length>200) return;
    for (let root=head.parentElement; root && main.contains(root); root=root.parentElement) {
      if (root.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]').length>1) return;
      const prices=[...root.querySelectorAll('.price,[itemprop=price],[data-price]')].filter(vis);
      if (!prices.length) continue;
      if (prices.length!==1 || prices[0].closest('aside,nav,footer,.card,[role=listitem]')) return;
      const price=norm(prices[0].innerText);
      if (!/\d/.test(price) || price.length>60) return;
      const stock=[...root.querySelectorAll('.availability,.stock,[itemprop=availability],[data-stock]')].filter(vis);
      const availability=stock.length===1 ? norm(stock[0].innerText) : '';
      return {root,head,title,price,availability:availability.length<=80 ? availability : ''};
    }
  }

  // Paths are evidence, never automatic navigation targets.
  function localPath(link) {
    if (!link.getAttribute('href') || link.hasAttribute('download')) return '';
    let u;
    try { u=new URL(link.href); } catch { return ''; }
    if (!/^https?:$/.test(u.protocol) || u.origin!==location.origin || u.username || u.password) return '';
    const path=u.pathname+u.search+u.hash;
    if (path.length>240 || path.startsWith('//') ||
        /token|secret|signature|session|auth|password|api[_-]?key|(?:^|[?&#])(?:key|sig|code|sid|nonce|otp)=/i.test(u.search+u.hash) ||
        [...u.searchParams.keys()].some(k=>/token|secret|signature|session|auth|password|api[_-]?key|^(key|sig|code|sid|nonce|otp)$/i.test(k))) return '';
    return path;
  }
  function nextPage() {
    // DOM pagination and offset within the loaded cards are different.
    // Never synthesize a URL from a page number or follow it automatically.
    for (const link of document.querySelectorAll('a[rel~=next][href],:is(.pager,.paging,.pagination,nav[aria-label*="pagin" i]) a[href]')) {
      if (!vis(link) || link.closest('[hidden],[aria-hidden=true],[aria-disabled=true],.disabled')) continue;
      const label = (link.getAttribute('aria-label') || link.innerText || '').trim();
      if (!link.relList.contains('next') && !link.closest('.next') &&
          !/^(?:next(?: page)?|successiv[ao]|avanti|suivant[e]?|siguiente|weiter|[›»>→])$/i.test(label)) continue;
      const path = localPath(link);
      if (!path || link.href === location.href) continue;
      return path;
    }
    return '';
  }
  function linkMatches(query, limit=6, exact=false) {
    const terms=norm(query).toLowerCase().split('|').map(s=>s.trim()).filter(Boolean);
    const hits=[], other=[], seen=new Set();
    if (!terms.length) return hits;
    for (const link of document.querySelectorAll('a[href]')) {
      const title=norm(link.textContent || link.getAttribute('aria-label'));
      const key=title.toLowerCase();
      const whole=terms.includes(key) || terms.includes(key.replace(/^\d+(?:\.\d+)*\.?\s+/,''));
      if (!whole && (exact || other.length>=limit || !terms.some(t=>key.includes(t)))) continue;
      const path=localPath(link);
      if (!path || !vis(link) || seen.has(path)) continue;
      seen.add(path);
      const ref=window.__cb?.byEl?.get(link);
      (whole?hits:other).push((ref?'['+ref+'] ':'')+title.slice(0,100)+' → '+path);
      if (hits.length>=limit) break;
    }
    return (hits.length && terms.length===1 ? hits : hits.concat(other)).slice(0,limit);
  }
  // Read only author-supplied suggestions, never the browser's form history.
  // Re-evaluate the list each time, since autocomplete often replaces it.
  function suggestion(option) {
    if (option.disabled || option.closest('optgroup[disabled]') || option.value === '') return null;
    const value = option.value;
    const label = option.label;
    return label && label !== value ? { value, label } : value;
  }
  function suggestions(input, offset = 0, max = 8, compact = true) {
    const list = input.list;
    if (!list?.options) return;
    const rows = [];
    let total = 0, chars = 0, full = false;
    for (const option of list.options) {
      const item = suggestion(option);
      if (item === null || total++ < offset || full) continue;
      const size = JSON.stringify(item).length;
      if (rows.length >= max || (compact ? chars + size > 260 : rows.length && chars + size > 12000)) {
        full = true;
        continue;
      }
      rows.push(item);
      chars += size;
    }
    return { rows, total };
  }
  // Checked in the same browser turn as extraction. A URL alone cannot
  // distinguish a reload, a DOM update or an edit with no DOM mutation.
  const unchanged = stamp => location.href === stamp.url && performance.timeOrigin === stamp.originTime &&
    window.__cbRevision === stamp.revision && window.__cbMut === stamp.mut && !window.__cbEdited;
  // Compact, copyable example, built only from selectors observed in several
  // siblings. Never include a value supplied by page text in the hint.
  const recordHint = supplied => {
    try {
      const cls = e => [...e.classList].find(x=>/^[a-zA-Z_][\w-]{0,34}$/.test(x) &&
        !/^(?:col-|row$|container|grid-|d-|flex|text-|active$|hidden$)/.test(x));
      const tag = e => e.localName + (cls(e)?'.'+cls(e):'');
      let rows=supplied;
      if (!rows) {
        const sets=new Map();
        const nodes=document.querySelectorAll('article,li,section[class],div[class],tr');
        for (let i=0;i<Math.min(nodes.length,1800);i++) {
          const el=nodes[i];
          if (el.childElementCount<2 || el.closest('nav,header,footer,aside,form,[role=navigation]')) continue;
          if (!['article','tr'].includes(el.localName) && !cls(el)) continue;
          if (el.localName==='tr' && !el.querySelector('td')) continue;
          const k=el.localName==='tr'?'tr':tag(el);
          if (!sets.has(k)) sets.set(k,[]);
          sets.get(k).push(el);
        }
        rows=[...sets.values()].sort((a,b)=>b.length-a.length)[0];
      }
      if (!rows || rows.length<3) return;
      const sample=[rows[0],rows[Math.floor(rows.length/2)],rows[rows.length-1]];
      const first=sample[0];
      if (!sample.every(vis)) return;
      let selector=tag(first);
      const fields=Object.create(null);
      // 0.5.30: tables read better with mode:"table" (filter, column); no JSON rows hint for table rows
      if (first.matches('tr')) return;
      if (first.matches('tr')) {
        const table=first.closest('table');
        if(!table || document.querySelectorAll('table').length!==1) return;
        selector='tbody > tr:has(> td)';
        for(let i=1;i<=Math.min(4,first.cells.length);i++){
          const cell='td:nth-child('+i+')';
          if(sample.every(r=>r.querySelector(cell))) fields['c'+i]=cell;
        }
      } else {
        const add=(name,css,attr='')=>{
          if (Object.keys(fields).length>=5 || Object.hasOwn(fields,name) ||
              Object.values(fields).includes(css+attr)) return;
          if (sample.every(r=>r.querySelectorAll(css).length===1 && vis(r.querySelector(css)))) fields[name]=css+attr;
        };
        const title=first.querySelector('h1,h2,h3,h4,h5');
        if (title) add('title',tag(title));
        const link=first.querySelector('h1 a[href],h2 a[href],h3 a[href],h4 a[href],h5 a[href]');
        if (link) {
          const head=link.closest('h1,h2,h3,h4,h5').localName;
          add('href',head+' a','@href');
          if (link.hasAttribute('title')) add('fullTitle',head+' a','@title');
        } else if (first.matches('a[href]')) fields.href='@href';
        else {
          if (!title) add('title','a[href]');
          add('href','a[href]','@href');
        }
        const parts=first.querySelectorAll('span[class],b[class],strong[class],small[class],p[class],time[class],div[class]');
        for (let i=0;i<Math.min(24,parts.length) && Object.keys(fields).length<5;i++){
          const name=cls(parts[i]);
          if (name && !['__proto__','constructor','prototype'].includes(name) &&
              !parts[i].childElementCount && parts[i].textContent.trim()) add(name,'.'+name);
        }
      }
      if (Object.keys(fields).length<2 || !sample.every(r=>r.matches(selector))) return;
      if (document.querySelectorAll(selector).length!==rows.length) return;
      const example=JSON.stringify({selector,fields});
      if (example.length<=220) return 'JSON rows '+example;
    } catch { /* Optional metadata must never interrupt the ordinary read. */ }
  };
  window.__cbContent = { recordHint, fullTitle, rating, nextPage, linkMatches, cardLabel, product, suggestion, suggestions, unchanged };
  // Anche un input senza mutazioni del DOM rende la pagina diversa dall'originale.
  const edited = () => { window.__cbEdited = true; window.__cbRevision++; };
  window.addEventListener('input', edited, true);
  window.addEventListener('change', edited, true);
  try {
    new MutationObserver((ms) => {
      window.__cbRevision++;
      window.__cbMut = performance.now();
      const a = window.__cbAdded;
      for (const m of ms) {
        if (m.type === 'childList') for (const n of m.addedNodes) a.push(n);
        else if (m.type === 'characterData') a.push(m.target);
      }
      if (a.length > 600) a.splice(0, a.length - 300);
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  } catch {}
};
