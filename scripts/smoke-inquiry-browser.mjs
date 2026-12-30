import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const release = path.resolve(import.meta.dirname, '../.wrangler/inquiry-release');
const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'gsw-browser-'));
const chrome = process.env.GSW_TEST_CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const attempts = new Map();
const server = createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (pathname === '/api/inquiry/' && req.method === 'POST') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks));
    const previous = attempts.get(body.requestId) || [];
    previous.push(body);
    attempts.set(body.requestId, previous);
    res.writeHead(previous.length === 1 ? 502 : 202, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(previous.length === 1
      ? { error: 'notification_unconfirmed', reference: body.requestId }
      : { status: 'accepted', reference: body.requestId, notification: 'pending' }));
    return;
  }
  const file = path.join(release, pathname + (pathname.endsWith('/') ? 'index.html' : ''));
  try {
    const type = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(file)];
    const contents = await fs.readFile(file);
    res.writeHead(200, type ? { 'Content-Type': type } : {});
    res.end(contents);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
const proc = spawn(chrome, [
  '--headless', '--no-first-run', '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--no-proxy-server',
  `--user-data-dir=${profile}`, '--remote-debugging-port=0', 'about:blank',
], { stdio: 'ignore' });

async function until(check) {
  for (let i = 0; i < 150; i++) {
    try { const result = await check(); if (result) return result; } catch { /* Retry while loading. */ }
    await delay(50);
  }
  throw Error('Timed out waiting for Chrome or a test condition');
}

let socket;
try {
  const port = await until(async () => (await fs.readFile(path.join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0]);
  const pages = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  socket = new WebSocket(pages.find(entry => entry.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let seq = 0;
  const pending = new Map();
  socket.onmessage = event => {
    const data = JSON.parse(event.data);
    if (!data.id) return;
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    if (data.error) reject(Error(data.error.message));
    else resolve(data.result);
  };
  const cdp = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async expression => {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw Error(exceptionDetails.exception?.description || exceptionDetails.text);
    return result.value;
  };
  await cdp('Network.enable');
  await cdp('Network.setBlockedURLs', { urls: ['https://*', 'http://localhost/*'] });
  for (const language of ['', 'fr', 'es', 'pt', 'ru', 'zh-cn']) {
    for (const width of [390, 1280]) {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
      const route = `${language ? '/' + language : ''}/request-a-quote/`;
      const item = '/products/training-bra-59231/';
      const query = new URLSearchParams({ sku: 'QA-SKU', product: 'QA style', source: item, interest: 'sports-bras' });
      await cdp('Page.navigate', { url: base + route + '?' + query });
      await until(() => evaluate(`location.pathname === ${JSON.stringify(route)} && Boolean(document.querySelector('.gsw-email-inquiry button'))`));
      const first = await evaluate(`(() => {
        const form = document.querySelector('[data-whatsapp-form]');
        form.querySelector('[data-field="name"]').value = 'Synthetic buyer';
        form.querySelector('[data-field="email"]').value = 'buyer@example.test';
        form.querySelector('textarea').value = 'Fake requirements: blue samples';
        window.open = () => null;
        const whatsapp = form.querySelector('[type="submit"]');
        whatsapp.click();
        const fallback = form.querySelector('a[target="_blank"][href^="https://wa.me"]');
        form.querySelector('.gsw-email-inquiry button').click();
        return { valid:form.checkValidity(), unlocked:!whatsapp.disabled, fallback:fallback?.href };
      })()`);
      assert.equal(first.valid, true, route + ' ' + width);
      assert.equal(first.unlocked, true);
      const whatsapp = new URL(first.fallback).searchParams.get('text');
      assert.match(whatsapp, /QA-SKU/);
      assert.match(whatsapp, /Fake requirements: blue samples/);
      assert.ok(whatsapp.includes('https://glorystarwearing.com' + (language ? '/' + language : '') + item) || whatsapp.includes(base + (language ? '/' + language : '') + item));
      const status = 'document.querySelector(".gsw-email-inquiry [role=status]")';
      const failed = await until(() => evaluate(status + '.textContent'));
      assert.doesNotMatch(failed, /Inquiry received|Demande reçue|Consulta recibida|Pedido recebido|Запрос получен|询盘已收到/);
      assert.equal(await evaluate('document.querySelector("[data-whatsapp-form] textarea").value'), 'Fake requirements: blue samples');
      await evaluate('document.querySelector(".gsw-email-inquiry button").click()');
      await until(() => evaluate(`Boolean(${status}.textContent) && ${status}.textContent !== ${JSON.stringify(failed)}`));
      assert.match(await evaluate(status + '.textContent'), /Inquiry received|Demande reçue|Consulta recibida|Pedido recebido|Запрос получен|询盘已收到/);
      const home = language ? '/' + language + '/' : '/';
      await cdp('Page.navigate', { url: base + home });
      await until(() => evaluate(`location.pathname === ${JSON.stringify(home)} && Boolean(document.querySelector("form.elementor-form .gsw-email-inquiry"))`));
      const homeDraft = await evaluate(`(() => {
        const form = document.querySelector('form.elementor-form');
        form.querySelector('[autocomplete="name"]').value = 'Synthetic homepage buyer';
        form.querySelector('[type="email"]').value = 'buyer@example.test';
        form.querySelector('textarea').value = 'Synthetic homepage requirements';
        window.open = () => { throw Error('Simulated browser block'); };
        const button = form.querySelector('[type="submit"]');
        button.click();
        const link = form.querySelector('a[target="_blank"][href^="https://wa.me"]');
        return !button.disabled && link?.href;
      })()`);
      assert.match(new URL(homeDraft).searchParams.get('text'), /Synthetic homepage requirements/);
    }
  }
  assert.equal(attempts.size, 12);
  for (const pair of attempts.values()) {
    assert.equal(pair.length, 2);
    assert.deepEqual(pair[0], pair[1]);
    assert.equal(pair[0].sku, 'QA-SKU');
    assert.equal(pair[0].message, 'Fake requirements: blue samples');
    assert.match(pair[0].source, /^https:\/\/glorystarwearing\.com\//);
  }
  console.log('Chrome desktop/mobile: 12 localized quote retries and 12 homepage drafts with blocked WhatsApp popups');
} finally {
  socket?.close();
  await new Promise(resolve => server.close(resolve));
  proc.kill();
  await new Promise(resolve => {
    if (proc.exitCode !== null || proc.signalCode !== null) resolve();
    else proc.once('exit', resolve);
  });
  await fs.rm(profile, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
}
