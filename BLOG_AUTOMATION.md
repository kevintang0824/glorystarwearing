# Daily Reddit blog publishing

The Daily Reddit blog schedule is paused (since 2026-10-28). The retained workflow is manual-only and still targets the former Vercel host. Production moved to Cloudflare on 2026-11-25; migrate and validate the publishing steps before running or restoring that workflow.

Each run reads weekly top posts from activewear, yoga, apparel-startup, clothing-startup, and small-business communities. It selects recent activewear product discussions, then uses the OpenAI Responses API to write one original English article around an approved site keyword. The article links to its Reddit sources and a relevant Glory Star Wear guide.

The workflow keeps one post per Shanghai calendar day. A retry on the same day reuses the existing post and continues deployment. If no suitable recent Reddit discussion is available, that run publishes nothing.

## Required GitHub Actions secrets

- Add OPENAI_API_KEY under Settings → Secrets and variables → Actions → New repository secret. The workflow uses this key to generate the article.
- Add a Vercel access token scoped to the Glory Star Wear team as VERCEL_TOKEN in the same Actions secrets page. Set an expiration date and rotate the token before it expires. The team and project IDs are already configured in the workflow.

After article generation, the workflow commits the blog files to main, builds the production output with the existing release build, overlays the blog pages and sitemap entries, and deploys to Vercel.

The empty blog archive remains `noindex,follow` and is omitted from the release sitemap until the first article exists. Once posts are present, the archive and article URLs are added with publication dates, and the release build runs the site SEO audit before deployment.

## Editorial rules

- Reddit provides qualitative topic signals, not evidence of general product performance.
- Articles paraphrase themes, omit usernames, and link to public source threads.
- The generator rejects unsupported company facts and specific performance claims.
- SEO keywords come from the site's activewear topic map; each article links to its matching guide.

## Reviewed content packet — 2026-11-27

Three reviewed articles and their public discussion references are retained in `catalog-data/reviewed-blog-2026-11-27.json`. Render without network requests using:

```sh
node scripts/render-reviewed-blog.mjs catalog-data/reviewed-blog-2026-11-27.json
```

This is idempotent for identical content and rejects overwriting different article HTML. It preserves other manifest entries, regenerates the archive, and links the articles to a downloadable sample scorecard. Unknown Reddit scores are omitted. Publication dates are recorded as calendar dates, rather than an invented future time.

The Cloudflare SEO release overlays only the reviewed blog, scorecard, homepage discovery link, sitemap and navigation summary onto the retained production assets. Internal research files stay outside the public bundle. `scripts/indexnow-submit.mjs` includes published blog manifest URLs and checks the live sitemap before submitting; acceptance is not indexing evidence.
