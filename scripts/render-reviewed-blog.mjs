import fs from 'node:fs';
import path from 'node:path';
import { articleHtml, renderIndex } from './reddit-daily-blog.mjs';

// Deterministic rendering of an editorially reviewed source packet; no API calls.
const root = path.resolve(import.meta.dirname, '..');
const packetPath = path.resolve(process.argv[2] || '');
if (!process.argv[2]) throw new Error('Pass the reviewed article JSON file.');
const packet = JSON.parse(fs.readFileSync(packetPath, 'utf8'));
const manifest = path.join(root, 'blog/posts.json');
const posts = JSON.parse(fs.readFileSync(manifest, 'utf8'));
const seen = new Set();
const rendered = [];
for (const draft of packet.articles) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(packet.date) || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(draft.slug)) throw new Error('Unsafe article date or slug.');
  if (seen.has(draft.slug)) throw new Error('Duplicate article slug.');
  seen.add(draft.slug);
  if (!/^\/[a-z0-9-]+\/$/.test(draft.guideRoute) || !fs.existsSync(path.join(root, draft.guideRoute, 'index.html'))) throw new Error('Missing related guide.');
  if (draft.sections.length < 4 || draft.faqs.length !== 3 || !draft.sources.length) throw new Error('Incomplete reviewed article.');
  for (const source of draft.sources) {
    if (!/^https:\/\/www\.reddit\.com\/r\/[A-Za-z0-9_]+\/comments\/[A-Za-z0-9]+\//.test(source.url)) throw new Error('Unexpected discussion URL.');
  }
  const words = [draft.introduction, ...draft.sections.flatMap(s => s.paragraphs), draft.conclusion, ...draft.faqs.flatMap(f => [f.question, f.answer])].join(' ').trim().split(/\s+/).length;
  if (words < 500 || words > 1800) throw new Error(`Review article length: ${draft.slug} (${words}).`);
  const route = `/blog/${packet.date}-${draft.slug}/`;
  const file = path.join(root, route, 'index.html');
  const html = articleHtml({ ...draft, words, keyword: { route: draft.guideRoute } }, packet.date, draft.sources, packet.date);
  // Permit identical rerenders, but never silently replace different reviewed prose.
  if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') !== html) throw new Error(`Refusing to overwrite different article: ${route}`);
  rendered.push({ file, html, post: {
    date: packet.date, title: draft.title, slug: draft.slug, path: route,
    description: draft.description, excerpt: draft.excerpt,
    primaryKeyword: draft.primaryKeyword, secondaryKeywords: draft.secondaryKeywords,
    topicAngle: draft.topicAngle, wordCount: words, sources: draft.sources,
  } });
}
for (const { file, html, post } of rendered) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
  const old = posts.findIndex(p => p.path === post.path);
  if (old >= 0) posts[old] = post; else posts.push(post);
}
posts.sort((a, b) => b.date.localeCompare(a.date) || a.path.localeCompare(b.path));
fs.writeFileSync(manifest, JSON.stringify(posts, null, 2) + '\n');
fs.writeFileSync(path.join(root, 'blog/index.html'), renderIndex(posts));
console.log(`Rendered ${rendered.length} reviewed articles; archive contains ${posts.length}.`);
