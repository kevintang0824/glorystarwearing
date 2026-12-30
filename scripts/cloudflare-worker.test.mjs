import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import nodemailer from 'nodemailer';
import { createCloudflareWorker } from '../server/cloudflare-worker.mjs';
import www from '../server/cloudflare-www.mjs';
import { recipient } from '../server/inquiry.mjs';

const migration = fs.readFileSync(new URL('../migrations/0001_inquiries.sql', import.meta.url), 'utf8');
const payload = {
  requestId: 'a344f680-a4cb-4fad-9d22-b8f645b0dbe1',
  name: 'QA buyer',
  email: 'buyer@example.test',
  message: 'Synthetic requirements: 48 sets\nNavy M, custom logo',
  interest: 'activewear-sets',
  sku: 'QA-SKU',
  product: 'QA Product',
  source: 'https://glorystarwearing.com/es/products/test-style/?private=qa#sample',
  page: 'https://glorystarwearing.com/es/request-a-quote/?session=qa',
};
const endpoint = 'https://glorystarwearing.com/api/inquiry/';
const post = (body = payload, headers = {}) => new Request(endpoint, { method: 'POST', headers: {
  origin: 'https://glorystarwearing.com', 'content-type': 'application/json', 'cf-connecting-ip': '192.0.2.1', ...headers,
}, body: typeof body === 'string' ? body : JSON.stringify(body) });

function fixture(t, send = async () => ({ accepted: [recipient] })) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gsw-inquiry-test-'));
  const file = path.join(dir, 'local.sqlite');
  let sql = new DatabaseSync(file);
  sql.exec(migration);
  t.after(() => { sql.close(); fs.rmSync(dir, { recursive: true, force: true }); });
  const bindings = {
    INQUIRY_EMAIL_ENABLED: 'true', SMTP_HOST: 'smtp.example.test', SMTP_PORT: '465',
    SMTP_USER: recipient, SMTP_PASSWORD: 'test-only', INQUIRY_RATE_SECRET: 'fixture-only-identifier-key-1234567890',
    INQUIRY_DB: {
      withSession(mode) {
        assert.equal(mode, 'first-primary');
        return { prepare: query => ({ bind: (...args) => ({
          run: async () => sql.prepare(query).run(...args),
          first: async () => sql.prepare(query).get(...args) || null,
          all: async () => ({ results: sql.prepare(query).all(...args) }),
        }) }) };
      },
    },
    ASSETS: { fetch: async () => new Response('static asset') },
  };
  const mails = [];
  let clock = Date.parse('2026-12-30T00:00:00Z');
  const createWorker = () => createCloudflareWorker({
    now: () => clock,
    createTransport: () => ({ sendMail: async mail => { mails.push(mail); return send(mail); } }),
  });
  let worker = createWorker();
  return {
    bindings, mails,
    read: () => sql.prepare('SELECT * FROM inquiries').all(),
    abandonClaim: () => sql.prepare("UPDATE inquiries SET state = 'sending', lease_until = 1").run(),
    restart() { sql.close(); sql = new DatabaseSync(file); worker = createWorker(); },
    advance(ms) { clock += ms; },
    fetch: (request = post()) => worker.fetch(request, bindings),
    cron: () => worker.scheduled({}, bindings),
  };
}

test('SMTP-disabled or unconfigured mail does not hide server intake or lose inquiries across restarts', async t => {
  const f = fixture(t);
  f.bindings.INQUIRY_EMAIL_ENABLED = 'false';
  delete f.bindings.SMTP_PASSWORD;
  assert.deepEqual(await (await f.fetch(new Request(endpoint))).json(), { enabled: true, emailEnabled: false });
  const result = await f.fetch();
  assert.equal(result.status, 202);
  assert.deepEqual(await result.json(), { status: 'accepted', reference: payload.requestId, notification: 'pending' });
  f.restart();
  assert.equal(f.read()[0].state, 'queued');
  assert.equal(JSON.parse(f.read()[0].payload).message, payload.message);
  assert.equal(f.mails.length, 0);
  f.bindings.INQUIRY_EMAIL_ENABLED = 'true';
  f.bindings.SMTP_PASSWORD = 'test-only';
  await f.cron();
  assert.equal(f.mails.length, 1);
  assert.equal((await f.fetch()).status, 200);
  assert.equal(f.mails.length, 1);
});

test('concurrent requests and later IP changes create a single stored inquiry and SMTP notification', async t => {
  let finish, started;
  const smtp = new Promise(resolve => { finish = resolve; });
  const sending = new Promise(resolve => { started = resolve; });
  const f = fixture(t, async () => { started(); return smtp; });
  const first = f.fetch(post({ ...payload, to: 'outside@example.test' }));
  await sending;
  const duplicate = await f.fetch(post(payload, { 'cf-connecting-ip': '192.0.2.55' }));
  assert.equal(duplicate.status, 202);
  finish({ accepted: [recipient] });
  const result = await first;
  assert.equal(result.status, 200);
  assert.equal(result.headers.get('Cache-Control'), 'no-store');
  const receipt = await result.json();
  assert.equal(receipt.reference, payload.requestId);
  assert.equal(receipt.notification, 'sent');
  assert.doesNotMatch(JSON.stringify(receipt), /buyer@example|Synthetic requirements/);
  f.restart();
  assert.equal((await f.fetch()).status, 200);
  assert.equal((await f.fetch(post({ ...payload, message: 'Changed' }))).status, 409);
  assert.equal(f.read().length, 1);
  assert.equal(f.mails.length, 1);
  const mail = f.mails[0];
  assert.equal(mail.to, recipient);
  assert.deepEqual(mail.replyTo, { address: payload.email });
  assert.match(mail.subject, /Glory Star Wear.*QA-SKU/);
  assert.ok(mail.text.includes(payload.message));
  assert.ok(mail.text.includes('https://glorystarwearing.com/es/products/test-style/'));
  assert.doesNotMatch(mail.text, /private=|session=|outside@example/);
  const transport = nodemailer.createTransport({ streamTransport: true, buffer: true });
  const wire = (await transport.sendMail(mail)).message.toString();
  assert.match(wire, /Content-Type: text\/plain/);
  assert.match(wire, /Synthetic requirements: 48 sets\r?\nNavy M, custom logo/);
});

test('recoverable SMTP failure preserves inputs, returns failure, and retries the same reference', async t => {
  let ready = false;
  const f = fixture(t, async () => {
    if (!ready) throw Object.assign(new Error('private diagnostic'), { responseCode: 451, command: 'DATA' });
    return { accepted: [recipient] };
  });
  const failed = await f.fetch();
  assert.equal(failed.status, 502);
  assert.deepEqual(await failed.json(), { error: 'notification_unconfirmed', reference: payload.requestId });
  assert.equal(f.read()[0].state, 'retry');
  assert.equal((await f.fetch()).status, 502);
  f.restart();
  ready = true;
  f.advance(5000);
  assert.equal((await f.fetch()).status, 200);
  assert.equal(f.read()[0].state, 'notified');
  assert.equal(f.read().length, 1);
  assert.equal(f.mails.length, 2);
  assert.equal(f.mails[0].messageId, f.mails[1].messageId);
});

test('unknown SMTP outcomes and expired claims require private reconciliation before resending', async t => {
  const f = fixture(t, async () => { throw Object.assign(new Error('ack lost'), { command: 'DATA', code: 'ESOCKET' }); });
  assert.equal((await f.fetch()).status, 502);
  assert.equal(f.read()[0].state, 'uncertain');
  f.advance(30 * 60_000);
  await f.cron();
  assert.equal((await f.fetch()).status, 502);
  assert.equal(f.mails.length, 1);
  f.abandonClaim();
  f.restart();
  await f.cron();
  assert.equal(f.read()[0].state, 'uncertain');
  assert.equal(f.mails.length, 1);
});

test('spoofed forwarding headers do not bypass the persisted limit; sensitive rate data expires', async t => {
  const f = fixture(t);
  f.bindings.INQUIRY_EMAIL_ENABLED = 'false';
  for (let i = 0; i < 6; i++) {
    if (i === 3) f.restart();
    const result = await f.fetch(post({ ...payload, requestId: `a344f680-a4cb-4fad-9d22-b8f645b0dbe${i}` }, { 'x-forwarded-for': `192.0.2.${i}` }));
    assert.equal(result.status, i < 5 ? 202 : 429);
  }
  assert.equal(f.read().length, 5);
  assert.doesNotMatch(JSON.stringify(f.read()), /192\.0\.2\.1/);
  f.advance(24 * 60 * 60_000);
  await f.cron();
  assert.ok(f.read().every(row => row.client_key === null));
  f.advance(89 * 24 * 60 * 60_000);
  await f.cron();
  assert.equal(f.read().length, 0);
});

test('origin, content, size, honeypot and delivery receipts fail closed without a write or send', async t => {
  const f = fixture(t);
  for (const [request, status] of [
    [post(payload, { origin: 'https://outside.example' }), 403],
    [post(payload, { 'sec-fetch-site': 'cross-site' }), 403],
    [post('x'.repeat(12001)), 413],
    [post('{'), 400],
    [post(payload, { 'content-type': 'text/plain' }), 415],
    [post({ ...payload, website_confirm: 'bot' }), 400],
    [post({ ...payload, message: '' }), 400],
    [post({ ...payload, email: 'buyer@example.test\r\nBcc:other@example.test' }), 400],
    [post({ ...payload, source: 'https://other.example/products/test/' }), 400],
    [new Request(endpoint, { method: 'PUT' }), 405],
  ]) assert.equal((await f.fetch(request)).status, status);
  delete f.bindings.INQUIRY_RATE_SECRET;
  assert.equal((await f.fetch()).status, 503);
  assert.equal((await (await f.fetch(new Request(endpoint))).json()).enabled, false);
  assert.equal(f.read().length, 0);
  assert.equal(f.mails.length, 0);
});

test('a failed insert yields 503 and never invokes SMTP', async t => {
  const f = fixture(t);
  f.bindings.INQUIRY_DB = { withSession() { return { prepare() { throw Error('private SQL details'); } }; } };
  const result = await f.fetch();
  assert.equal(result.status, 503);
  assert.doesNotMatch(await result.text(), /private SQL/);
  assert.equal(f.mails.length, 0);
});

test('static pages, unknown API paths and www canonical redirects stay separate', async t => {
  const f = fixture(t);
  assert.equal(await (await f.fetch(new Request('https://glorystarwearing.com/products/'))).text(), 'static asset');
  assert.equal((await f.fetch(new Request('https://glorystarwearing.com/api/unknown/'))).status, 404);
  assert.equal((await f.fetch(new Request('https://qa.workers.dev/api/inquiry/'))).status, 404);
  const result = await www.fetch(new Request('https://www.glorystarwearing.com/request-a-quote/?sku=123'));
  assert.equal(result.status, 308);
  assert.equal(result.headers.get('Location'), 'https://glorystarwearing.com/request-a-quote/?sku=123');
});
