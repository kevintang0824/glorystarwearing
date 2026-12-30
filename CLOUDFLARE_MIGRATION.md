# Cloudflare hosting

## SEO content release — 27 November 2026

- Current main production version: `820ce85d-5d8c-46f0-a1cf-5841c77db270`.
- Overlaid three reviewed blog articles, the now-indexable blog archive, a CSV
  sample scorecard, homepage discovery link, navigation summary and sitemap.
  Sitemap now contains 1,030 English canonical URLs; other assets were preserved.
- All eight changed paths returned HTTP 200 and matched the staged SHA-256
  digests. The full core audit verified 1,025 pages immediately; the sole
  timed-out page passed a targeted retry with exact release-byte agreement.
  All 21 legacy redirects passed. Local predeploy checks passed: 93.
- IndexNow accepted five changed/new canonical URLs with HTTP 200. Node's
  direct connection to the notification endpoint timed out; the verified
  payload was successfully sent with curl. This does not establish indexing.
- GSC reads are blocked by the connected Windsor plan's account limit.
  Semrush and Bing Webmaster are not connected. No dashboard sitemap
  submission, paid upgrade, account disconnection or backlink outreach occurred.
- Header-only requests for Googlebot, bingbot and OAI-SearchBot returned 200;
  PerplexityBot returned 403. These are not requests from verified crawler IPs.
  Review Cloudflare crawler/WAF logs before concluding actual crawler access.
  No crawler security setting was changed.
- The earlier `deploy-assets` bundle is retained for comparison/rollback. The
  deployed bundle is `.wrangler/seo-release-2026-11-27-r2`. Logs and receipts use
  the `.wrangler/seo-*2026-11-27*` prefix. A human-readable research report and
  execution status are outside the public site in `../seo-growth-2026-11-27/`.

## Verified state — 25 November 2026

- Original canonical domain restored with HTTP 200; www redirects permanently.
- Main production version: `60b7ddf6-317f-4665-9811-05bd44f47130`.
- WWW production version: `a7087c8a-338d-46c1-a397-c1b19cfd290c`.
- All 1,026 English sitemap URLs, Organization identity checks and 21 legacy
  redirects passed the existing production audit. Thirty representative pages
  across all six languages and eleven shared/media assets passed additional
  production checks; sampled assets matched local SHA-256 digests.
- Custom 404 and inquiry API origin/method rejection were verified live.
  Homepage and quote form were also opened in a browser.
- 27 release gates and 30 inquiry/adapter tests passed locally.
- Automatic SMTP remains disabled: no `SMTP_PASSWORD` secret is configured.
  WhatsApp and mailto entry points remain available. No test email has been sent.
- No paid subscription was activated, and no mailbox DNS record was changed.
- The network could not complete TLS connections to `workers.dev`; production
  validation was performed on the original domain after attaching zone routes.
  The existing Google-Extended robots restriction remains unchanged.

Detailed local evidence is in `.wrangler/cloudflare-production-seo.log`,
`.wrangler/live-migration-check.json` and `.wrangler/migration-evidence.json`.

The existing `glorystarwearing.com` static release is served by the
`glorystarwearing` Worker. Static requests go directly to Workers Static Assets;
only `/api/*` invokes application code. `glorystarwearing-www` permanently
redirects the www host to the canonical host, retaining path and query string.

The initial release is copied from the previously verified
`.vercel/output/static` bundle. `npm run cloudflare:prepare` first runs the
existing 27 postbuild gates, rejects private files and oversized assets, copies
the complete release, translates the Vercel redirect/cache rules, and updates
the six privacy notices to identify Cloudflare. The original Vercel bundle is
kept intact for rollback and comparison. Only `.wrangler/deploy-assets` is
published; source, environment files, credentials and internal reports are not.

## Release commands

```sh
npm ci
npm run cloudflare:prepare
npx wrangler deploy --config wrangler.jsonc
npx wrangler deploy --config wrangler-www.jsonc
```

For a freshly rebuilt and independently verified static release, prepare with
`node scripts/prepare-cloudflare.mjs --source /absolute/path/to/release`.
The default command validates the retained Vercel bundle and fails if governed
core HTML differs from current source; it does not silently discard new edits.

## Inquiry email

The existing WhatsApp and direct-email entry points remain present. Automatic
SMTP delivery uses the same validation, fixed recipient, retry references and
instance rate limits as before. The Worker uses Cloudflare's client IP, ignores
visitor-supplied forwarding headers, and limits JSON bodies before parsing.

The recipient remains `kevin@glorystarwears.com`. No mailbox DNS records are
changed. This release does not subscribe to a new paid email service.

SMTP is disabled until privately configured and verified:

1. In Cloudflare Workers & Pages, open `glorystarwearing` → Settings → Variables
   and Secrets. Add an encrypted secret named `SMTP_PASSWORD` using the mailbox's
   client authorization code. Do not put it in source, a chat, or this document.
   Equivalent local command: `npx wrangler secret put SMTP_PASSWORD --config
   wrangler.jsonc` (interactive hidden input).
2. Verify the mailbox's actual SMTP host, port and account. The retained defaults
   are `smtp.qiye.163.com`, port `465`, and `kevin@glorystarwears.com`; these must be
   tested, not assumed working.
3. Enable `INQUIRY_EMAIL_ENABLED` only for the controlled validation deployment.
   Confirm `/api/inquiry/` returns `{"enabled":true}` (which performs TLS and
   SMTP authentication without sending mail).
4. With the owner's authorization, submit one clearly marked migration test
   inquiry, then confirm the intended mailbox received it. SMTP acceptance
   alone does not prove inbox receipt. Keep the same reference when retrying.
5. Keep the enabled state in `wrangler.jsonc` for subsequent deployments after
   successful validation. A missing secret or failed authentication keeps the
   email button hidden; WhatsApp and direct-email remain available.

## Domain cutover and rollback

Bind the canonical Worker to the existing proxied zone route
`glorystarwearing.com/*`, and the redirect Worker to
`www.glorystarwearing.com/*`. This does not change MX, TXT or other website zones.
Route settings belong in the two Wrangler configurations after verification.

The original zone had no Worker routes before migration. To return traffic to
the former origin, remove only these two newly added routes (do not delete
Workers, the zone, or DNS records). The Vercel origin currently returns
`402 DEPLOYMENT_DISABLED`, so this rollback would restore the outage until
Vercel service is separately resumed.

The paused `.github/workflows/daily-reddit-blog.yml` still targets Vercel and
must not be run to publish this Cloudflare deployment. Update and validate the
content build pipeline before re-enabling blog automation.
