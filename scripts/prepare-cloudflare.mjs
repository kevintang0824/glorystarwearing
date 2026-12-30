import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');
const sourceArg = process.argv.indexOf('--source');
const source = path.resolve(root, sourceArg < 0 ? '.vercel/output/static' : process.argv[sourceArg + 1]);
const target = path.join(root, '.wrangler/deploy-assets');
if (source === target || !fs.existsSync(path.join(source, 'index.html'))) throw new Error('A complete, separate release directory is required.');
if (source === path.join(root, '.vercel/output/static')) {
  const check = spawnSync(process.execPath, ['scripts/postbuild-check.mjs'], { cwd: root, stdio: 'inherit' });
  if (check.status !== 0) process.exit(check.status || 1);
}
const files = [];
const walk = directory => {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const full = path.join(directory, entry.name);
    const relative = path.relative(source, full).split(path.sep).join('/');
    if (entry.isSymbolicLink()) throw new Error(`Symlink in release: ${relative}`);
    if (/(^|\/)(?:\.[^/]+|node_modules|server|scripts|api|catalog-data)(?:\/|$)/.test(relative) && !relative.startsWith('.well-known/')) throw new Error(`Private path in release: ${relative}`);
    if (/\.(?:md|mjs|toml|jsonc|env|log)$/i.test(relative) || /^(?:package(?:-lock)?\.json|vercel\.json|_url_map\.json)$/i.test(relative)) throw new Error(`Internal file in release: ${relative}`);
    if (entry.isDirectory()) walk(full);
    else {
      const bytes = fs.statSync(full).size;
      if (bytes > 25 * 1024 * 1024) throw new Error(`Asset exceeds free hosting limit: ${relative}`);
      files.push({ path: relative, bytes });
    }
  }
};
walk(source);
if (files.length + 2 > 20000) throw new Error('Release exceeds the free plan file limit.');
for (const file of ['index.html', 'request-a-quote/index.html', 'assets/inquiry-email.js', 'sitemap.xml', 'robots.txt', '404.html']) {
  if (!files.some(entry => entry.path === file)) throw new Error(`Required release file missing: ${file}`);
}
const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const redirects = config.redirects.filter(rule => !rule.has);
for (const rule of redirects) {
  if (!fs.existsSync(path.join(source, rule.destination, 'index.html'))) throw new Error(`Missing redirect destination: ${rule.destination}`);
}
fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
for (const file of files) {
  const output = path.join(target, file.path);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.copyFileSync(path.join(source, file.path), output, fs.constants.COPYFILE_FICLONE);
  // The retained Vercel release stays intact; disclose the actual host in all
  // six policy translations of the Cloudflare deployment.
  if (/(^|\/)privacy-policy\/index\.html$/.test(file.path)) {
    fs.writeFileSync(output, fs.readFileSync(output, 'utf8').replaceAll('Vercel', 'Cloudflare'));
  }
}
fs.writeFileSync(path.join(target, '_redirects'), redirects.map(rule => `${rule.source} ${rule.destination} ${rule.permanent ? 308 : 302}`).join('\n') + '\n');
fs.writeFileSync(path.join(target, '_headers'), config.headers.map(rule => [
  rule.source.replace(/\(\.\*\)/g, '*'),
  ...rule.headers.map(header => `  ${header.key}: ${header.value}`),
].join('\n')).join('\n\n') + '\n');
const evidence = {
  preparedAt: new Date().toISOString(), source: path.relative(root, source),
  files: files.length, bytes: files.reduce((sum, file) => sum + file.bytes, 0),
  legacyRedirects: redirects.length,
  indexSha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(target, 'index.html'))).digest('hex'),
};
fs.writeFileSync(path.join(root, '.wrangler/migration-evidence.json'), JSON.stringify(evidence, null, 2) + '\n');
console.log(JSON.stringify(evidence, null, 2));
