import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudflareWorker } from '../server/cloudflare-worker.mjs';
import www from '../server/cloudflare-www.mjs';
import { recipient } from '../server/inquiry.mjs';

const payload = { requestId: 'a344f680-a4cb-4fad-9d22-b8f645b0dbe1', name: 'Migration QA', email: 'buyer@example.test', message: 'Test inquiry', interest: 'leggings' };
const env = () => ({ INQUIRY_EMAIL_ENABLED: 'true', SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465', SMTP_USER: recipient, SMTP_PASSWORD: 'test-only', ASSETS: { fetch: async () => new Response('static asset') } });
const post = (body = payload, headers = {}) => new Request('https://glorystarwearing.com/api/inquiry/', { method: 'POST', headers: { origin: 'https://glorystarwearing.com', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });

test('Workers adapter preserves inquiry delivery, readiness and retry semantics', async () => {
  const sent = []; let checks = 0;
  const worker = createCloudflareWorker({ createTransport: () => ({ verify: async () => { checks++; }, sendMail: async mail => { sent.push(mail); return { accepted: [recipient] }; } }), log: () => {} });
  const bindings = env();
  const readiness = await worker.fetch(new Request('https://glorystarwearing.com/api/inquiry/'), bindings);
  assert.deepEqual(await readiness.json(), { enabled: true }); assert.equal(checks, 1);
  for (let i = 0; i < 2; i++) {
    const result = await worker.fetch(post(), bindings);
    assert.equal(result.status, 200); assert.equal(result.headers.get('Cache-Control'), 'no-store');
    assert.equal((await result.json()).reference, payload.requestId);
  }
  assert.equal(sent.length, 1); assert.equal(sent[0].to, recipient); assert.equal(sent[0].replyTo.address, payload.email);
});

test('spoofed forwarding headers cannot bypass the Workers client limit', async () => {
  const worker = createCloudflareWorker({ createTransport: () => ({ sendMail: async () => ({ accepted: [recipient] }) }), log: () => {} });
  const bindings = env();
  for (let i = 0; i < 6; i++) {
    const result = await worker.fetch(post({ ...payload, requestId: `a344f680-a4cb-4fad-9d22-b8f645b0dbe${i}` }, { 'x-vercel-forwarded-for': `192.0.2.${i}`, 'x-forwarded-for': `192.0.2.${i}` }), bindings);
    assert.equal(result.status, i < 5 ? 200 : 429);
  }
});

test('invalid origins, streamed oversized bodies and unsupported methods never send email', async () => {
  let sends = 0;
  const worker = createCloudflareWorker({ createTransport: () => ({ sendMail: async () => { sends++; } }), log: () => {} });
  const bindings = env();
  assert.equal((await worker.fetch(post(payload, { origin: 'https://attacker.example' }), bindings)).status, 403);
  assert.equal((await worker.fetch(post('x'.repeat(12001)), bindings)).status, 413);
  assert.equal((await worker.fetch(post('{'), bindings)).status, 400);
  assert.equal((await worker.fetch(post(payload, { 'content-type': 'text/plain' }), bindings)).status, 415);
  const put = await worker.fetch(new Request('https://glorystarwearing.com/api/inquiry/', { method: 'PUT' }), bindings);
  assert.equal(put.status, 405); assert.equal(put.headers.get('Allow'), 'GET, POST'); assert.equal(sends, 0);
});

test('missing secrets and SMTP rejection never claim a delivery', async () => {
  const worker = createCloudflareWorker({ createTransport: () => ({ verify: async () => { throw Error('private diagnostic'); }, sendMail: async () => { throw Error('private diagnostic'); } }), log: () => {} });
  const bindings = env();
  const readiness = await worker.fetch(new Request('https://glorystarwearing.com/api/inquiry/'), bindings);
  assert.deepEqual(await readiness.json(), { enabled: false });
  const failed = await worker.fetch(post(), bindings); assert.equal(failed.status, 502); assert.doesNotMatch(await failed.text(), /private diagnostic/);
  delete bindings.SMTP_PASSWORD;
  assert.equal((await worker.fetch(post(), bindings)).status, 503);
});

test('static pages, unknown API paths and www canonical redirects stay separate', async () => {
  const worker = createCloudflareWorker();
  assert.equal(await (await worker.fetch(new Request('https://glorystarwearing.com/products/'), env())).text(), 'static asset');
  assert.equal((await worker.fetch(new Request('https://glorystarwearing.com/api/unknown/'), env())).status, 404);
  const result = await www.fetch(new Request('https://www.glorystarwearing.com/request-a-quote/?sku=123'));
  assert.equal(result.status, 308); assert.equal(result.headers.get('Location'), 'https://glorystarwearing.com/request-a-quote/?sku=123');
});
