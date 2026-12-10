'use strict';

const fs = require('node:fs');
const path = require('node:path');

function copyProduction(serverRoot, targetRoot) {
  serverRoot = fs.realpathSync(serverRoot);
  const modulesRoot = fs.realpathSync(path.join(serverRoot, 'node_modules'));
  if (fs.existsSync(targetRoot)) throw new Error('Destinazione dipendenze già esistente.');
  const rootPackage = JSON.parse(fs.readFileSync(path.join(serverRoot, 'package.json'), 'utf8'));
  const visited = new Set();
  const required = Object.keys(rootPackage.dependencies ?? {}).map((name) => ({ name, from: serverRoot, optional: false }));

  while (required.length) {
    const { name, from, optional } = required.pop();
    if (!/^(?:@[a-z0-9._-]+\/)?[a-z0-9._-]+$/i.test(name)) throw new Error(`Nome dipendenza non valido: ${name}`);
    let cursor = from;
    let directory;
    while (cursor.startsWith(serverRoot)) {
      const candidate = path.join(cursor, 'node_modules', ...name.split('/'));
      if (fs.existsSync(path.join(candidate, 'package.json'))) { directory = candidate; break; }
      const parent = path.dirname(cursor);
      if (parent === cursor) break;
      cursor = parent;
    }
    if (!directory) {
      if (optional) continue;
      throw new Error(`Dipendenza di produzione mancante: ${name}`);
    }
    const real = fs.realpathSync(directory);
    const relative = path.relative(modulesRoot, real);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) throw new Error(`Dipendenza fuori da node_modules: ${name}`);
    if (visited.has(real)) continue;
    visited.add(real);
    const pkg = JSON.parse(fs.readFileSync(path.join(real, 'package.json'), 'utf8'));
    const target = path.join(targetRoot, relative);
    fs.cpSync(real, target, { recursive: true, dereference: false, filter: (source) => source === real || path.basename(source) !== 'node_modules' });
    for (const dependency of Object.keys(pkg.dependencies ?? {})) required.push({ name: dependency, from: real, optional: false });
    for (const dependency of Object.keys(pkg.optionalDependencies ?? {})) required.push({ name: dependency, from: real, optional: true });
  }
  return visited.size;
}

if (require.main === module) {
  try { const count = copyProduction(process.argv[2], process.argv[3]); process.stdout.write(`Dipendenze di produzione copiate: ${count}.\n`); }
  catch (error) { process.stderr.write(`${error.message}\n`); process.exitCode = 1; }
}

module.exports = { copyProduction };
