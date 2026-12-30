import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import assert from 'node:assert/strict';

// Overlay reviewed content on the retained Cloudflare release, preserving every
// unrelated deployed asset. Internal reports and the source packet stay local.
const root = path.resolve(import.meta.dirname, '..');
const base = path.join(root, '.wrangler/deploy-assets');
const target = path.join(root, '.wrangler/seo-release-2026-11-27-r2');
const origin = 'https://glorystarwearing.com';
const digest = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const oldHome = fs.readFileSync(path.join(base, 'index.html'), 'utf8');
const newHome = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
assert.equal(digest(Buffer.from(oldHome)), '69c96ecf31bdddd136dd22d5a871c91c7c516218de01bc740adf32d0ddc5ff9f', 'Unexpected retained production release');
assert.equal(newHome.replace('<a href="/blog/">Activewear blog</a> · ', '').replaceAll('2026-11-27', '2026-11-17').replaceAll('\r\n', '\n'), oldHome.replaceAll('\r\n', '\n'), 'Homepage changes exceed this SEO release');
const oldSitemap = fs.readFileSync(path.join(base, 'sitemap.xml'), 'utf8');
let sitemap = fs.readFileSync(path.join(root, 'sitemap.xml'), 'utf8');
assert.equal(sitemap.replace('<lastmod>2026-11-27</lastmod>', '<lastmod>2026-11-17</lastmod>'), oldSitemap, 'Unexpected core sitemap change');
const posts = JSON.parse(fs.readFileSync(path.join(root, 'blog/posts.json'), 'utf8'));
assert.equal(posts.length, 3, 'Expected three reviewed articles');
const latest = posts.map(p => p.date).sort().at(-1);
const additions = [{ url: origin + '/blog/', date: latest }, ...posts.map(post => ({ url: origin + post.path, date: post.date }))];
for (const entry of additions) assert.ok(!sitemap.includes(`<loc>${entry.url}</loc>`));
sitemap = sitemap.replace('</urlset>', additions.map(p => `  <url><loc>${p.url}</loc><lastmod>${p.date}</lastmod></url>`).join('\n') + '\n</urlset>');
assert.ok(!fs.existsSync(target), 'Use a fresh staging directory; do not replace a prior release silently');
fs.cpSync(base, target, { recursive: true, mode: fs.constants.COPYFILE_FICLONE });
const overlay = ['index.html', 'llms.txt', 'blog/index.html', 'assets/buyer-briefs/leggings-sample-scorecard.csv', ...posts.map(post => post.path.slice(1) + 'index.html')];
for (const file of overlay) {
  assert.ok(!file.includes('..'));
  fs.mkdirSync(path.dirname(path.join(target, file)), { recursive: true });
  fs.copyFileSync(path.join(root, file), path.join(target, file));
}
fs.writeFileSync(path.join(target, 'sitemap.xml'), sitemap);
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1]);
assert.equal(urls.length, 1030);
assert.equal(new Set(urls).size, urls.length);
for (const url of urls) {
  const route = new URL(url).pathname;
  const file = path.join(target, route === '/' ? 'index.html' : route + 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  assert.ok(html.includes(`rel="canonical" href="${url}"`), `Missing canonical: ${url}`);
  assert.ok(!/<meta\b[^>]*name="robots"[^>]*content="[^"]*noindex/.test(html), `Noindex: ${url}`);
}
const files = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name), relative = path.relative(target, full);
    if (e.isDirectory()) walk(full);
    else {
      assert.ok(!/(^|\/)(?:node_modules|scripts|catalog-data|\.env)/.test(relative), `Internal file: ${relative}`);
      assert.ok(!/\.(?:mjs|md|log|jsonc)$/.test(relative));
      const before = path.join(base, relative);
      if (!overlay.includes(relative) && relative !== 'sitemap.xml') assert.ok(fs.readFileSync(before).equals(fs.readFileSync(full)), `Unrelated asset changed: ${relative}`);
      files.push({ path: relative, sha256: digest(fs.readFileSync(full)) });
    }
  }
}
walk(target);
assert.ok(files.length <= 20000);
const evidence = { date: '2026-11-27', target, baseRelease: '60b7ddf6-317f-4665-9811-05bd44f47130', files: files.length, canonicalUrls: urls.length, overlay: [...overlay, 'sitemap.xml'], manifest: files };
fs.writeFileSync(path.join(root, '.wrangler/seo-release-2026-11-27.json'), JSON.stringify(evidence, null, 2));
console.log(JSON.stringify({ target, files: files.length, canonicalUrls: urls.length, overlay: evidence.overlay }, null, 2));
