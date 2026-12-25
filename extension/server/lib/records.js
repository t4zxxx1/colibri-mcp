// Literal records are collected before the text formatter runs. Nothing from
// the page is evaluated as code. No records are put in the shared URL cache.
import {loadStaticDocument,staticRefused} from './linked-pages.js';

const ALLOWED = new Set(['mode','fields','selector','url','urls','next','pages','offset','max','fresh','filter']);
export const MAX_PAGES = 30;
const ATTR = /^(?:href|src|title|alt|datetime|class|id|role|aria-(?:label|valuenow|valuetext)|data-(?:id|sku|price|rating|name|code|category|value))$/;
function parse(o) {
  // 0.5.30: mode "fields"/"text" next to a fields map is accepted; other options are named in the error.
  const extra=Object.keys(o).filter(k => o[k] !== undefined && !ALLOWED.has(k));
  if (o.mode && !['text','fields'].includes(o.mode)) extra.unshift('mode:"'+o.mode+'"');
  if (extra.length) throw new Error('JSON rows: remove '+extra.join(', ')+'. Allowed: selector (rows, default the whole page), fields, filter, '+
    'url, urls (1–'+MAX_PAGES+' pages), next + pages, offset, max, fresh');
  if (o.selector!==undefined && (typeof o.selector!=='string' || !o.selector.trim() || o.selector.length>256))
    throw new Error('selector must be a CSS selector for the rows (omit it for one row per page)');
  if (!o.fields || typeof o.fields!=='object' || Array.isArray(o.fields))
    throw new Error('fields must map names to relative CSS selectors or label text');
  const keys=Object.keys(o.fields);
  if (!keys.length || keys.length>12) throw new Error('Use 1–12 fields');
  return keys.map(key=>{
    const value=o.fields[key];
    if (!/^[\p{L}_][\p{L}\p{N}_ -]{0,39}$/u.test(key) || ['constructor','__proto__','prototype'].includes(key) ||
        typeof value!=='string' || !value.trim() || value.length>256) throw new Error('Invalid field name or selector');
    const m=/@([a-zA-Z][\w-]*)$/.exec(value.trim());
    const attr=m?.[1].toLowerCase();
    if (attr && !ATTR.test(attr)) throw new Error('Unsupported attribute. Use public attributes such as @href or @title');
    return [key,m ? value.trim().slice(0,m.index).trim() || ':scope' : value.trim(),attr];
  });
}

// filter "a|b -c" or "field=value|field=other": exact match on a field, otherwise words in any field.
function parseFilter(f) {
  if (f===undefined || f===null || f==='') return null;
  if (typeof f!=='string' || f.length>300) throw new Error('filter must be text such as "region=East" or "word -excluded"');
  const pos=[],neg=[];
  for (const raw of f.split('|').flatMap(x=>x.trim().startsWith('-') || x.includes('=') ? [x] : x.split(/\s+(?=-)/))) {
    const t=raw.trim();
    if (!t) continue;
    if (t.startsWith('-') && t.length>1) neg.push(t.slice(1).toLowerCase());
    else if (/^[\p{L}_][\p{L}\p{N}_ -]{0,39}=/u.test(t)) pos.push({field:t.slice(0,t.indexOf('=')).trim(),value:t.slice(t.indexOf('=')+1).trim().toLowerCase()});
    else pos.push({word:t.toLowerCase()});
  }
  return pos.length || neg.length ? {pos,neg} : null;
}

// Runs synchronously in a single document. Count visible matches independently
// of the returned window. "None", empty strings and absent fields stay distinct.
function collectRecords({selector,fields,offset,max,next,stamp,budget,filter}) {
  if (stamp && !window.__cbContent?.unchanged?.(stamp)) return {changed:true};
  const excluded='script,style,noscript,template,textarea,input,select,option,iframe,[hidden],[inert],[aria-hidden=true],[contenteditable]:not([contenteditable=false])';
  const visible=e=>!e.closest(excluded) && e.getClientRects().length && getComputedStyle(e).visibility==='visible';
  const all=(root,css)=>{
    try { return root.querySelectorAll(css); }
    catch { throw new Error('Invalid CSS selector: '+css.slice(0,100)); }
  };
  // 0.5.30: a field written as visible label text ("Current serial", "Status:") reads the value next to the
  // label when the text is not CSS or the CSS matches nothing: dt→dd, th/td→next cell, "Label: value".
  const textLike=css=>/^[\p{L}\p{N}][\p{L}\p{N} _'’\/%-]*:?$/u.test(css) && /\p{L}/u.test(css);
  const clip=v=>String(v).replace(/\s+/g,' ').trim();
  const labelValue=(root,label)=>{
    const want=clip(label.replace(/:$/,'')).toLowerCase();
    for (const e of root.querySelectorAll('dt,th,td,label,span,div,p,li,b,strong,em,h2,h3,h4,h5,h6')) {
      if (!visible(e)) continue;
      const t=clip(e.innerText ?? e.textContent).toLowerCase();
      if (t===want || t===want+':') {
        let v=e.nextElementSibling;
        if (e.tagName==='DT') while (v && v.tagName!=='DD') v=v.nextElementSibling;
        if (v && visible(v)) return clip(v.innerText ?? v.textContent);
      } else if (t.startsWith(want+':') && t.length<=want.length+201) return clip(e.innerText ?? e.textContent).slice(want.length+1).trim();
    }
    return null;
  };
  // Validate relative selectors even when there are no rows.
  const test=document.createElement('div');
  for(const [,css] of fields) { try { all(test,css); } catch (e) { if (!textLike(css)) throw e; } }
  const rows=[],missing={},multiple={},labels={};
  let found=0,used=0,stopped='',scanned=0;
  const candidates=all(document,selector);
  if (candidates.length>20000) throw new Error('More than 20000 matches. Narrow the row selector.');
  const low=v=>v==null?'':String(v).replace(/\s+/g,' ').trim().toLowerCase();
  const keep=row=>!filter || ((!filter.pos.length || filter.pos.some(p=>p.word!==undefined
      ? Object.values(row).some(v=>low(v).includes(p.word)) : Object.hasOwn(row,p.field) && low(row[p.field])===p.value)) &&
    !filter.neg.some(w=>Object.values(row).some(v=>low(v).includes(w))));
  if (filter) for (const p of filter.pos) if (p.field!==undefined && !fields.some(([k])=>k===p.field))
    throw new Error('filter field "'+p.field+'" is not in fields');
  for(const el of candidates){
    if (!visible(el)) continue;
    scanned++;
    const row={},absent=[],many=[],labelled=[];
    for(const [key,css,attr] of fields){
      let nodes=[];
      try { nodes=css===':scope' ? [el] : Array.from(all(el,css)).filter(visible); } catch (e) { if (!textLike(css)) throw e; }
      // 0.5.31: a field naming the row element itself ("body" with one row per page) reads the row
      try { if (!nodes.length && css!==':scope' && el.matches(css)) nodes=[el]; } catch {}
      const first=nodes[0];
      if (nodes.length>1) many.push(key);
      let value=!first ? null : attr ? first.getAttribute(attr) : first.innerText ?? first.textContent;
      if (value==null && !attr && textLike(css)) {
        value=labelValue(el,css);
        if (value!=null) labelled.push(key);
      }
      if (value==null) absent.push(key);
      row[key]=value??null;
    }
    if (!keep(row)) continue;
    if (found++<offset || stopped || rows.length===max) continue;
    const size=JSON.stringify(row).length+1;
    if (used+size>budget){
      stopped=rows.length?'output limit':'row too large, select fewer fields';
      continue;
    }
    used+=size;
    rows.push(row);
    for(const key of absent) missing[key]=(Object.hasOwn(missing,key)?missing[key]:0)+1;
    for(const key of many) multiple[key]=(Object.hasOwn(multiple,key)?multiple[key]:0)+1;
    for(const key of labelled) labels[key]=(Object.hasOwn(labels,key)?labels[key]:0)+1;
  }
  const returned=rows.length;
  const result={found,offset,returned,rows,missing};
  // 0.5.31: say why nothing useful came back instead of an empty success
  if (!scanned) result.note='No visible element matches selector "'+String(selector).slice(0,80)+'"';
  else if (!found && filter) result.note='No row passes the filter ('+scanned+' rows scanned)';
  else if (rows.length && rows.every(r=>Object.values(r).every(v=>v==null))) result.note='Every field is null: field selectors are relative to each row (use :scope for the row itself, or visible label text)';
  if (filter) result.scanned=scanned;
  if(Object.keys(multiple).length) result.multipleFirstUsed=multiple;
  if(Object.keys(labels).length) result.valueNextToLabel=labels;
  if (offset+returned<found && returned) result.nextOffset=offset+returned;
  if (stopped) result.stopped=stopped;
  if (next) {
    // 0.5.30: next may be CSS, :has-text("…")/:contains("…")/text=… or the plain link text, or a comma list of these
    const parts=[];
    let depth=0,quote='',cur='';
    for (const ch of next) {
      if (quote) { if (ch===quote) quote=''; }
      else if (ch==='"' || ch==="'") quote=ch;
      else if (ch==='(' || ch==='[') depth++;
      else if (ch===')' || ch===']') depth--;
      if (ch===',' && !depth && !quote) { parts.push(cur); cur=''; } else cur+=ch;
    }
    parts.push(cur);
    const anchors=()=>Array.from(document.querySelectorAll('a[href]')).filter(visible);
    const text=a=>low(a.innerText || a.textContent);
    let links=[];
    for (const raw of parts.map(x=>x.trim()).filter(Boolean)) {
      const m=/^(?:a)?\s*(?::has-text|:contains)\((['"])(.*)\1\)\s*$|^text=(.+)$/i.exec(raw);
      let txt=m ? (m[2] ?? m[3]).trim() : null, hits=[];
      if (txt===null) { try { hits=Array.from(document.querySelectorAll(raw)).filter(visible); } catch { txt=raw; } }
      // valid CSS that matches nothing ("Next page" parses as two type selectors): try it as link text
      if (txt===null && !hits.length && !/[.#\[\]>:=]/.test(raw)) txt=raw;
      if (txt!==null) {
        const t=low(txt);
        hits=anchors().filter(a=>text(a)===t);
        // :has-text and a plain word also match a longer link text ("Next" → "Next page")
        if (!hits.length && t) hits=anchors().filter(a=>text(a).includes(t));
      }
      links.push(...hits);
    }
    links=[...new Set(links)];
    if (!links.length) result.nextMissing=true;
    // the same link repeated (pagination above and below the list) is not ambiguous
    if (new Set(links.map(a=>a.href)).size>1) result.stopped='ambiguous next link';
    else if (links.length) {
      const a=links[0];
      if (!a.matches('a[href]') || a.closest('form') || a.matches('[onclick],[download],[role=button]')) result.stopped='next must be a plain link';
      else if(!a.matches('[aria-disabled=true],.disabled')) result.next=a.href;
    }
  }
  return result;
}

function safeTarget(session,raw,origin) {
  const u=new URL(raw);
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.hash || u.href.length>1024 ||
      (origin && u.origin!==origin) ||
      /delete|remove|log.?out|sign.?out|checkout|payment|subscribe|confirm|token|password/i.test(decodeURIComponent(u.pathname+u.search)))
    throw new Error('Only same-origin HTTP(S) reading links without credentials, actions or fragments');
  return session.checkUrl(u.href);
}

async function collect(session,page,args) {
  const source=page.url();
  const refused=()=>session.net.get(page)?.refused || session.delayed.get(page)?.startsWith('Content pending');
  const ch=await session.challenge(page);
  if (!/^https?:/.test(source) || !session.allowedUrl(source) || refused() || ch?.err || ch?.block)
    throw new Error('Page unavailable, pending or verification required');
  const result=await page.evaluate(collectRecords,args);
  if (source!==page.url() || refused()) throw new Error('Page changed or refused');
  session.stats.observations++;
  return {source,...result};
}

async function many(session,o,args) {
  if (session.cfg.mode!=='launch') throw new Error('Multi-page reads require launch mode');
  if (o.offset || o.fresh) throw new Error('Use offset or fresh on a single page');
  if (o.urls!==undefined) {
    if (o.url!==undefined || o.next!==undefined || o.pages!==undefined || !Array.isArray(o.urls) || !o.urls.length || o.urls.length>MAX_PAGES)
      throw new Error('Use either 1–'+MAX_PAGES+' urls or url + next + pages');
  } else if(!o.url || !o.next?.trim() || o.next.length>256 || !Number.isInteger(o.pages) || o.pages<2 || o.pages>MAX_PAGES) {
    throw new Error('Pagination needs url, next (CSS or link text) and pages (2–'+MAX_PAGES+')');
  }
  // 0.5.31: relative links (as shown by the index page) resolve against the open tab
  const base=session.page && !session.page.isClosed() && /^https?:/.test(session.page.url()) ? session.page.url() : undefined;
  const abs=raw=>{ try { return new URL(String(raw),base).href; } catch { throw new Error('Invalid URL: '+String(raw).slice(0,80)+(base?'':' (relative links need an open page)')); } };
  const list=(o.urls || [o.url]).map(abs);
  const origin=new URL(list[0]).origin;
  const queue=list.map(url=>safeTarget(session,url,origin));
  if(new Set(queue).size!==queue.length) throw new Error('Duplicate URL');
  const out={staticHTML:true,pages:[],found:0,returned:0};
  const end=Date.now()+55000;
  for(let i=0;i<queue.length;i++) {
    const url=queue[i];
    let page;
    try {
      const budget=18000-JSON.stringify(out).length;
      if (budget<1000 || Date.now()>end) {out.stopped='batch limit';out.resume=url;break;}
      page=await session.bgPage();
      session.stats.loads++;
      const final=await loadStaticDocument(session,page,url,{bypass:await session.policy.bypassFor(url,o.fresh),follow:false});
      // 0.5.33 rule, kept: the batch stores nothing, so only a "private" answer that is personal (it went with a cookie or an
      // authorization header) or also no-store is refused; a no-store page sent to everyone is read for this call
      const dp=session.docPrivacy.get(page), v=await session.policy.verdict(page);
      if (dp?.priv && (dp.noStore || v.reasons.includes('cookie') || v.reasons.includes('authorization'))) throw new Error('Private response');
      const part=await collect(session,page,{...args,budget,next:o.next});
      // 0.5.34: the copy moved after the load (meta refresh): never read from the browser's error page or another page
      if(page.url()!==final){const b=staticRefused(page);throw b?session.outsideError(url,b,'navigation'):new Error('static copy of '+url+': the page moved after loading');}
      const next=part.next, nextMissing=part.nextMissing;
      delete part.next;
      delete part.nextMissing;
      out.pages.push(part);
      out.found+=part.found;
      out.returned+=part.returned;
      if (part.stopped || part.nextOffset!=null || !part.found) {
        out.stopped=part.stopped || (part.found?'row limit':'no visible rows');
        out.resume=url;
        break;
      }
      if(i===0 && o.next!==undefined && nextMissing){
        out.stopped='next "'+o.next.slice(0,60)+'" matched no visible link on the first page';
        break;
      }
      if(next){
        const target=safeTarget(session,next,origin);
        if(queue.includes(target)){out.stopped='pagination loop';break;}
        if(queue.length>=o.pages){out.stopped='page limit';out.resume=target;break;}
        queue.push(target);
      }
    } catch(e) {
      out.stopped=String(e.message).split('\n')[0].slice(0,180);
      out.failedAt=url;
      break;
    } finally {if(page)await session.bgClose(page);}
  }
  if(o.urls)out.requested=o.urls.length;
  // 0.5.30: nothing read is an error, not an empty success
  if(!out.pages.length) throw new Error('No page read: '+(out.stopped || 'unknown reason')+(out.failedAt?' at '+out.failedAt:''));
  return JSON.stringify(out);
}

export async function readRecords(session,o){
  const fields=parse(o);
  const args={selector:o.selector?.trim() || 'body',fields,offset:o.offset??0,max:Math.min(o.max||100,400),budget:18000,filter:parseFilter(o.filter)};
  if(o.urls!==undefined || o.next!==undefined || o.pages!==undefined) return many(session,o,args);
  const url=o.url===undefined?null:session.checkUrl(o.url,{strip:true});
  if(url && (new URL(url).username || new URL(url).password)) throw new Error('URL credentials are not allowed');
  const tab=session.page;
  if(!url){
    if(!tab || tab.isClosed())throw new Error('Pass url or open a page first');
    const data=await collect(session,tab,args);
    if(tab!==session.page)throw new Error('Active tab changed');
    return JSON.stringify(data);
  }
  // Match the interactive read semantics: the live tab, with its filters, only while its document may be reused (0.5.34,
  // Codex 21/12: never with fresh:true, never a no-store or private page); otherwise the records come from the address.
  const acted=session.actedOn(url);
  if(acted && await session.tabServes(url,o.fresh)){
    const data=await collect(session,tab,args);
    if(tab!==session.page || tab.url()!==url)throw new Error('Active tab changed');
    return JSON.stringify(data);
  }
  // 0.5.34 (Codex, 21/12): records from the address after an action on the tab say so, as the text modes do
  const out=(data)=>JSON.stringify(acted?{note:session.bypassNote(!!o.fresh),...data}:data);
  const stamp=session.opened;
  if(!o.fresh && stamp?.url===url && session.canReadOpened(stamp) && await session.policy.valid(stamp.stamp,url) && (await session.policy.verdict(stamp.page)).ok){
    const {mut,revision,originTime}=stamp;
    const data=await collect(session,tab,{...args,stamp:{url,mut,revision,originTime}});
    if(!data.changed && session.canReadOpened(stamp)){
      session.stats.tabReads++;
      return out(data);
    }
  }
  if(o.fresh){
    session.policy.fresh(url);
    session.cache.delete(url);
    session.pendingReads.delete(url);
    if (session.opened?.url===url) session.opened=null;
  }
  const page=await session.loadReadPage(url,!!o.fresh,{watch:session.atTab(url)});
  try {
    // 0.6.0: the open tab is at this address: the page gets the time to give what the tab gives; what still differs is said
    const gap=await session.asTab(page,url,!!o.fresh,(p)=>p.evaluate(collectRecords,args));
    const data=await collect(session,page,args);
    return gap && !acted ? JSON.stringify({note:session.gapNote(),...data}) : out(data);
  }
  finally {await session.bgClose(page);}
}
