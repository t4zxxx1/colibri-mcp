// Runs the modules of "npm test" one by one, does not stop at the first failure and names each failed check
// in a GitHub annotation. Exits with an error if any module fails.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const only = process.argv.slice(2);
const modules = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).scripts.test
  .split('&&').map((x) => x.trim().replace(/^node /, '')).filter((m) => !only.length || only.some((o) => m.includes(o)));
const failed = [];
for (const m of modules) {
  const t0 = Date.now();
  const r = spawnSync(process.execPath, [m], { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 15 * 60_000, killSignal: 'SIGKILL' });
  const out = (r.stdout || '') + (r.stderr || '');
  const s = Math.round((Date.now() - t0) / 1000);
  if (r.status === 0) { console.log(`ok      ${m} ${s} s`); continue; }
  failed.push(m);
  console.log(`FAILED  ${m} ${s} s (exit ${r.status}, signal ${r.signal})\n${out.slice(-12000)}`);
  const lines = out.split('\n');
  const at = lines.findIndex((l) => /AssertionError|^\s*(FAIL|KO|ERR)\b|✗|Error:/.test(l));
  const why = (at < 0 ? lines.slice(-12) : lines.slice(at, at + 12)).join('\n').slice(0, 1500);
  console.log(`::error file=${m},title=${m} (${s} s)::` + why.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'));
}
console.log(failed.length ? `${failed.length} of ${modules.length} modules failed: ${failed.join(', ')}` : `all ${modules.length} modules passed`);
process.exit(failed.length ? 1 : 0);
