// Genera le tabelle di docs/benchmark.md e il grafico docs/assets/token-race.svg da docs/benchmark-results.json.
// node scripts/bench-report.mjs [risultati.json]   → stampa le tabelle markdown e riscrive il grafico
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = process.argv[2] || path.join(ROOT, 'docs', 'benchmark-results.json');
const { results, defs } = JSON.parse(fs.readFileSync(src, 'utf8'));

// ordine delle righe: dal piu' pesante al piu' leggero (su T1), Colibri in fondo
const ORDER = ['M1', 'M5', 'M2', 'M8', 'M4', 'M6', 'M7', 'M4b', 'M7b', 'M3', 'M3t'];
const IT = {
  M1: 'Screenshot',
  M2: 'Playwright MCP',
  M3: '**Colibri**',
  M3t: '**Colibri, `browse_task`**',
  M4: 'agent-browser CLI',
  M4b: 'agent-browser CLI senza guida',
  M5: 'agent-browser MCP',
  M6: 'Fast Playwright MCP',
  M7: 'Playwright CLI',
  M7b: 'Playwright CLI senza guida',
  M8: 'playwright-slim',
};
const EN = {
  M1: 'Screenshots (computer use)',
  M2: 'Playwright MCP (Microsoft)',
  M3: 'Colibri · explicit steps',
  M3t: 'Colibri · browse_task',
  M4: 'agent-browser CLI',
  M4b: 'agent-browser CLI, no guide',
  M5: 'agent-browser MCP',
  M6: 'Fast Playwright MCP',
  M7: 'Playwright CLI (Microsoft)',
  M7b: 'Playwright CLI, no guide',
  M8: 'playwright-slim',
};
const n = (v) => String(Math.round(v)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const en = (v) => Math.round(v).toLocaleString('en-US');
const s = (v) => v.toFixed(1).replace('.', ',') + ' s';

// ---------- tabelle markdown ----------
const TITLES = { T1: 'T1 — Domanda su due pagine', T2: 'T2 — Elenco → dettaglio', T3: 'T3 — Navigazione' };
let md = '';
for (const t of ['T1', 'T2', 'T3']) {
  md += `### ${TITLES[t]}\n\n| Metodo | Chiamate | Token pagine | Max singola | Contesto finale | Riletto in totale | Generati | Browser | Totale |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const m of ORDER) {
    const x = results[t][m];
    if (!x) continue;
    md += `| ${IT[m]} | ${x.calls} | ${n(x.obs)} | ${n(x.maxObs)} | ${n(x.ctxEnd)} | ${n(x.inputTot)} | ${n(x.outTot)} | ${s(x.toolS)} | ${s(x.totS)} |\n`;
  }
  md += '\n';
}
md += '### Definizioni sempre presenti nel contesto\n\n| Metodo | Token |\n|---|---|\n';
for (const m of ORDER) if (defs[m] && m !== 'M4b' && m !== 'M7b' && m !== 'M3t') md += `| ${IT[m].replace(/\*\*/g, '')} | ${n(defs[m])} |\n`;
console.log(md);

// ---------- grafico T1 ----------
const rows = ORDER.filter((m) => results.T1[m]).map((m) => ({ m, ...results.T1[m] }));
const max = Math.max(...rows.map((r) => r.inputTot));
const W = 1000;
const TOP = 108;
const STEP = 40;
const H = TOP + rows.length * STEP + 30;
const best = results.T1.M3t.inputTot;
const ratio = (m) => (results.T1[m].inputTot / best).toFixed(1).replace(/\.0$/, '');
let g = '';
rows.forEach((r, i) => {
  const y = TOP + i * STEP;
  const ours = r.m === 'M3' || r.m === 'M3t';
  const w = Math.max(5, (520 * r.inputTot) / max);
  const col = ours ? '#6ee7b7' : '#94a3b8';
  const fill = r.m === 'M1' ? 'url(#bad)' : ours ? 'url(#good)' : '#475569';
  const inside = w > 140;
  g += `  <g>
    ${ours ? `<rect x="24" y="${y - 12}" width="952" height="36" rx="10" fill="#052e2b" opacity=".55" stroke="#115e59"/>` : ''}
    <text x="286" y="${y + 13}" text-anchor="end" font-size="15" fill="${ours ? '#ecfeff' : '#cbd5e1'}"${ours ? ' font-weight="700"' : ''}>${EN[r.m]}</text>
    <rect x="300" y="${y}" width="520" height="18" rx="9" fill="#1e293b"/>
    <rect class="bar" style="animation-delay:${(i * 0.1).toFixed(2)}s" x="300" y="${y}" width="${w.toFixed(1)}" height="18" rx="${Math.min(9, w / 2).toFixed(1)}" fill="${fill}"/>
    <text class="val mono" style="animation-delay:${(i * 0.1).toFixed(2)}s" x="${inside ? (300 + w - 12).toFixed(1) : (300 + w + 10).toFixed(1)}" y="${y + 14}" font-size="13" fill="${inside ? '#ffffff' : col}" font-weight="700"${inside ? ' text-anchor="end"' : ''}>${en(r.inputTot)}</text>
    <text x="902" y="${y + 14}" text-anchor="middle" font-size="14" fill="${col}" class="mono">${r.calls}</text>
    <text x="962" y="${y + 14}" text-anchor="end" font-size="14" fill="${col}" class="mono">${Math.round(r.totS)} s</text>
  </g>
`;
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Total context tokens for a 22-field form on 2 pages: screenshots ${en(results.T1.M1.inputTot)}; Playwright MCP ${en(results.T1.M2.inputTot)}; Playwright CLI ${en(results.T1.M7b.inputTot)}; Colibri browse_task ${en(best)}.">
  <defs>
    <linearGradient id="bad" x1="0" x2="1"><stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#ef4444"/></linearGradient>
    <linearGradient id="good" x1="0" x2="1"><stop offset="0" stop-color="#22d3ee"/><stop offset="1" stop-color="#34d399"/></linearGradient>
  </defs>
  <style>
    text { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; }
    .mono { font-family: ui-monospace, SFMono-Regular, "Cascadia Code", Consolas, Menlo, monospace; }
    .bar { transform-box: fill-box; transform-origin: left center; animation: grow 9s cubic-bezier(.2,.8,.2,1) infinite; }
    @keyframes grow { 0% { transform: scaleX(0); } 22%,93% { transform: scaleX(1); } 100% { transform: scaleX(0); } }
    .val { animation: val 9s ease infinite; }
    @keyframes val { 0%,18% { opacity: 0; } 26%,93% { opacity: 1; } 100% { opacity: 0; } }
    .badge { animation: badge 9s ease infinite; }
    @keyframes badge { 0%,30% { opacity: 0; transform: translateY(6px); } 38%,93% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; } }
  </style>
  <rect width="${W}" height="${H}" rx="18" fill="#0d1117"/>
  <rect x=".75" y=".75" width="${W - 1.5}" height="${H - 1.5}" rx="17.5" fill="none" stroke="#30363d" stroke-width="1.5"/>
  <text x="32" y="46" font-size="21" font-weight="800" fill="#f0f6fc">Total context tokens to finish the same task</text>
  <text x="32" y="72" font-size="13.5" fill="#8b949e">Task T1: grant application, 22 fields on 2 pages, dependent menus, autocomplete, confirmation, read the protocol number. Linear scale.</text>
  <text x="902" y="98" text-anchor="middle" font-size="12" fill="#8b949e" letter-spacing="1">CALLS</text>
  <text x="962" y="98" text-anchor="end" font-size="12" fill="#8b949e" letter-spacing="1">TIME</text>
${g}  <g class="badge">
    <rect x="520" y="${TOP + 3 * STEP - 6}" width="300" height="80" rx="10" fill="#0f172a" stroke="#34d399"/>
    <text x="540" y="${TOP + 3 * STEP + 16}" font-size="15" font-weight="800" fill="#6ee7b7">${ratio('M1')}× fewer than screenshots</text>
    <text x="540" y="${TOP + 3 * STEP + 38}" font-size="15" font-weight="800" fill="#67e8f9">${ratio('M2')}× fewer than Playwright MCP</text>
    <text x="540" y="${TOP + 3 * STEP + 60}" font-size="15" font-weight="800" fill="#a5f3fc">${ratio('M7b')}× fewer than Playwright CLI</text>
  </g>
</svg>
`;
fs.writeFileSync(path.join(ROOT, 'docs', 'assets', 'token-race.svg'), svg);
console.error(`grafico: docs/assets/token-race.svg (${rows.length} righe) · rapporti T1: screenshot ${ratio('M1')}×, Playwright MCP ${ratio('M2')}×, Playwright CLI ${ratio('M7b')}×`);
