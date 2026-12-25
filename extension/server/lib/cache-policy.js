// 0.5.34: one cache policy for every reuse point (ReadCache and its companion views, the lab's static and rendered copies,
// the clicked/scrolled states, the open tab, reads in flight, the recycled empty tab).
//
// A copy may be reused by a later call only when it is a public, anonymous answer:
//   - no Cache-Control no-store, private, no-cache or max-age=0 (also Pragma: no-cache), no Vary: * / Cookie / Authorization,
//     on the main document, on every frame document and on every xhr / fetch answer of the page (trackers excepted);
//   - no request of the page (document, frame, xhr, fetch) sent a Cookie or an Authorization header, no response set a cookie;
//   - still fresh: within Colibri's own limit and within max-age minus Age (or Expires);
//   - at reuse time the browser would still send no cookie to that address or to its redirect chain, and neither the identity
//     epoch of any site the page touched (redirect hops, frames, xhr / fetch), the
//     address's epoch (bumped by any later non-reusable answer for it or for a redirect alias) nor the context generation
//     (bumped by restart, reconnect, reset) changed since the copy was taken.
// Missing information means "read again". Only booleans, numbers and URLs are kept here: never cookie or header values.
export function parseCC(v) {
  const out = { noStore: false, private: false, noCache: false, maxAge: null, mustRevalidate: false, public: false };
  for (const part of String(v || '').toLowerCase().split(',')) {
    const [k, val] = part.split('=').map((x) => (x || '').trim().replace(/^"|"$/g, ''));
    if (k === 'no-store') out.noStore = true;
    else if (k === 'private') out.private = true;
    else if (k === 'no-cache') out.noCache = true;
    else if (k === 'max-age') { const n = parseInt(val, 10); out.maxAge = Number.isFinite(n) ? n : 0; }
    else if (k === 'must-revalidate' || k === 'proxy-revalidate') out.mustRevalidate = true;
    else if (k === 'public') out.public = true;
  }
  return out;
}

// Conservative site key: the last two labels of the host (an IP or a single label stays whole). Grouping more hosts than
// the real registrable domain only invalidates more, never less.
export function siteOf(u) {
  let h = '';
  try { h = new URL(u).hostname; } catch { return ''; }
  if (/^[\d.]+$/.test(h) || h.includes(':') || !h.includes('.')) return h;
  return h.split('.').slice(-2).join('.');
}

const strip = (u) => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return String(u || ''); } };
const TRACK = /google-analytics|googletagmanager|doubleclick|matomo|piwik|hotjar|clarity\.ms|facebook\.net|connect\.facebook|\/collect\?|newrelic|nr-data|sentry|bugsnag|datadog|cookiebot|iubenda|onetrust|recaptcha/i;
const COLIBRI_MS = 600000;

export class CachePolicy {
  constructor(session) {
    this.s = session;
    this.gen = 1;
    this.siteEpoch = new Map();
    this.urlEpoch = new Map();
    this.aliases = new Map();      // url -> Set of urls of the same redirect chain
    this.authSites = new Set();
    this.pages = new WeakMap();    // page -> meta of the current main document
  }

  epochSite(site) { return this.siteEpoch.get(site) || 0; }
  epochUrl(u) { return this.urlEpoch.get(strip(u)) || 0; }

  /** A new main-frame navigation starts: the page's meta is rebuilt from scratch. */
  begin(p, url) {
    const m = { url: strip(url), doc: null, deny: new Set(), pending: new Set(), chain: [strip(url)], stamp: this.stampFor(url), sites: new Map() };
    this.touch(m, url);
    this.pages.set(p, m);
    return m;
  }
  // every site a page touches (redirect hops, frames, xhr / fetch) is remembered with its identity epoch at that moment
  touch(m, url) {
    const site = siteOf(url);
    if (site && !m.sites.has(site)) m.sites.set(site, this.epochSite(site));
  }
  // trackers (analytics, error reporting, consent) are ignored, except as the main document of the page
  skip(type, url, main) { return !/^(document|xhr|fetch)$/.test(type) || (!main && TRACK.test(url)); }
  meta(p) { return this.pages.get(p) || null; }
  stampFor(url) {
    const site = siteOf(url);
    return { gen: this.gen, site, siteEpoch: this.epochSite(site), urlEpoch: this.epochUrl(url), at: Date.now() };
  }
  deny(p, why) { const m = this.pages.get(p); if (m) m.deny.add(why); }

  /** Every request of a tracked page: a Cookie or an Authorization header makes the page's copies non-reusable. */
  onRequest(p, req) {
    let type = '';
    try { type = req.resourceType(); } catch { return; }
    let main = false;
    try { main = type === 'document' && req.isNavigationRequest() && req.frame() === p.mainFrame(); } catch {}
    if (this.skip(type, req.url(), main)) return;
    let first = true;
    try { first = !req.redirectedFrom(); } catch {}
    if (main && first) this.begin(p, req.url());
    const m = this.pages.get(p);
    if (!m) return;
    this.touch(m, req.url());
    const site = siteOf(req.url());
    const job = req.allHeaders().then((h) => {
      if (h.cookie) m.deny.add('cookie');
      if (h.authorization) { m.deny.add('authorization'); if (!this.authSites.has(site)) { this.authSites.add(site); this.bumpSite(site); } }
    }).catch(() => m.deny.add('headers unknown')).finally(() => m.pending.delete(job));
    m.pending.add(job);
  }

  /** Every response of a tracked page. */
  onResponse(p, r) {
    let req, type = '';
    try { req = r.request(); type = req.resourceType(); } catch { return; }
    let main = false;
    try { main = type === 'document' && req.frame() === p.mainFrame(); } catch {}
    if (this.skip(type, r.url(), main)) return;
    const m = this.pages.get(p);
    const status = r.status();
    const job = r.allHeaders().then((h) => {
      if (h['set-cookie']) {
        if (m) m.deny.add('set-cookie');
        this.bumpSite(siteOf(r.url()));
      }
      if (status >= 300 && status < 400) return;
      const cc = parseCC(h['cache-control']);
      const vary = String(h.vary || '').toLowerCase();
      const why = cc.noStore ? 'no-store' : cc.private ? 'private' : cc.noCache || /no-cache/i.test(h.pragma || '') ? 'no-cache'
        : cc.maxAge === 0 ? 'max-age=0' : /\*|cookie|authorization/.test(vary) ? 'vary' : '';
      // xhr / fetch: data shown in the rendered page; an answer that may not be stored keeps the page's copy from being stored
      if (type !== 'document') { if (why && m) m.deny.add(type + ' ' + why); return; }
      if (why) {
        if (m) m.deny.add((main ? '' : 'frame ') + why);
        // a later answer that may not be reused drops every copy of that address (and of its redirect chain)
        this.invalidate(r.url());
        if (main) for (const u of this.chainOf(req)) this.invalidate(u);
      }
      if (main && m) {
        let ttl = COLIBRI_MS;
        const age = Math.max(0, parseInt(h.age || '0', 10) || 0);
        if (cc.maxAge !== null) ttl = Math.min(ttl, (cc.maxAge - age) * 1000);
        else if (h.expires) {
          const exp = Date.parse(h.expires), date = Date.parse(h.date || '') || Date.now();
          ttl = Number.isFinite(exp) ? Math.min(ttl, exp - date - age * 1000) : 0;
        }
        if (ttl <= 0) m.deny.add('expired');
        m.doc = { url: strip(r.url()), status, ttl };
        if (status < 200 || status >= 300) m.deny.add('status ' + status);
        const chain = this.chainOf(req);
        m.chain = chain;
        if (chain.length > 1) this.link(chain);
      }
    }).catch(() => { if (m) m.deny.add('headers unknown'); }).finally(() => m?.pending.delete(job));
    if (m) m.pending.add(job);
  }

  chainOf(req) {
    const out = [];
    try { for (let x = req; x; x = x.redirectedFrom()) out.push(strip(x.url())); } catch {}
    return out;
  }
  link(urls) {
    const all = new Set(urls);
    for (const u of urls) for (const a of this.aliases.get(u) || []) all.add(a);
    for (const u of all) this.aliases.set(u, all);
  }

  /** Decision for the page as it is now (waits for header checks still running, at most 2 s). */
  async verdict(p) {
    const m = this.pages.get(p);
    if (!m) return { ok: false, reasons: ['unknown'], stamp: null };
    if (m.pending.size) await Promise.race([Promise.all([...m.pending]), new Promise((r) => setTimeout(r, 2000))]);
    const reasons = [...m.deny];
    if (m.pending.size) reasons.push('headers pending');
    if (!m.doc) reasons.push('no document');
    const urls = [...new Set([m.url, ...(m.doc ? [m.doc.url] : []), ...(m.chain || []), strip(p.url())])].filter((u) => /^https?:/i.test(u));
    let cookies = 0;
    try { cookies = (await this.s.ctx.cookies(urls)).length; } catch { reasons.push('cookies unknown'); }
    if (cookies) reasons.push('cookie');
    for (const site of m.sites.keys()) if (this.authSites.has(site)) reasons.push('authorization');
    const s = m.stamp;
    if (!s || s.gen !== this.gen || s.siteEpoch !== this.epochSite(s.site) || s.urlEpoch !== this.epochUrl(m.url) ||
        [...m.sites].some(([site, e]) => this.epochSite(site) !== e)) reasons.push('changed while loading');
    const ok = !reasons.length;
    let stamp = null;
    if (ok) {
      const epochs = {};
      for (const u of new Set([m.url, m.doc.url, ...(m.chain || [])])) epochs[u] = this.epochUrl(u);
      stamp = { ...s, ttl: m.doc.ttl, epochs, sites: Object.fromEntries(m.sites) };
    }
    return { ok, reasons: [...new Set(reasons)], stamp };
  }

  /** May a copy taken with `stamp` serve a new request for `url` now? */
  async valid(stamp, url) {
    if (!stamp || stamp.gen !== this.gen) return false;
    if (Date.now() - stamp.at >= Math.min(COLIBRI_MS, stamp.ttl ?? 0)) return false;
    const site = siteOf(url);
    if (site !== stamp.site || stamp.siteEpoch !== this.epochSite(site) || this.authSites.has(site)) return false;
    const epochs = stamp.epochs || {};
    if (!(strip(url) in epochs)) return false;
    for (const [u, e] of Object.entries(epochs)) if (this.epochUrl(u) !== e) return false;
    for (const [x, e] of Object.entries(stamp.sites || {})) if (this.epochSite(x) !== e || this.authSites.has(x)) return false;
    try { if ((await this.s.ctx.cookies([...new Set([url, ...Object.keys(epochs)])])).length) return false; } catch { return false; }
    return true;
  }

  /** Drop every copy of an address and of its redirect chain, in every reuse point; bump its epoch. */
  invalidate(url) {
    this.bound();
    const u = strip(url);
    const all = new Set([u, ...(this.aliases.get(u) || [])]);
    for (const x of all) {
      this.urlEpoch.set(x, (this.urlEpoch.get(x) || 0) + 1);
      this.purge(x);
    }
  }
  purge(u) {
    const s = this.s;
    s.cache?.delete(u);
    for (const k of [...(s.cache?.keys() || [])]) if (strip(k) === u) s.cache.delete(k);
    s.labCache?.delete(u);
    s.labCache?.delete('rendered|' + u);
    if (s.labCollect && strip(s.labCollect.key.split('|')[0]) === u) s.labCollect = null;
    if (s.opened && strip(s.opened.url) === u) s.opened = null;
  }
  /** fresh:true on an address: every copy of it, in every mode, goes. */
  fresh(url) { this.invalidate(url); this.s.pendingReads?.delete(url); }

  /** A cookie was set or removed (login, logout, consent…) or an Authorization header appeared on a site. */
  bumpSite(site) {
    if (!site) return;
    this.bound();
    this.siteEpoch.set(site, this.epochSite(site) + 1);
    const s = this.s;
    // copies of that site go now (they would fail the epoch check anyway); the recycled tab keeps no state across identities
    for (const k of [...(s.cache?.keys() || [])]) if (siteOf(k) === site) s.cache.delete(k);
    for (const k of [...(s.labCache?.keys() || [])]) if (siteOf(k.replace(/^rendered\|/, '')) === site) s.labCache.delete(k);
    if (s.labCollect && siteOf(s.labCollect.key.split('|')[0]) === site) s.labCollect = null;
    if (s.opened && siteOf(s.opened.url) === site) s.opened = null;
    if (s.idleRead && s.idleRead.origin && siteOf(s.idleRead.origin) === site) {
      const p = s.idleRead.page;
      s.idleRead = null;
      s.inUse?.delete(p);
      p.close().catch(() => {});
    }
  }

  // the address epochs live as long as the session: past a size limit they start over (a new generation invalidates every
  // copy, so forgetting old epochs can never make an old copy valid again). Site epochs stay: they also decide whether a
  // document skips the browser's HTTP cache, and there is one per site, not per address.
  bound() {
    if (this.urlEpoch.size < 20000 && this.aliases.size < 20000) return;
    this.newGeneration();
    this.urlEpoch.clear();
  }

  /** Restart, reconnect, reset: nothing taken before may be reused. */
  newGeneration() {
    this.gen++;
    this.aliases.clear();
    const s = this.s;
    s.labCache?.clear?.();
    s.labCollect = null;
  }

  /** Should the document of a read made now skip Chrome's own HTTP cache? fresh, cookies to send, or a site whose identity changed. */
  async bypassFor(url, fresh) {
    if (fresh) return true;
    const site = siteOf(url);
    if (this.epochSite(site) > 0 || this.authSites.has(site)) return true;
    try { return (await this.s.ctx.cookies(url)).length > 0; } catch { return true; }
  }
}
