import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const repoRoot = path.resolve(import.meta.dirname, '..');
const seoAuditScript = path.join(repoRoot, 'scripts', 'seo-audit.mjs');

function createCatalogFixture({ placeProductsIn = 'public', missingSlug = '', initialCatalogCards = 24, extraSitemapUrls = [] } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsw-seo-audit-test-'));
  const products = Array.from({ length: 1002 }, (_, index) => {
    const id = String(index + 1).padStart(4, '0');
    return { slug: `sample-item-${id}`, route: `/products/sample-item-${id}/` };
  });

  // Copy real tracked root index.html, 404.html, robots.txt, and blog/posts.json? Use minimal valid fixture for catalog/sitemap checks.
  fs.writeFileSync(path.join(dir, 'index.html'), '<!doctype html><html lang="en"><head><title>Glory Star Wear</title><meta name="description" content="Activewear manufacturer"><link rel="canonical" href="https://glorystarwearing.com/"></head><body><main><h1>Glory Star Wear</h1><a href="/products/">Products</a></main></body></html>');
  fs.writeFileSync(path.join(dir, '404.html'), '<!doctype html><html lang="en"><head><title>Not Found</title><meta name="robots" content="noindex,follow"></head><body><h1>404</h1></body></html>');
  fs.writeFileSync(path.join(dir, 'robots.txt'), 'User-agent: *\nAllow: /\nSitemap: https://glorystarwearing.com/sitemap.xml\n');
  fs.mkdirSync(path.join(dir, 'blog'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'blog', 'posts.json'), '[]\n');
  fs.writeFileSync(path.join(dir, 'blog', 'index.html'), '<!doctype html><html lang="en"><head><title>Blog</title><meta name="robots" content="noindex,follow"><link rel="canonical" href="https://glorystarwearing.com/blog/"></head><body><h1>Blog</h1></body></html>');

  const sitemapEntries = [
    '  <url><loc>https://glorystarwearing.com/</loc></url>',
    '  <url><loc>https://glorystarwearing.com/products/</loc></url>',
    ...products.map((item) => `  <url><loc>https://glorystarwearing.com${item.route}</loc></url>`),
    ...extraSitemapUrls.map((url) => `  <url><loc>${url}</loc></url>`),
  ];
  fs.writeFileSync(
    path.join(dir, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapEntries.join('\n')}\n</urlset>\n`,
  );

  if (placeProductsIn !== 'none') {
    const base = placeProductsIn === 'public' ? path.join(dir, 'public') : dir;
    const productsDir = path.join(base, 'products');
    fs.mkdirSync(productsDir, { recursive: true });
    const cards = Array.from({ length: 24 }, (_, idx) => `<article data-catalog-item="${idx + 1}"></article>`).join('');
    const crawlLinks = products.map((item) => `<a href="${item.route}">${item.slug}</a>`).join('');
    fs.writeFileSync(
      path.join(productsDir, 'index.html'),
      `<!doctype html><html lang="en"><head><title>Products</title><link rel="canonical" href="https://glorystarwearing.com/products/"></head><body><div data-catalog-feed="/products/catalog-index.json" data-catalog-total="1002">${cards}</div><details class="catalog-crawl-index">${crawlLinks}</details></body></html>`,
    );
    fs.writeFileSync(
      path.join(productsDir, 'catalog-index.json'),
      JSON.stringify(products.map((item) => ({ route: item.route }))),
    );
    fs.writeFileSync(
      path.join(productsDir, 'catalog-manifest.json'),
      JSON.stringify({ catalogIndexEntries: 1002, initialCatalogCards }),
    );
    for (const item of products) {
      if (item.slug === missingSlug) continue;
      const itemDir = path.join(productsDir, item.slug);
      fs.mkdirSync(itemDir, { recursive: true });
      fs.writeFileSync(path.join(itemDir, 'index.html'), `<!doctype html><html lang="en"><head><title>${item.slug}</title></head><body><h1>${item.slug}</h1></body></html>`);
    }
  }

  return dir;
}

function runSeoAudit(dir) {
  const result = spawnSync(process.execPath, [seoAuditScript], {
    cwd: dir,
    env: { ...process.env, SEO_AUDIT_ROOT: dir },
    encoding: 'utf8',
  });
  const output = (result.stdout || '') + (result.stderr || '');
  const codes = [...output.matchAll(/^ERROR \[([^\]]+)\] (.*)$/gm)].map((match) => ({
    code: match[1],
    message: match[2],
  }));
  return { status: result.status, output, codes };
}

test('positive: clean checkout with products generated only in public/ passes catalog and sitemap target checks', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'public' });
  try {
    const { codes } = runSeoAudit(dir);
    const pathErrors = codes.filter((item) =>
      ['catalog-delivery', 'catalog-html-budget', 'catalog-initial-cards', 'catalog-feed-attributes', 'catalog-feed', 'catalog-crawl-index', 'catalog-feed-target', 'catalog-manifest-delivery', 'sitemap-target'].includes(item.code),
    );
    assert.deepEqual(pathErrors, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('negative: missing single generated product HTML in public/ still fails catalog-feed-target and sitemap-target', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'public', missingSlug: 'sample-item-0500' });
  try {
    const { status, codes } = runSeoAudit(dir);
    assert.equal(status, 1);
    assert.ok(codes.some((item) => item.code === 'catalog-feed-target' && item.message.includes('/products/sample-item-0500/')));
    assert.ok(codes.some((item) => item.code === 'sitemap-target' && item.message.includes('/products/sample-item-0500/')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('negative: missing products in both root and public fails catalog-delivery and sitemap-target', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'none' });
  try {
    const { status, codes } = runSeoAudit(dir);
    assert.equal(status, 1);
    assert.ok(codes.some((item) => item.code === 'catalog-delivery'));
    const sitemapMissing = codes.filter((item) => item.code === 'sitemap-target');
    assert.equal(sitemapMissing.length, 1003);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('negative: tracked non-product page missing from root fails sitemap-target even if stale copy exists in public/', () => {
  const dir = createCatalogFixture({
    placeProductsIn: 'public',
    extraSitemapUrls: ['https://glorystarwearing.com/about-glory-star-wear/'],
  });
  try {
    const stalePublicDir = path.join(dir, 'public', 'about-glory-star-wear');
    fs.mkdirSync(stalePublicDir, { recursive: true });
    fs.writeFileSync(path.join(stalePublicDir, 'index.html'), '<!doctype html><html><body>stale</body></html>');
    const { status, codes } = runSeoAudit(dir);
    assert.equal(status, 1);
    assert.ok(codes.some((item) => item.code === 'sitemap-target' && item.message.includes('https://glorystarwearing.com/about-glory-star-wear/')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('negative: invalid catalog manifest in public/ still fails catalog-manifest-delivery', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'public', initialCatalogCards: 12 });
  try {
    const { status, codes } = runSeoAudit(dir);
    assert.equal(status, 1);
    assert.ok(codes.some((item) => item.code === 'catalog-manifest-delivery'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('positive: legacy checkout with products/ in root still passes without public/', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'root' });
  try {
    const { codes } = runSeoAudit(dir);
    const pathErrors = codes.filter((item) =>
      ['catalog-delivery', 'catalog-html-budget', 'catalog-initial-cards', 'catalog-feed-attributes', 'catalog-feed', 'catalog-crawl-index', 'catalog-feed-target', 'catalog-manifest-delivery', 'sitemap-target'].includes(item.code),
    );
    assert.deepEqual(pathErrors, []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('negative: declared blog article missing from root/blog fails even if stale file exists in public/blog', () => {
  const dir = createCatalogFixture({ placeProductsIn: 'public' });
  try {
    const slug = 'sample-missing-blog-post';
    const date = '2026-11-27';
    const route = `/blog/${date}-${slug}/`;
    fs.writeFileSync(path.join(dir, 'blog', 'posts.json'), JSON.stringify([{ date, slug, path: route }]));
    const staleBlogDir = path.join(dir, 'public', 'blog', `${date}-${slug}`);
    fs.mkdirSync(staleBlogDir, { recursive: true });
    fs.writeFileSync(path.join(staleBlogDir, 'index.html'), '<!doctype html><html><body>stale</body></html>');
    const { status, codes } = runSeoAudit(dir);
    assert.equal(status, 1);
    assert.ok(codes.some((item) => item.code === 'blog-article-target' && item.message.includes(`${date}-${slug}`)));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
