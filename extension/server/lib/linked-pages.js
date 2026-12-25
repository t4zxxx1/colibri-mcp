import { readTextInPage } from './page-script.js';
import { windowFor } from './reading.js';

// Experimental foreground operation. Only the exact visible links requested
// by the caller are eligible. No discovery, pagination, retries or form actions.
export async function readLinkedPages(session, options) {
  const {urls,selector,mode='text',max=600}=options;
  const page=session.page;
  if (!session.cfg.readBatch || session.cfg.mode!=='launch') throw new Error('Requires CB_READ_BATCH=1 in launch mode');
  if (!Array.isArray(urls) || !urls.length || urls.length>5 || mode!=='text' || !selector?.trim() ||
      Object.keys(options).some(k=>options[k]!=null && !['urls','selector','mode','max'].includes(k)) ||
      !Number.isInteger(max) || max<1 || max>1500) throw new Error('Use 1–5 urls with text selector and max 1–1500');
  if (!page || page.isClosed() || !/^https?:/.test(page.url()) || !session.allowedUrl(page.url()) ||
      session.net.get(page)?.refused || (await session.challenge(page))?.block) throw new Error('Open an accessible source page first');
  const source=page.url();
  const targets=urls.map(value=>{
    const url=new URL(value,source);
    if (url.origin!==new URL(source).origin || url.username || url.password || url.search || url.hash ||
        url.href===source || /(?:delete|remove|log.?out|sign.?out|checkout|payment|subscribe|confirm|token|password)/i.test(decodeURIComponent(url.pathname)))
      throw new Error('Only same-origin detail links without query or fragment');
    return session.checkUrl(url.href);
  });
  if (new Set(targets).size!==targets.length) throw new Error('Duplicate link');
  const visible=await page.evaluate(({source,targets})=>{
    if (location.href!==source || document.querySelector('input[type=password],dialog[open],[aria-modal=true]')) return false;
    const pending=new Set(targets);
    for (const el of document.links) {
      if (!pending.has(el.href) || el.closest('[hidden],[inert],[aria-hidden=true],form') ||
          el.matches('[download],[onclick],[role=button]') || !el.getClientRects().length ||
          getComputedStyle(el).visibility!=='visible') continue;
      pending.delete(el.href);
    }
    return !pending.size;
  },{source,targets});
  if (!visible) throw new Error('Each URL must be a visible link on the current page');
  const win=windowFor({selector,max,en:session.cfg.readEnglish});
  const rows=[];
  const end=Date.now()+55000;
  for (const url of targets) {
    if (session.page!==page || page.url()!==source || Date.now()>end) {
      rows.push('Stopped: source changed or time limit');
      break;
    }
    const p=await session.bgPage();
    try {
      const final=await loadStaticDocument(session,p,url,{bypass:await session.policy.bypassFor(url,false),follow:false});
      const data=await p.evaluate(readTextInPage,{...win.args,visibleOnly:true});
      if (p.url()!==final || session.net.get(p)?.refused) throw new Error('Page changed or refused');
      rows.push(url+'\n'+(data.err?'[missing] '+data.err:win.format(data)));
      session.stats.observations++;
    } catch (error) {
      rows.push(url+'\nStopped: '+String(error.message).split('\n')[0].slice(0,160));
      break;
    } finally { await session.bgClose(p); }
  }
  return '[static HTML only, no external CSS or scripts]\n'+rows.join('\n');
}

// 0.5.34: the host refused by the last static load of a tab (a meta refresh after the load is refused too)
const refusals=new WeakMap();
// the target of a redirect that is not followed, without query and fragment (they may carry tokens)
const noQuery=(x)=>{ try { const v=new URL(x); return /^https?:$/.test(v.protocol) ? v.origin+v.pathname : v.protocol; } catch { return String(x).split(/[?#]/)[0]; } };
export const staticRefused=(p)=>refusals.get(p)?.()||'';
export async function loadStaticDocument(session,p,url,{bypass=false,follow=true}={}) {
  // Static, single-document mode: scripts off, no subresources. 0.5.34: redirects of the main document are followed
  // (relative ones too) while every hop is inside the allowed domains, at most 10 hops, no address twice; a hop outside
  // them is refused before any request is sent to it. bypass: the document skips the browser's HTTP cache.
  // follow:false (groups of linked pages and record batches, as in 0.5.33): no redirect is followed, no request to its target.
  const client=await p.context().newCDPSession(p);
  await client.send('Emulation.setScriptExecutionDisabled',{value:true});
  const tree=await client.send('Page.getFrameTree').catch(()=>null);
  const mainId=tree?.frameTree?.frame?.id;
  const seen=new Set();
  let refused=null, loop=null, many=false, redir=null;
  refusals.set(p,()=>refused);
  client.on('Fetch.requestPaused',({requestId,request,resourceType,frameId})=>{
    let permit=resourceType==='Document' && request.method==='GET' && (!mainId || frameId===mainId) && /^https?:/i.test(request.url);
    if (permit && !follow && seen.size) { permit=false; if (session.allowedUrl(request.url)) redir=request.url; else refused=request.url; }
    else if (permit && seen.has(request.url)) { permit=false; loop=request.url; }
    else if (permit && seen.size>10) { permit=false; many=true; }
    else if (permit && !session.allowedUrl(request.url)) { permit=false; refused=request.url; }
    if (permit) seen.add(request.url);
    let output;
    if (!permit) output=client.send('Fetch.failRequest',{requestId,errorReason:'BlockedByClient'});
    else if (bypass) {
      const headers=Object.entries(request.headers||{}).filter(([k])=>!/^(cache-control|pragma)$/i.test(k)).map(([name,value])=>({name,value:String(value)}));
      headers.push({name:'Cache-Control',value:'no-cache'},{name:'Pragma',value:'no-cache'});
      output=client.send('Fetch.continueRequest',{requestId,headers});
    } else output=client.send('Fetch.continueRequest',{requestId});
    output.catch(()=>{});
  });
  await client.send('Fetch.enable',{patterns:[{urlPattern:'*',requestStage:'Request'}]});
  let response, mainStatus=0, mainRetry='';
  const onResp=(r)=>{ try { if (r.request().isNavigationRequest() && r.frame()===p.mainFrame()) { mainStatus=r.status(); mainRetry=r.headers()['retry-after']||''; } } catch {} };
  p.on('response',onResp);
  try { response=await p.goto(url,{waitUntil:'domcontentloaded',timeout:10000}); }
  catch (e) {
    p.off('response',onResp);
    if (refused) throw session.outsideError(url,refused);
    if (redir) throw new Error('HTTP redirect to '+noQuery(redir)+' not followed (a group reads only the linked addresses)');
    // 0.5.34: a 403/429 with an empty body: the status comes from the response, one request only
    if (mainStatus===403 || mainStatus===429) throw session.refusedError(mainStatus,url,mainRetry);
    if (loop) throw session.redirectError('loop',url,loop,seen.size);
    if (many) throw session.redirectError('many',url,url,seen.size);
    throw e;
  }
  const st=response?.status() || 0;
  if (st===403 || st===429) throw session.refusedError(st,p.url()||url,response.headers()['retry-after']);
  // 0.5.34: the page then moved by meta refresh to an excluded host: say so, not "page unavailable"
  if (refused) throw session.outsideError(url,refused,'navigation');
  if (!response?.ok()) throw new Error('HTTP '+(st || 'unavailable')+' at '+url);
  p.off('response',onResp);
  const bad=!/^text\/html\b/i.test(response.headers()['content-type']||'') || session.net.get(p)?.refused || (await session.challenge(p))?.block;
  // 0.5.34: a meta refresh to an excluded host may be refused while the page is checked: say so, not "page unavailable"
  if (refused) throw session.outsideError(url,refused,'navigation');
  if (redir || (!follow && p.url()!==url)) throw new Error('HTTP redirect to '+noQuery(redir||p.url())+' not followed (a group reads only the linked addresses)');
  if (bad) throw new Error('Page unavailable, pending or verification required');
  return p.url();
}
