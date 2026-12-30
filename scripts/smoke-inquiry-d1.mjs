import assert from 'node:assert/strict';
import { getPlatformProxy } from 'wrangler';
import { createCloudflareWorker } from '../server/cloudflare-worker.mjs';

const local = await getPlatformProxy({
  configPath: 'wrangler.jsonc',
  persist: { path: '.wrangler/inquiry-local-state/v3' },
  remoteBindings: false,
});
try {
  const env = {
    INQUIRY_DB: local.env.INQUIRY_DB,
    INQUIRY_EMAIL_ENABLED: 'false',
    INQUIRY_RATE_SECRET: 'synthetic-local-no-delivery-test-key',
  };
  const worker = createCloudflareWorker({ createTransport() { throw Error('Network SMTP prohibited in local smoke test'); } });
  const url = 'https://glorystarwearing.com/api/inquiry/';
  assert.deepEqual(await (await worker.fetch(new Request(url), env)).json(), { enabled: true, emailEnabled: false });
  const requestId = crypto.randomUUID();
  const payload = {
    requestId, name: 'Synthetic local fixture', email: 'qa@example.test', interest: 'leggings',
    message: 'Synthetic local-only requirements', sku: 'QA-SKU',
    source: 'https://glorystarwearing.com/fr/products/synthetic-only/',
  };
  try {
    for (let i = 0; i < 2; i++) {
      const req = new Request(url, {
        method: 'POST',
        headers: { origin: 'https://glorystarwearing.com', 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await worker.fetch(req, env);
      const body = await result.json();
      assert.equal(result.status, 202, JSON.stringify(body));
      assert.deepEqual(body, { status: 'accepted', reference: requestId, notification: 'pending' });
    }
    const row = await env.INQUIRY_DB.prepare('SELECT COUNT(*) AS count FROM inquiries WHERE reference = ?').bind(requestId).first();
    assert.equal(row.count, 1);
  } finally {
    await env.INQUIRY_DB.prepare('DELETE FROM inquiries WHERE reference = ?').bind(requestId).run();
  }
  console.log('Local D1 binding: migration, Worker receipt and durable replay passed');
} finally {
  await local.dispose();
}
