// Passi di browse_do scritti in forme non standard: i modelli piccoli (es. Haiku) scrivono spesso
// {"name":"click","target":"e18"}, "click:e18" o solo il bersaglio {"name":"Cerca","role":"button"}.
// Senza questa normalizzazione zod toglie le chiavi sconosciute e il passo arriva vuoto ("azione non riconosciuta"):
// un giro perso per ogni errore. Le regole sono prudenti: si riscrive solo quando l'intenzione e' chiara,
// e il passo riscritto porta una nota (campo fixed) che la risposta riporta con la forma giusta.

export const ACTIONS = ['click', 'fill', 'type', 'select', 'check', 'press', 'pick', 'hover', 'scroll', 'wait', 'waitFor', 'goto', 'back', 'tab', 'upload', 'dialog', 'find', 'read'];
export const isScrollAll = (s) => typeof s === 'string' && /^(all|end|load ?all|infinite|everything|until end|fino in fondo|tutto)$/i.test(s.trim());
const ALIAS = {
  navigate: 'goto', open: 'goto', visit: 'goto', go: 'goto', goto_url: 'goto',
  input: 'fill', set: 'fill', enter: 'fill', fill_in: 'fill', settext: 'fill',
  choose: 'select', selectoption: 'select', select_option: 'select',
  tap: 'click', press_key: 'press', key: 'press', keypress: 'press',
  waitfor: 'waitFor', wait_for: 'waitFor', waitfortext: 'waitFor',
  gettext: 'read', extract: 'read',
};
const verbOf = (v) => {
  if (typeof v !== 'string') return null;
  const k = v.trim();
  if (ACTIONS.includes(k)) return k;
  const l = k.toLowerCase();
  return ACTIONS.find((a) => a.toLowerCase() === l) || ALIAS[l.replace(/[\s-]+/g, '_')] || null;
};
// azioni che agiscono su un elemento della pagina (un passo di solo bersaglio prima di una di queste e' un'annotazione)
const TARGETED = ['click', 'fill', 'type', 'select', 'check', 'pick', 'hover', 'upload'];
const REF = /^e\d+$/;
// nella nota il verbo va per primo, come nella forma da imparare
const show = (o) => {
  if (!o || typeof o !== 'object') return JSON.stringify(o).slice(0, 120);
  const k = Object.keys(o).sort((x, y) => (ACTIONS.includes(y) ? 1 : 0) - (ACTIONS.includes(x) ? 1 : 0));
  return JSON.stringify(Object.fromEntries(k.map((x) => [x, o[x]]))).slice(0, 120);
};

function targetOf(o, useName) {
  for (const k of ['target', 'ref', 'selector', 'element', 'label']) {
    if (typeof o[k] === 'string' && o[k].trim()) return o[k];
    if (o[k] && typeof o[k] === 'object') return o[k];
  }
  if (useName && typeof o.name === 'string' && o.name.trim()) {
    if (REF.test(o.name.trim())) return o.name.trim();
    const t = { name: o.name };
    if (typeof o.role === 'string') t.role = o.role;
    if (typeof o.row === 'string') t.row = o.row;
    if (Number.isInteger(o.n)) t.n = o.n;
    return Object.keys(t).length === 1 ? o.name : t;
  }
  return undefined;
}
const CONSUMED = ['action', 'verb', 'op', 'cmd', 'command', 'ref', 'selector', 'element', 'label', 'name', 'role', 'row', 'n', 'value', 'ms', 'url', 'key', 'direction', 'mode'];

// passo con un verbo in una chiave sbagliata: {action|verb|op|cmd|command|name|type: "click", target|ref: ...}
function fromVerb(o) {
  let key = ['action', 'verb', 'op', 'cmd', 'command'].find((k) => verbOf(o[k]));
  const args = ['target', 'ref', 'selector', 'element', 'text', 'option', 'url', 'ms', 'key', 'value', 'query', 'mode', 'direction', 'file'].some((k) => o[k] !== undefined);
  // name e type sono anche campi veri (nome dell'elemento, azione type): valgono come verbo solo con un argomento accanto
  if (!key && verbOf(o.name) && args && o.role === undefined) key = 'name';
  // verbi che non vogliono un bersaglio ({"name":"scroll"}, {"name":"back"}): name e' il verbo anche da solo
  // (solo minuscolo esatto: {"name":"Back"} resta il clic sul pulsante "Back" della pagina)
  if (!key && ['scroll', 'wait', 'back'].includes(o.name) && o.role === undefined) key = 'name';
  if (!key && verbOf(o.type) && verbOf(o.type) !== 'type' && ['target', 'ref', 'selector', 'element'].some((k) => o[k] !== undefined)) key = 'type';
  if (!key) return null;
  const act = verbOf(o[key]);
  const out = {};
  for (const [k, v] of Object.entries(o)) if (k !== key && !CONSUMED.includes(k) && k !== 'target') out[k] = v;
  const t = targetOf(o, key !== 'name');
  const first = (...vs) => vs.find((v) => v !== undefined && v !== null && v !== '');
  switch (act) {
    case 'wait': {
      const w = first(o.ms, o.value, o.target, o.time, o.duration, 'idle');
      out.wait = w === 'change' ? w : typeof w === 'number' ? w : /^\d+$/.test(String(w).trim()) ? Number(w) : 'idle';
      delete out.time; delete out.duration;
      break;
    }
    case 'waitFor': if (o.role) out.role = o.role; out.waitFor = String(first(o.text, o.value, o.target, '')); delete out.text; break;
    case 'goto': out.goto = String(first(o.url, o.value, o.target, '')); break;
    case 'press': out.press = String(first(o.key, o.value, o.text, '')); delete out.text; if (t !== undefined && !(typeof t === 'string' && t === out.press)) out.target = t; break;
    case 'find': out.find = String(first(o.text, o.query, o.value, typeof t === 'string' ? t : undefined, '')); delete out.text; delete out.query; break;
    case 'read': out.read = /^(text|table|cards|fields|describe|progress|style)$/.test(String(o.mode || o.value || '')) ? String(o.mode || o.value) : 'text'; if (t !== undefined) out.target = t; break;
    case 'scroll': out.scroll = first(o.direction, o.value, t, 'down'); break;
    case 'back': out.back = true; break;
    case 'tab': out.tab = first(o.value, t, 'list'); break;
    case 'dialog': {
      const v = String(first(o.value, t, ''));
      out.dialog = /^(dismiss|cancel|annulla)/i.test(v) ? 'dismiss' : 'accept';
      const tx = first(o.text, o.prompt, o.promptText, o.answer, !/^(accept|dismiss|cancel|annulla|ok)?$/i.test(v) ? v : undefined);
      if (out.dialog === 'accept' && tx !== undefined) out.text = String(tx);
      delete out.prompt; delete out.promptText; delete out.answer;
      break;
    }
    case 'pick': out.pick = String(first(o.text, o.option, o.value, typeof t === 'string' ? t : undefined, '')); delete out.text; delete out.option; break;
    default:
      if (t === undefined) return null;
      out[act] = t;
      if ((act === 'fill' || act === 'type') && out.text === undefined && o.value !== undefined) out.text = String(o.value);
      if (act === 'select' && out.option === undefined && o.value !== undefined) out.option = String(o.value);
  }
  return out;
}

// "click:e18", "wait:idle", "fill:e5=Mario", "goto:https://..."
function fromString(s) {
  const m = /^\s*([A-Za-z_-]+)\s*(?:[:=]\s*|\s+)([\s\S]*)$/.exec(s);
  const act = m && verbOf(m[1]);
  if (!act) return null;
  const v = m[2].trim();
  if (['fill', 'type', 'select'].includes(act)) {
    const kv = /^((?:f\d+)?e\d+)\s*[:=,+|]\s*([\s\S]*)$/.exec(v);
    if (kv) return { [act]: kv[1], [act === 'select' ? 'option' : 'text']: kv[2] };
  }
  if (act === 'wait') return { wait: v==='change' ? v : /^\d+$/.test(v) ? Number(v) : 'idle' };
  if (act === 'back') return { back: true };
  if (act === 'dialog') return { dialog: /dismiss|cancel/i.test(v) ? 'dismiss' : 'accept' };
  if (act === 'read') return { read: /^(text|table|cards|fields|describe|progress|style)$/.test(v) ? v : 'text' };
  if (act === 'scroll' && /^-?\d+$/.test(v)) return { scroll: Number(v) };
  if (act === 'tab') return { tab: /^\d+$/.test(v) ? Number(v) : v || 'list' };
  return v ? { [act]: v } : null;
}

const hasAction = (o) => ACTIONS.some((a) => o[a] !== undefined && !(a === 'type' && verbOf(o.type) && verbOf(o.type) !== 'type' && ['target', 'ref', 'selector', 'element'].some((k) => o[k] !== undefined)));

// passo dialog: il testo di una finestra prompt arriva con nomi diversi (value, prompt, answer, promptText...)
// o al posto di accept ({"dialog":"colibri"}); accept/dismiss scritti in altro modo (true, "ok", "cancel")
function fixDialog(s) {
  const o = { ...s };
  let d = o.dialog;
  if (d === true) d = 'accept';
  if (d === false) d = 'dismiss';
  if (typeof d === 'string' && !/^(accept|dismiss)$/.test(d)) {
    const l = d.trim().toLowerCase();
    if (/^(ok|yes|true|si|sì|confirm|conferma|accetta|accept\w*)$/.test(l)) d = 'accept';
    else if (/^(no|false|cancel|annulla|dismiss\w*|reject|close|chiudi)$/.test(l)) d = 'dismiss';
    else {
      if (typeof o.text !== 'string') o.text = d;
      d = 'accept';
    }
  }
  o.dialog = d;
  if (typeof o.text !== 'string') {
    for (const k of ['value', 'prompt', 'promptText', 'prompt_text', 'answer', 'input', 'response', 'fill']) {
      if (typeof o[k] === 'string' || typeof o[k] === 'number') {
        o.text = String(o[k]);
        break;
      }
    }
  }
  for (const k of ['value', 'prompt', 'promptText', 'prompt_text', 'answer', 'input', 'response', 'fill']) delete o[k];
  const same = o.dialog === s.dialog && o.text === s.text && Object.keys(o).length === Object.keys(s).length;
  return same ? s : { ...o, fixed: `${show(s)} -> ${show(o)}` };
}

// azione giusta ma col valore al posto del bersaglio: {"name":"yearsel1","select":"2022"}, {"target":"e5","fill":"Mario"},
// {"name":"Invia","click":true}: il bersaglio e' in name/target/ref, il valore nell'azione
function swapTarget(s) {
  const act = ACTIONS.find((a) => s[a] !== undefined);
  const byName = typeof s.name === 'string' && s.name.trim() ? (typeof s.role === 'string' ? { name: s.name, role: s.role } : s.name) : undefined;
  const t = ['target', 'ref', 'selector', 'element'].map((k) => s[k]).find((v) => (typeof v === 'string' && v.trim()) || (v && typeof v === 'object')) ?? byName;
  if (t === undefined || t === s[act]) return s;
  const o = { ...s };
  const drop = () => {
    for (const k of ['target', 'ref', 'selector', 'element', 'name']) if (o[k] === t) delete o[k];
    if (t === byName) { delete o.name; if (typeof t === 'object') delete o.role; }
  };
  if (act === 'select' && o.option === undefined && (typeof s.select === 'string' || typeof s.select === 'number' || Array.isArray(s.select))) {
    o.option = Array.isArray(s.select) ? s.select : String(s.select); o.select = t; drop();
  } else if ((act === 'fill' || act === 'type') && o.text === undefined && (typeof s[act] === 'string' || typeof s[act] === 'number')) {
    o.text = String(s[act]); o[act] = t; drop();
  } else if (['click', 'check', 'hover'].includes(act) && s[act] === true) {
    o[act] = t; drop();
  } else return s;
  return { ...o, fixed: [s.fixed, `${show(s)} -> ${show(o)}`].filter(Boolean).join('; ') };
}

export function normalizeSteps(steps) {
  if (!Array.isArray(steps)) return steps;
  const out = steps.map((s) => {
    if (s && typeof s === 'object' && !Array.isArray(s) && s.dialog !== undefined) return fixDialog(s);
    if (typeof s === 'string') {
      const o = fromString(s);
      return o ? { ...o, fixed: `${JSON.stringify(s).slice(0, 60)} -> ${show(o)}` } : s;
    }
    // Haiku: {name:"scroll:bottom"} e {type:"fill",name:"e16",text:"..."}.
    // Non interpretare nomi di pulsanti o target type ordinari come comandi.
    if (s && typeof s === 'object' && !Array.isArray(s)) {
      // 0.5.32: {"step":"scroll:all"} (Haiku) is the string form wrapped in an object
      if (Object.keys(s).length === 1 && typeof s.step === 'string') {
        const o = fromString(s.step);
        if (o) return { ...o, fixed: `${show(s)} -> ${show(o)}` };
      }
      if (Object.keys(s).length === 1 && typeof s.name === 'string' && /^scroll:(top|bottom|up|down|all)$/.test(s.name)) {
        const o = fromString(s.name);
        return { ...o, fixed: `${show(s)} -> ${show(o)}` };
      }
      if (['type', 'fill'].includes(s.type) && typeof s.text === 'string' && typeof s.name === 'string' &&
          s.name.trim() && Object.keys(s).every((k) => ['type','name','text','role','row','n'].includes(k))) {
        const o = { [s.type]: targetOf(s, true), text: s.text };
        return { ...o, fixed: `${show(s)} -> ${show(o)}` };
      }
      if (hasAction(s)) return swapTarget(s);
    }
    if (!s || typeof s !== 'object' || Array.isArray(s)) return s;
    const o = fromVerb(s);
    if (o) return { ...o, fixed: `${show(s)} -> ${show(o)}` };
    // solo bersaglio, senza azione: testo -> fill, option -> select, altrimenti clic (deciso sotto, guardando il passo dopo)
    const t = targetOf(s, true);
    if (t === undefined) return s;
    const rest = {};
    for (const [k, v] of Object.entries(s)) if (!CONSUMED.includes(k) && k !== 'target' && k !== 'text' && k !== 'option') rest[k] = v;
    if (typeof s.text === 'string') return { ...rest, fill: t, text: s.text, fixed: `${show(s)} -> ${show({ fill: t, text: s.text })}` };
    if (s.option !== undefined) return { ...rest, select: t, option: s.option, fixed: `${show(s)} -> ${show({ select: t, option: s.option })}` };
    return { ...rest, click: t, onlyTarget: true, fixed: `${show(s)} -> ${show({ click: t })}` };
  });
  // un passo di solo bersaglio seguito da un'azione su un elemento e' un'annotazione ("questo e' il menu", poi click:e11):
  // eseguirlo come clic farebbe due clic (una casella si spunterebbe e si toglierebbe); si salta
  const res = [];
  for (let i = 0; i < out.length; i++) {
    const s = out[i];
    if (s && s.onlyTarget) {
      const nx = out[i + 1];
      const nact = nx && typeof nx === 'object' ? ACTIONS.find((a) => nx[a] !== undefined) : null;
      if (nact && TARGETED.includes(nact) && !nx.onlyTarget) {
        const skipped = s.fixed.split(' -> ')[0];
        // {"name":"e4"} poi {"type":"focus","text":"..."} o {"type":"type","text":"..."}: e' il campo appena indicato
        if (typeof nx[nact] === 'string' && (/^(focus(ed)?|active(element)?|current|this|it|input|field|campo|element)$/i.test(nx[nact].trim()) || nx[nact].trim().toLowerCase() === nact)) {
          out[i + 1] = { ...nx, [nact]: s.click, fixed: [nx.fixed, `${skipped} + ${show({ [nact]: nx[nact] })} -> ${show({ [nact]: s.click, text: nx.text })}`].filter(Boolean).join('; ') };
          continue;
        }
        out[i + 1] = { ...nx, fixed: [nx.fixed, `${skipped} senza azione: saltato (annota il passo dopo)`].filter(Boolean).join('; ') };
        continue;
      }
      const { onlyTarget, ...c } = s;
      res.push(c);
      continue;
    }
    res.push(s);
  }
  return res;
}
