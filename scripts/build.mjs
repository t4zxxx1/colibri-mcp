// Crea dist/colibri.mcpb: copia extension/, installa solo le dipendenze di esecuzione e impacchetta.
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { execFileSync } from 'node:child_process';

const root = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const ext = path.join(root, 'extension');
const out = path.join(root, 'dist');
const build = path.join(out, 'build');
const mcpb = path.join(root, 'node_modules/@anthropic-ai/mcpb/dist/cli/cli.js');

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
// 0.5.34: package.json, both lockfiles, server package, manifest, server.json and the server's own version must agree
const { checkVersions } = await import('./check-versions.mjs');
const versions = checkVersions(root);
if (versions.wrong.length) {
  console.error('Versioni diverse da package.json ' + versions.want + ':\n' + versions.wrong.map((x) => '  ' + x.where + ': ' + x.v).join('\n'));
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(ext, build, { recursive: true, filter: (src) => path.basename(src) !== 'node_modules' });
execFileSync(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['ci', '--omit=dev', '--no-audit', '--no-fund'], {
  cwd: path.join(build, 'server'),
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
// interfacce grafiche di Playwright (trace viewer, recorder, report HTML): non servono a runtime
fs.rmSync(path.join(build, 'server/node_modules/playwright-core/lib/vite'), { recursive: true, force: true });

execFileSync(process.execPath, [mcpb, 'validate', path.join(build, 'manifest.json')], { stdio: 'inherit' });
execFileSync(process.execPath, [mcpb, 'pack', build, path.join(out, 'colibri.mcpb')], { stdio: 'inherit' });
console.log(`\nPronto: ${path.join(out, 'colibri.mcpb')} (versione ${pkg.version})`);
