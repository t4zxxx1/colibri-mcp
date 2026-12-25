export function waitPattern(text) {
  // Avoid substring hits inside a different word after an action. Preserve
  // non-Latin substring matching where spaces need not delimit words.
  if (!/^[\p{Script=Latin}\d]+(?:\s+[\p{Script=Latin}\d]+)*$/u.test(text)) return text;
  return new RegExp('(?<![\\p{L}\\p{M}\\p{N}_])'+text.replace(/\s+/g,'\\s+')+'(?![\\p{L}\\p{M}\\p{N}_])','iu');
}

// A pending action can be consumed once within the same tab and document.
export class ActionWindow {
  clear(page) {
    if (!page || page===this.current?.page) this.current=null;
  }
  remember(page, before, visualDoc) {
    this.current={page,url:page.url(),before,visualDoc,until:Date.now()+15000};
  }
  get(page) {
    const item=this.current;
    if (item && page===item.page && !page.isClosed() && page.url()===item.url && Date.now()<item.until) return item;
    this.clear();
    return null;
  }
  consume(page) {
    const item=this.get(page);
    if (!item) return null;
    const before=item.before;
    item.before=null;
    return before;
  }
}

// Compare visible controls and short live messages in the same main document.
// Return observations only. Page-supplied names are never executed as actions.
export function controlChangeInPage({ before, timeout, hint, limited }) {
  const clean = s => (s || '').replace(/\s+/g,' ').trim().slice(0,120);
  const visible = el => !el.closest('[hidden],[inert],[aria-hidden=true]') &&
    el.getClientRects().length && getComputedStyle(el).visibility === 'visible';
  const controls = 'button,[role=button],input[type=button],input[type=submit],select';
  const messages = '[role=status],[role=alert],[aria-live=polite],output,[id$=message i],.status';
  function scan() {
    const values = [];
    for (const el of document.querySelectorAll(controls)) {
      if (el.matches(':disabled') || el.closest('[aria-disabled=true]') || !visible(el)) continue;
      const text = clean(el.getAttribute('aria-label') || el.labels?.[0]?.innerText ||
        (el.tagName==='INPUT' ? el.value : el.tagName==='SELECT' ? '' : el.innerText));
      if (text) values.push((el.tagName==='SELECT'?'select ':'button ')+JSON.stringify(text));
    }
    for (const el of document.querySelectorAll(messages)) {
      if (!visible(el) || el.querySelector('input,textarea,select,button,[contenteditable]')) continue;
      const text = clean(el.innerText);
      if (text && !/^(?:wait|loading|processing|pending|attendi|caricamento|in corso)\b/i.test(text))
        values.push('status '+JSON.stringify(text));
    }
    return {doc:performance.timeOrigin,values};
  }
  if (hint || limited) {
    if (document.querySelector('input[type=password],iframe,dialog[open],[aria-modal=true],[class*=captcha i]') ||
        document.querySelectorAll(controls+','+messages).length>32) return null;
    if (hint) return scan().values.slice(-5).join(' | ').slice(0,200);
  }
  if (!before) {
    const snapshot=scan();
    if (limited) {
      // Only visible, pre-existing navigation links can be stale matches.
      const links=document.querySelectorAll('nav a,aside a,[role=navigation] a,[role=menu] a');
      snapshot.nav=[];
      // Bound the text sent over CDP, not the DOM position of visible items.
      // Collapsed navigation trees can contain hundreds of hidden links.
      let remaining=32768;
      for (const a of links) {
        if (!a.getClientRects().length || !visible(a)) continue;
        const name = clean(a.innerText);
        if (!name) continue;
        remaining -= name.length+1;
        if (remaining<0) { snapshot.navOverflow=true; break; }
        snapshot.nav.push(name);
      }
    }
    return snapshot;
  }
  if (before.doc!==performance.timeOrigin) return 'Document changed. Check browse_view.';
  const seen = new Map();
  for (const s of before.values) seen.set(s,(seen.get(s)||0)+1);
  return new Promise(resolve=>{
    let scheduled;
    const observer = new MutationObserver(()=>{
      if (!scheduled) scheduled=setTimeout(check,60);
    });
    const timer=setTimeout(()=>finish(null),timeout);
    function finish(value) {
      observer.disconnect();
      clearTimeout(scheduled);
      clearTimeout(timer);
      resolve(value);
    }
    function check() {
      scheduled=null;
      const remaining=new Map(seen);
      const changes=[];
      for (const s of scan().values) {
        if (remaining.get(s)) remaining.set(s,remaining.get(s)-1);
        else changes.push(s);
      }
      if (changes.length) finish('New: '+changes.slice(0,4).join(' | '));
    }
    observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,
      attributeFilter:['class','style','hidden','disabled','aria-disabled','aria-label','aria-hidden','value','role','inert']});
    check();
  });
}
