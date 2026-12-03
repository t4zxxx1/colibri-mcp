// Metodi concorrenti per il benchmark, usati nel modo piu' efficiente che la loro documentazione suggerisce.
//  M4 agent-browser da riga di comando (come in Claude Code): skill caricata, comandi in blocco, snapshot -i, --delta
//  M5 agent-browser via MCP, profilo "core" (come in Claude Desktop): un'azione per chiamata
//  M6 Fast Playwright MCP 0.2 (catalogo adattivo): batch_execute, snapshot solo quando serve
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const require = createRequire(import.meta.url);
const AB_JS = path.join(path.dirname(require.resolve('agent-browser/package.json')), 'bin', 'agent-browser.js');
const FPW_CLI = path.join(path.dirname(require.resolve('@tontoko/fast-playwright-mcp/package.json')), 'cli.js');

function chromePath() {
  if (process.env.TEST_CHROME) return process.env.TEST_CHROME;
  const cands = {
    linux: ['/opt/google/chrome/chrome', '/usr/bin/google-chrome'],
    darwin: ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
    win32: ['C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'],
  }[process.platform] || [];
  return cands.find((p) => fs.existsSync(p)) || '';
}
function run(cmd, args, env, input, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { env, cwd });
    let stdout = '';
    let stderr = '';
    p.stdout.on('data', (d) => (stdout += d));
    p.stderr.on('data', (d) => (stderr += d));
    p.on('close', () => resolve({ stdout, stderr }));
    if (input) p.stdin.write(input);
    p.stdin.end();
  });
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const findRef = (snap, role, name) => {
  const m = snap.match(new RegExp(`- ${role} "\\s*${esc(name)}[^"\\n]*"[^\\n]*?ref=((?:f\\d+)?e\\d+)`));
  if (!m) throw new Error(`ref non trovato: ${role} "${name}"`);
  return m[1];
};

// ---------------- M4: agent-browser CLI ----------------
export async function m4(task, base) {
  const session = `bench-${task}-${Date.now()}`;
  const env = { ...process.env, AGENT_BROWSER_SESSION: session, AGENT_BROWSER_EXECUTABLE_PATH: chromePath(), AGENT_BROWSER_ARGS: '--no-sandbox' };
  const out = [];
  // una chiamata = un comando nella shell; args = testo che il modello scrive
  const sh = async (args, input) => {
    const t0 = performance.now();
    const r = await run(process.execPath, [AB_JS, ...args], env, input);
    const text = r.stdout + r.stderr;
    const cmd = 'agent-browser ' + args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(' ') + (input ? ` <<'EOF'\n${input}\nEOF` : '');
    out.push({ name: 'bash', args: { command: cmd }, text, ms: performance.now() - t0 });
    return text;
  };
  const batch = (cmds) => sh(['batch', '--bail'], JSON.stringify(cmds));
  // come farebbe un agente: se il blocco si ferma su un errore, ripete i passi rimasti dopo una breve attesa
  const batchRetry = async (cmds, tries = 2) => {
    let text = await batch(cmds);
    let all = text;
    for (let k = 0; k < tries && /^✗/m.test(text); k++) {
      const done = (text.match(/^✓/gm) || []).length;
      cmds = [['wait', '1000'], ...cmds.slice(done)];
      text = await batch(cmds);
      all += '\n' + text;
    }
    return all;
  };
  let okTask = false;
  // la skill installata chiede di caricare la guida "core" prima di qualsiasi comando
  await sh(['skills', 'get', 'core']);
  if (task === 'T1') {
    let s = await batch([['open', base + '/domanda1.html'], ['snapshot', '-i', '--delta']]);
    const R = (role, name) => '@' + findRef(s, role, name);
    await batchRetry([
      ['click', R('button', 'Rifiuta')],
      ['fill', R('textbox', 'Ragione sociale'), 'Alfa Meccanica S.r.l.'],
      ['fill', R('textbox', 'Partita IVA'), '01234567890'],
      ['fill', R('textbox', 'Codice fiscale azienda'), '01234567890'],
      ['select', R('combobox', 'Codice ATECO'), '62'],
      ['select', R('combobox', 'Regione'), 'Campania'],
      ['select', R('combobox', 'Provincia'), 'Napoli'],
      ['type', R('combobox', 'Comune'), 'Isch'],
      ['wait', '--text', 'Ischia'],
      ['find', 'role', 'option', 'click', '--name', 'Ischia', '--exact'],
      ['fill', R('textbox', 'Indirizzo sede legale'), 'Via Roma 1'],
      ['fill', R('textbox', 'CAP'), '80077'],
      ['fill', R('textbox', 'PEC'), 'alfa@pec.it'],
      ['fill', R('textbox', 'Nome'), 'Mario'],
      ['fill', R('textbox', 'Cognome'), 'Rossi'],
      ['fill', R('textbox', 'Email'), 'mario@alfa.it'],
      ['check', R('radio', 'Legale rappresentante')],
      ['fill', R('textbox', 'Titolo del piano'), 'Competenze digitali 2026'],
      ['select', R('combobox', 'Fonte di finanziamento'), 'Fondo Nuove Competenze'],
      ['fill', R('spinbutton', 'Numero dipendenti coinvolti'), '12'],
      ['fill', R('spinbutton', 'Ore di formazione'), '40'],
      // fill su <input type=date> risponde "Done" ma lascia il campo vuoto: l'agente (informato) usa eval
      ['eval', "const d=document.querySelector('input[type=date]');d.value='2026-11-03';d.dispatchEvent(new Event('change',{bubbles:true}))"],
      ['fill', R('textbox', 'Data fine'), '15/12/2026'],
      ['fill', R('textbox', 'Descrizione degli obiettivi'), 'Sviluppare competenze digitali di base per 12 dipendenti.'],
      ['snapshot', '-i', '--delta'],
    ]);
    // [conferma utente per le dichiarazioni]
    const r3 = await batchRetry([
      ['check', R('checkbox', 'Dichiaro di aver letto')],
      ['check', R('checkbox', 'Dichiaro che i dati')],
      ['click', R('button', 'Avanti')],
      ['wait', '--url', '**/domanda2.html'],
      ['get', 'text', 'main'],
    ]);
    // [conferma utente per l'invio]
    const r4 = await batchRetry([
      ['find', 'role', 'button', 'click', '--name', 'Invia domanda'],
      ['find', 'role', 'button', 'click', '--name', 'Conferma invio'],
      ['wait', '--text', 'Protocollo'],
      ['find', 'text', 'Protocollo', 'text'],
    ]);
    okTask = /Riepilogo e invio/.test(r3) && /comune\s+Ischia/.test(r3) && /Protocollo n\. 2026\/004512/.test(r4);
  } else if (task === 'T2') {
    const s = await batch([['open', base + '/elenco.html'], ['snapshot', '-i', '-u']]);
    const m = s.match(/- link "Visualizza" \[[^\]]*?ref=(e\d+)[^\]]*url=[^\]\n]*PF-2026-115[^\n]*|- link "Visualizza" \[ref=(e\d+)\][^\n]*\n\s+- \/url: [^\n]*PF-2026-115/);
    const ref = m && (m[1] || m[2]);
    if (!ref) throw new Error('agent-browser T2: riga PF-2026-115 non trovata nello snapshot\n' + s.slice(0, 2000));
    const t = await batch([['click', '@' + ref], ['wait', '--text', 'Edizioni'], ['get', 'text', 'main']]);
    okTask = /Ed\. 6/.test(t) && /PF-2026-115/.test(t);
  } else if (task === 'T3') {
    const s = await batch([['open', base + '/index.html'], ['snapshot', '-i']]);
    const t = await batch([['click', '@' + findRef(s, 'link', 'Elenco progetti')], ['wait', '--text', 'progetti trovati'], ['find', 'text', 'progetti trovati', 'text']]);
    okTask = /25 progetti trovati/.test(t);
  }
  await run(process.execPath, [AB_JS, 'close'], env);
  return { calls: out, tools: null, ok: okTask };
}

// ---------------- M5: agent-browser MCP (profilo core) ----------------
export async function m5(task, base) {
  const session = `benchmcp-${task}-${Date.now()}`;
  const t = new StdioClientTransport({
    command: process.execPath,
    args: [AB_JS, 'mcp'],
    env: { ...process.env, AGENT_BROWSER_SESSION: session, AGENT_BROWSER_EXECUTABLE_PATH: chromePath(), AGENT_BROWSER_ARGS: '--no-sandbox' },
    stderr: 'pipe',
  });
  const c = new Client({ name: 'bench', version: '1' });
  await c.connect(t);
  const tools = [];
  let cursor;
  do {
    const r = await c.listTools(cursor ? { cursor } : {});
    tools.push(...r.tools);
    cursor = r.nextCursor;
  } while (cursor);
  const out = [];
  const call = async (name, args) => {
    const t0 = performance.now();
    const r = await c.callTool({ name: 'agent_browser_' + name, arguments: args });
    const text = r.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
    out.push({ name, args, text, ms: performance.now() - t0 });
    if (r.isError) throw new Error(`agent-browser MCP ${name}: ${text.slice(0, 300)}`);
    return text;
  };
  // come farebbe un agente: se un'azione fallisce, attende un attimo e ripete
  const callRetry = async (name, args) => {
    try {
      return await call(name, args);
    } catch {
      await call('wait_ms', { ms: 1000 });
      return call(name, args);
    }
  };
  let okTask = false;
  if (task === 'T1') {
    await call('open', { url: base + '/domanda1.html' });
    let s = await call('snapshot', { interactive: true });
    const R = (role, name) => '@' + findRef(s, role, name);
    await call('click', { selector: R('button', 'Rifiuta') });
    const fills = [
      ['textbox', 'Ragione sociale', 'Alfa Meccanica S.r.l.'], ['textbox', 'Partita IVA', '01234567890'], ['textbox', 'Codice fiscale azienda', '01234567890'],
    ];
    for (const [r, n, v] of fills) await call('fill', { selector: R(r, n), text: v });
    await call('select', { selector: R('combobox', 'Codice ATECO'), values: ['62'] });
    await call('select', { selector: R('combobox', 'Regione'), values: ['Campania'] });
    await callRetry('select', { selector: R('combobox', 'Provincia'), values: ['Napoli'] });
    await call('type', { selector: R('combobox', 'Comune'), text: 'Isch' });
    await call('wait_for_text', { text: 'Ischia' });
    const s2 = await call('snapshot', { interactive: true });
    const opt = (s2.match(/- option "Ischia" \[[^\]\n]*?ref=(e\d+)/) || [])[1];
    await call('click', { selector: '@' + opt });
    const fills2 = [
      ['textbox', 'Indirizzo sede legale', 'Via Roma 1'], ['textbox', 'CAP', '80077'], ['textbox', 'PEC', 'alfa@pec.it'], ['textbox', 'Nome', 'Mario'],
      ['textbox', 'Cognome', 'Rossi'], ['textbox', 'Email', 'mario@alfa.it'], ['textbox', 'Titolo del piano', 'Competenze digitali 2026'],
      ['spinbutton', 'Numero dipendenti coinvolti', '12'], ['spinbutton', 'Ore di formazione', '40'],
      ['textbox', 'Data fine', '15/12/2026'], ['textbox', 'Descrizione degli obiettivi', 'Sviluppare competenze digitali di base per 12 dipendenti.'],
    ];
    for (const [r, n, v] of fills2) await call('fill', { selector: R(r, n), text: v });
    // il campo data nativo compare come tre spinbutton Month/Day/Year: l'agente usa un selettore CSS
    await call('eval', { script: "const d=document.querySelector('input[type=date]');d.value='2026-11-03';d.dispatchEvent(new Event('change',{bubbles:true}))" });
    await call('check', { selector: R('radio', 'Legale rappresentante') });
    await call('select', { selector: R('combobox', 'Fonte di finanziamento'), values: ['Fondo Nuove Competenze'] });
    // [conferma utente per le dichiarazioni]
    await call('check', { selector: R('checkbox', 'Dichiaro di aver letto') });
    await call('check', { selector: R('checkbox', 'Dichiaro che i dati') });
    await call('click', { selector: R('button', 'Avanti') });
    await call('wait_for_text', { text: 'Riepilogo' });
    const riep = await call('get_text', { selector: 'main' });
    s = await call('snapshot', { interactive: true });
    // [conferma utente per l'invio]
    await call('click', { selector: R('button', 'Invia domanda') });
    s = await call('snapshot', { interactive: true });
    await call('click', { selector: R('button', 'Conferma invio') });
    await call('wait_for_text', { text: 'Protocollo' });
    const fin = await call('get_text', { selector: 'main' });
    okTask = /Riepilogo e invio/.test(riep) && /comune\s+Ischia/.test(riep) && /Protocollo n\. 2026\/004512/.test(fin);
  } else if (task === 'T2') {
    await call('open', { url: base + '/elenco.html' });
    const s = await call('snapshot', { interactive: true, includeUrls: true });
    const m = s.match(/- link "Visualizza" \[[^\]]*?ref=(e\d+)[^\]]*url=[^\]\n]*PF-2026-115[^\n]*|- link "Visualizza" \[ref=(e\d+)\][^\n]*\n\s+- \/url: [^\n]*PF-2026-115/);
    const ref = m && (m[1] || m[2]);
    if (!ref) throw new Error('agent-browser MCP T2: riga non trovata');
    await call('click', { selector: '@' + ref });
    await call('wait_for_text', { text: 'Edizioni' });
    const t2 = await call('get_text', { selector: 'main' });
    okTask = /Ed\. 6/.test(t2) && /PF-2026-115/.test(t2);
  } else if (task === 'T3') {
    await call('open', { url: base + '/index.html' });
    const s = await call('snapshot', { interactive: true });
    await call('click', { selector: '@' + findRef(s, 'link', 'Elenco progetti') });
    await call('wait_for_text', { text: 'progetti trovati' });
    const t3 = await call('get_text', { selector: 'main' });
    okTask = /25 progetti trovati/.test(t3);
  }
  await c.callTool({ name: 'agent_browser_close', arguments: {} }).catch(() => {});
  await c.close();
  return { calls: out, tools, ok: okTask };
}

// ---------------- M6: Fast Playwright MCP 0.2 ----------------
export async function m6(task, base, { VW, VH }) {
  const browser = process.env.TEST_CHROME ? ['--executable-path', process.env.TEST_CHROME] : ['--browser', 'chrome'];
  const t = new StdioClientTransport({
    command: process.execPath,
    args: [FPW_CLI, '--headless', '--isolated', '--no-sandbox', ...browser, '--viewport-size', `${VW},${VH}`],
    stderr: 'pipe',
  });
  const c = new Client({ name: 'bench', version: '1' });
  await c.connect(t);
  const tools = (await c.listTools()).tools;
  const out = [];
  const call = async (name, args) => {
    const t0 = performance.now();
    const r = await c.callTool({ name, arguments: args });
    const text = r.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
    out.push({ name, args, text, ms: performance.now() - t0 });
    if (r.isError) throw new Error(`Fast Playwright ${name}: ${text.slice(-1500)}`);
    return text;
  };
  // come farebbe un agente: se il blocco si ferma, legge l'errore, corregge il passo e ripete i passi rimasti
  const batchRetry = async (args, fix) => {
    try {
      return await call('browser_batch_execute', args);
    } catch (e) {
      const done = +((String(e.message).match(/Successful: (\d+)/) || [])[1] || 0);
      const rest = args.steps.slice(done);
      rest[0] = fix(rest[0], e.message);
      return call('browser_batch_execute', { ...args, steps: rest });
    }
  };
  const QUIET = { includeSnapshot: false, diffOptions: { enabled: true, format: 'minimal' } };
  const READ_MAIN = { includeSnapshot: true, snapshotOptions: { selector: 'main' } };
  let okTask = false;
  if (task === 'T1') {
    // lo schema di select_option non e' visibile nel catalogo iniziale: l'agente lo cerca
    await call('browser_tools', { action: 'search', query: 'select', includeSchema: true, limit: 1 });
    const s = await call('browser_navigate', { url: base + '/domanda1.html', expectation: { includeSnapshot: true } });
    const ref = (role, name) => [{ ref: findRef(s, role, name) }];
    const type = (role, name, text) => ({ tool: 'browser_type', arguments: { selectors: ref(role, name), text } });
    const sel = (name, v) => ({ tool: 'browser_select_option', arguments: { selectors: ref('combobox', name), values: [v] } });
    await batchRetry({
      steps: [
        { tool: 'browser_click', arguments: { selectors: ref('button', 'Rifiuta') } },
        type('textbox', 'Ragione sociale', 'Alfa Meccanica S.r.l.'),
        type('textbox', 'Partita IVA', '01234567890'),
        type('textbox', 'Codice fiscale azienda', '01234567890'),
        sel('Codice ATECO', '62 - Industrie alimentari (62)'),
        sel('Regione', 'Campania'),
        sel('Provincia', 'Napoli'),
        { tool: 'browser_type', arguments: { selectors: ref('combobox', 'Comune'), text: 'Isch', slowly: true } },
        { tool: 'browser_click', arguments: { selectors: [{ role: 'option', text: 'Ischia' }] } },
        type('textbox', 'Indirizzo sede legale', 'Via Roma 1'),
        type('textbox', 'CAP', '80077'),
        type('textbox', 'PEC', 'alfa@pec.it'),
        type('textbox', 'Nome', 'Mario'),
        type('textbox', 'Cognome', 'Rossi'),
        type('textbox', 'Email', 'mario@alfa.it'),
        { tool: 'browser_click', arguments: { selectors: ref('radio', 'Legale rappresentante') } },
        type('textbox', 'Titolo del piano', 'Competenze digitali 2026'),
        sel('Fonte di finanziamento', 'Fondo Nuove Competenze'),
        type('spinbutton', 'Numero dipendenti coinvolti', '12'),
        type('spinbutton', 'Ore di formazione', '40'),
        type('textbox', 'Data inizio', '2026-11-03'),
        type('textbox', 'Data fine', '15/12/2026'),
        type('textbox', 'Descrizione degli obiettivi', 'Sviluppare competenze digitali di base per 12 dipendenti.'),
      ],
      stopOnFirstError: true,
      globalExpectation: QUIET,
    }, (step, err) => {
      // l'errore "strict mode violation" elenca i candidati con il loro id (<li id="o0" ...>Ischia</li>)
      const id = (err.match(/<li id="(\w+)" role="option">Ischia<\/li>/) || [])[1];
      return id ? { ...step, arguments: { ...step.arguments, selectors: [{ css: '#' + id }] } } : step;
    });
    // [conferma utente per le dichiarazioni]
    let r3;
    try {
      r3 = await call('browser_batch_execute', {
        steps: [
          { tool: 'browser_click', arguments: { selectors: [{ text: 'Dichiaro di aver letto', tag: 'label' }] } },
          { tool: 'browser_click', arguments: { selectors: [{ text: 'Dichiaro che i dati', tag: 'label' }] } },
          { tool: 'browser_click', arguments: { selectors: ref('button', 'Avanti') }, expectation: READ_MAIN },
        ],
        stopOnFirstError: true,
        globalExpectation: QUIET,
      });
    } catch {
      // "Execution context was destroyed": la pagina e' cambiata mentre catturava lo stato; l'agente rilegge la pagina
      r3 = await call('browser_snapshot', { expectation: READ_MAIN });
      for (let k = 0; k < 2 && !/Riepilogo e invio/.test(r3); k++) r3 = await call('browser_snapshot', { expectation: READ_MAIN });
    }
    // [conferma utente per l'invio]
    const r4 = await call('browser_batch_execute', {
      steps: [
        { tool: 'browser_click', arguments: { selectors: [{ role: 'button', text: 'Invia domanda' }] } },
        { tool: 'browser_click', arguments: { selectors: [{ role: 'button', text: 'Conferma invio' }] }, expectation: READ_MAIN },
      ],
      stopOnFirstError: true,
      globalExpectation: QUIET,
    });
    okTask = /Riepilogo e invio/.test(r3) && /Ischia/.test(r3) && /Protocollo n\. 2026\/004512/.test(r4);
  } else if (task === 'T2') {
    const s = await call('browser_navigate', { url: base + '/elenco.html', expectation: { includeSnapshot: true } });
    const m = s.match(/cell "PF-2026-115"[^\n]*\n(?:\s+-[^\n]*\n)*?\s+- link "Visualizza" \[ref=(e\d+)\]/);
    if (!m) throw new Error('Fast Playwright T2: riga non trovata');
    const t2 = await call('browser_batch_execute', { steps: [{ tool: 'browser_click', arguments: { selectors: [{ ref: m[1] }] }, expectation: READ_MAIN }], globalExpectation: QUIET });
    okTask = /Ed\. 6/.test(t2) && /PF-2026-115/.test(t2);
  } else if (task === 'T3') {
    const s = await call('browser_navigate', { url: base + '/index.html', expectation: { includeSnapshot: true } });
    const t3 = await call('browser_batch_execute', { steps: [{ tool: 'browser_click', arguments: { selectors: [{ ref: findRef(s, 'link', 'Elenco progetti') }] }, expectation: READ_MAIN }], globalExpectation: QUIET });
    okTask = /25 progetti trovati/.test(t3);
  }
  await c.close();
  return { calls: out, tools, ok: okTask };
}

// ---------------- M7: Playwright CLI (Microsoft) ----------------
// Come in Claude Code: comandi nella shell, piu' comandi concatenati con && in una sola chiamata Bash.
// Le azioni non restituiscono lo snapshot (finisce in un file); l'agente usa `snapshot`, `snapshot "main"` e `find`.
const PWCLI_JS = path.join(path.dirname(require.resolve('@playwright/cli/package.json')), 'playwright-cli.js');
export const PWCLI_SKILL = path.join(path.dirname(require.resolve('@playwright/cli/package.json')), 'node_modules', 'playwright-core', 'lib', 'tools', 'skills', 'playwright-cli', 'SKILL.md');
export async function m7(task, base, { cwd }) {
  const session = `bench-${task}-${Date.now()}`;
  const out = [];
  const one = async (args) => {
    const r = await run(process.execPath, [PWCLI_JS, '-s=' + session, ...args], { ...process.env, PWCLI_CWD: cwd }, undefined, cwd);
    return r.stdout + r.stderr;
  };
  const q = (a) => (/[\s'"(]/.test(a) ? JSON.stringify(a) : a);
  // una chiamata Bash con i comandi uniti da &&: si ferma al primo errore
  const chain = async (cmds) => {
    const t0 = performance.now();
    let text = '';
    let failed = -1;
    for (let i = 0; i < cmds.length; i++) {
      const o = await one(cmds[i]);
      text += o;
      if (/^### Error/m.test(o)) {
        failed = i;
        break;
      }
    }
    out.push({ name: 'bash', args: { command: cmds.map((c) => 'playwright-cli ' + c.map(q).join(' ')).join(' && ') }, text, ms: performance.now() - t0 });
    return { text, failed };
  };
  // come farebbe un agente: se la catena si ferma su un errore, attende e ripete dal comando fallito
  const chainRetry = async (cmds, tries = 2) => {
    let r = await chain(cmds);
    let all = r.text;
    for (let k = 0; k < tries && r.failed >= 0; k++) {
      cmds = cmds.slice(r.failed);
      await new Promise((res) => setTimeout(res, 1000));
      r = await chain(cmds);
      all += '\n' + r.text;
    }
    return all;
  };
  const byRole = (role, name) => `getByRole('${role}', { name: '${name}', exact: true })`;
  let okTask = false;
  if (task === 'T1') {
    const s = await chainRetry([['open', base + '/domanda1.html', '--browser=chrome'], ['snapshot']]);
    const R = (role, name) => findRef(s, role, name);
    await chainRetry([
      ['click', R('button', 'Rifiuta')],
      ['fill', R('textbox', 'Ragione sociale'), 'Alfa Meccanica S.r.l.'],
      ['fill', R('textbox', 'Partita IVA'), '01234567890'],
      ['fill', R('textbox', 'Codice fiscale azienda'), '01234567890'],
      ['select', R('combobox', 'Codice ATECO'), '62'],
      ['select', R('combobox', 'Regione'), 'Campania'],
      ['select', R('combobox', 'Provincia'), 'Napoli'],
      ['fill', R('combobox', 'Comune'), 'Isch'],
      ['click', byRole('option', 'Ischia')],
      ['fill', R('textbox', 'Indirizzo sede legale'), 'Via Roma 1'],
      ['fill', R('textbox', 'CAP'), '80077'],
      ['fill', R('textbox', 'PEC'), 'alfa@pec.it'],
      ['fill', R('textbox', 'Nome'), 'Mario'],
      ['fill', R('textbox', 'Cognome'), 'Rossi'],
      ['fill', R('textbox', 'Email'), 'mario@alfa.it'],
      ['check', R('radio', 'Legale rappresentante')],
      ['fill', R('textbox', 'Titolo del piano'), 'Competenze digitali 2026'],
      ['select', R('combobox', 'Fonte di finanziamento'), 'Fondo Nuove Competenze'],
      ['fill', R('spinbutton', 'Numero dipendenti coinvolti'), '12'],
      ['fill', R('spinbutton', 'Ore di formazione'), '40'],
      ['fill', R('textbox', 'Data inizio'), '2026-11-03'],
      ['fill', R('textbox', 'Data fine'), '15/12/2026'],
      ['fill', R('textbox', 'Descrizione degli obiettivi'), 'Sviluppare competenze digitali di base per 12 dipendenti.'],
    ]);
    // [conferma utente per le dichiarazioni]
    const r3 = await chainRetry([['check', R('checkbox', 'Dichiaro di aver letto')], ['check', R('checkbox', 'Dichiaro che i dati')], ['click', R('button', 'Avanti')], ['snapshot', 'main']]);
    // [conferma utente per l'invio]
    const r4 = await chainRetry([['click', byRole('button', 'Invia domanda')], ['click', byRole('button', 'Conferma invio')], ['find', 'Protocollo']]);
    okTask = /Riepilogo e invio/.test(r3) && /Ischia/.test(r3) && /Protocollo n\. 2026\/004512/.test(r4);
  } else if (task === 'T2') {
    const s = await chainRetry([['open', base + '/elenco.html', '--browser=chrome'], ['snapshot']]);
    const m = s.match(/cell "PF-2026-115"[^\n]*\n(?:\s+-[^\n]*\n)*?\s+- link "Visualizza" \[ref=(e\d+)\]/);
    if (!m) throw new Error('Playwright CLI T2: riga non trovata');
    const t2 = await chainRetry([['click', m[1]], ['snapshot', 'main']]);
    okTask = /Ed\. 6/.test(t2) && /PF-2026-115/.test(t2);
  } else if (task === 'T3') {
    const s = await chainRetry([['open', base + '/index.html', '--browser=chrome'], ['snapshot']]);
    const t3 = await chainRetry([['click', findRef(s, 'link', 'Elenco progetti')], ['find', 'progetti trovati']]);
    okTask = /25 progetti trovati/.test(t3);
  }
  await one(['close']);
  return { calls: out, tools: null, ok: okTask };
}

// ---------------- M8: playwright-slim (Playwright MCP con tool raggruppati) ----------------
// Stessa sequenza di Playwright MCP (M2), ma con i 4 tool raggruppati (navigation, capture, interaction, control).
// Lo schema pubblicato chiede `ref`, il server sottostante vuole `target`: l'agente legge l'errore e si corregge.
const SLIM_JS = path.join(path.dirname(require.resolve('playwright-slim/package.json')), 'index.js');
export async function m8(task, base, { cwd }) {
  const t = new StdioClientTransport({ command: process.execPath, args: [SLIM_JS], stderr: 'pipe', cwd });
  const c = new Client({ name: 'bench', version: '1' });
  await c.connect(t);
  const tools = (await c.listTools()).tools;
  const out = [];
  let useTarget = false;
  const fix = (args) => {
    if (!useTarget) return args;
    const a = { ...args };
    if ('ref' in a) (a.target = a.ref), delete a.ref;
    if (a.fields) a.fields = a.fields.map(({ ref, ...f }) => ({ ...f, target: ref }));
    return a;
  };
  const call = async (name, args) => {
    const t0 = performance.now();
    let r = await c.callTool({ name, arguments: fix(args) });
    let text = r.content.filter((x) => x.type === 'text').map((x) => x.text).join('\n');
    out.push({ name, args: fix(args), text, ms: performance.now() - t0 });
    if (r.isError && !useTarget && /at target/.test(text)) {
      useTarget = true;
      return call(name, args);
    }
    if (r.isError) throw new Error(`playwright-slim ${name}: ${text.slice(0, 300)}`);
    return text;
  };
  const snap = () => call('capture', { action: 'snapshot' });
  let okTask = false;
  if (task === 'T1') {
    await call('navigation', { action: 'navigate', url: base + '/domanda1.html' });
    let s = await snap();
    const ref = (role, name) => findRef(s, role, name);
    await call('interaction', { action: 'click', element: 'Rifiuta cookie', ref: ref('button', 'Rifiuta') });
    const F = (name, type, role, value) => ({ name, type, ref: ref(role, name), value });
    await call('interaction', {
      action: 'fill_form',
      fields: [
        F('Ragione sociale', 'textbox', 'textbox', 'Alfa Meccanica S.r.l.'),
        F('Partita IVA', 'textbox', 'textbox', '01234567890'),
        F('Codice fiscale azienda', 'textbox', 'textbox', '01234567890'),
        F('Codice ATECO', 'combobox', 'combobox', '62 - Industrie alimentari (62)'),
        F('Regione', 'combobox', 'combobox', 'Campania'),
        F('Provincia', 'combobox', 'combobox', 'Napoli'),
        F('Indirizzo sede legale', 'textbox', 'textbox', 'Via Roma 1'),
        F('CAP', 'textbox', 'textbox', '80077'),
        F('PEC', 'textbox', 'textbox', 'alfa@pec.it'),
        F('Nome', 'textbox', 'textbox', 'Mario'),
        F('Cognome', 'textbox', 'textbox', 'Rossi'),
        F('Email', 'textbox', 'textbox', 'mario@alfa.it'),
        F('Legale rappresentante', 'radio', 'radio', 'true'),
        F('Titolo del piano', 'textbox', 'textbox', 'Competenze digitali 2026'),
        F('Fonte di finanziamento', 'combobox', 'combobox', 'Fondo Nuove Competenze'),
        F('Numero dipendenti coinvolti', 'textbox', 'spinbutton', '12'),
        F('Ore di formazione', 'textbox', 'spinbutton', '40'),
        F('Data inizio', 'textbox', 'textbox', '2026-11-03'),
        F('Data fine', 'textbox', 'textbox', '15/12/2026'),
        F('Descrizione degli obiettivi', 'textbox', 'textbox', 'Sviluppare competenze digitali di base per 12 dipendenti.'),
      ],
    });
    await call('interaction', { action: 'type', element: 'Comune', ref: ref('combobox', 'Comune'), text: 'Isch', slowly: true });
    s = await snap();
    await call('interaction', { action: 'click', element: 'Ischia', ref: ref('option', 'Ischia') });
    // [conferma utente per le dichiarazioni]
    await call('interaction', {
      action: 'fill_form',
      fields: [
        { name: 'Privacy', type: 'checkbox', ref: ref('checkbox', 'Dichiaro di aver letto'), value: 'true' },
        { name: 'Veridicita', type: 'checkbox', ref: ref('checkbox', 'Dichiaro che i dati'), value: 'true' },
      ],
    });
    await call('interaction', { action: 'click', element: 'Avanti', ref: ref('button', 'Avanti') });
    s = await snap();
    const riep = s;
    // [conferma utente per l'invio]
    await call('interaction', { action: 'click', element: 'Invia domanda', ref: ref('button', 'Invia domanda') });
    s = await snap();
    await call('interaction', { action: 'click', element: 'Conferma invio', ref: ref('button', 'Conferma invio') });
    s = await snap();
    okTask = /Protocollo n\. 2026\/004512/.test(s) && /Ischia/.test(riep);
  } else if (task === 'T2') {
    await call('navigation', { action: 'navigate', url: base + '/elenco.html' });
    let s = await snap();
    const m = s.match(/cell "PF-2026-115"[^\n]*\n(?:\s+-[^\n]*\n)*?\s+- link "Visualizza" \[ref=((?:f\d+)?e\d+)\]/);
    if (!m) throw new Error('playwright-slim T2: riga non trovata');
    await call('interaction', { action: 'click', element: 'Visualizza PF-2026-115', ref: m[1] });
    s = await snap();
    okTask = /Ed\. 6/.test(s) && /PF-2026-115/.test(s);
  } else if (task === 'T3') {
    await call('navigation', { action: 'navigate', url: base + '/index.html' });
    let s = await snap();
    await call('interaction', { action: 'click', element: 'Elenco progetti', ref: findRef(s, 'link', 'Elenco progetti') });
    s = await snap();
    okTask = /25 progetti trovati/.test(s);
  }
  await c.close();
  return { calls: out, tools, ok: okTask };
}

/** Token delle istruzioni che l'agente ha sempre nel contesto con agent-browser CLI (skill di discovery installata). */
export function agentBrowserSkillStub() {
  return fs.readFileSync(path.join(path.dirname(require.resolve('agent-browser/package.json')), 'skills', 'agent-browser', 'SKILL.md'), 'utf8');
}
