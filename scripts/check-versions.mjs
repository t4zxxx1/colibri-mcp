// 0.5.34: every file that states the version of Colibri must state the same one (blocking check, run by build.mjs).
// uso: node scripts/check-versions.mjs [root]   — exit 1 with the list of mismatches.
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

export function versions(root) {
  const json = (f) => JSON.parse(fs.readFileSync(path.join(root, f), 'utf8'));
  const out = [];
  const add = (where, v) => out.push({ where, v: v ?? '(missing)' });
  const pkg = json('package.json');
  add('package.json', pkg.version);
  for (const f of ['package-lock.json', 'extension/server/package-lock.json']) {
    if (!fs.existsSync(path.join(root, f))) continue;
    const l = json(f);
    add(f + ' version', l.version);
    add(f + ' packages[""].version', l.packages?.['']?.version);
  }
  add('extension/server/package.json', json('extension/server/package.json').version);
  add('extension/manifest.json', json('extension/manifest.json').version);
  if (fs.existsSync(path.join(root, 'server.json'))) {
    const s = json('server.json');
    add('server.json version', s.version);
    for (const [i, p] of (s.packages || []).entries()) add(`server.json packages[${i}].version`, p.version);
  }
  const index = fs.readFileSync(path.join(root, 'extension/server/index.js'), 'utf8');
  add('extension/server/index.js McpServer version', /new McpServer\(\{\s*name:\s*'colibri',\s*version:\s*'([^']+)'/.exec(index)?.[1]);
  return out;
}

export function checkVersions(root) {
  const all = versions(root);
  const want = all[0].v;
  const wrong = all.filter((x) => x.v !== want);
  // the newest changelog entry is this version; the npm package and the server declare the same dependencies
  const log = fs.existsSync(path.join(root, 'CHANGELOG.md')) ? /^## (\S+)/m.exec(fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8'))?.[1] : null;
  all.push({ where: 'CHANGELOG.md newest entry', v: log ?? '(missing)' });
  if (log !== want) wrong.push(all[all.length - 1]);
  const deps = (f) => JSON.stringify(Object.entries(JSON.parse(fs.readFileSync(path.join(root, f), 'utf8')).dependencies || {}).sort());
  const same = deps('package.json') === deps('extension/server/package.json');
  all.push({ where: 'dependencies package.json = extension/server/package.json', v: same ? want : 'different' });
  if (!same) wrong.push(all[all.length - 1]);
  return { want, all, wrong };
}

if (process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url)) {
  const root = path.resolve(process.argv[2] || path.join(path.dirname(url.fileURLToPath(import.meta.url)), '..'));
  const r = checkVersions(root);
  for (const x of r.all) console.log((x.v === r.want ? 'ok   ' : 'DIFF ') + x.where + ': ' + x.v);
  if (r.wrong.length) { console.error(`Version mismatch: ${r.wrong.length} file(s) differ from package.json ${r.want}`); process.exit(1); }
  console.log('All version fields: ' + r.want);
}
