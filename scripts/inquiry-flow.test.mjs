import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadDraftHelper } from './test-inquiry-browser.mjs';

const source = fs.readFileSync(new URL('../assets/seo-pages.js', import.meta.url), 'utf8');

function fixture(query = '', consent = 'declined', popup = true, pathname = '/request-a-quote/') {
  const events = [], navigations = [], listeners = {};
  const select = (values) => ({
    value: '', options: values.map(value => ({ value, text: value })), selectedIndex: 0,
  });
  const interest = select(['', 'leggings', 'sports-bras']);
  const route = select(['', 'selected-styles', 'custom-design', 'sample-evaluation']);
  const fields = [
    { value: 'Buyer Preview', dataset: { label: 'Name' } },
    { value: 'qa@example.com', dataset: { label: 'Email' } },
    { value: 'Private sample requirements', dataset: { label: 'Requirements' } },
  ];
  const button = { disabled: false, setAttribute() {}, removeAttribute() {} };
  const form = {
    dataset: {}, addEventListener(name, fn) { listeners[name] = fn; },
    reportValidity: () => true,
    querySelector: () => button, querySelectorAll: () => fields,
  };
  const window = {
    location: {
      origin: 'https://glorystarwearing.com', pathname,
      search: query, href: 'https://glorystarwearing.com' + pathname + query,
      assign: url => navigations.push(url),
    },
    localStorage: { getItem: () => consent },
    gtag: (...args) => events.push(args),
    open: () => popup ? { opener: {}, location: { replace: url => navigations.push(url) } } : null,
    setTimeout() {},
  };
  const document = {
    addEventListener: (name, fn) => fn(),
    querySelector: selector => selector.includes('data-field="interest"') ? interest
      : selector.includes('data-field="route"') ? route : null,
    querySelectorAll: selector => selector.includes('form[data-whatsapp-form]') ? [form] : [],
  };
  const links = loadDraftHelper(window, form);
  vm.runInNewContext(source, { document, window, URL, URLSearchParams });
  return { links, interest, route, listeners, events, navigations, button };
}

test('commercial links preselect only supported product and project routes', () => {
  const valid = fixture('?interest=leggings&route=sample-evaluation');
  assert.equal(valid.interest.value, 'leggings');
  assert.equal(valid.route.value, 'sample-evaluation');
  const invalid = fixture('?interest=unknown&route=https://example.com');
  assert.equal(invalid.interest.value, '');
  assert.equal(invalid.route.value, '');
});

test('form analytics require consent, count one start and never include form answers', () => {
  const declined = fixture();
  declined.listeners.input();
  assert.equal(declined.events.length, 0);
  const accepted = fixture('', 'accepted');
  accepted.listeners.input(); accepted.listeners.input();
  assert.equal(accepted.events.length, 1);
  assert.equal(accepted.events[0][1], 'quote_form_start');
  assert.doesNotMatch(JSON.stringify(accepted.events), /qa@example|Buyer Preview|Private sample/);
});

test('one draft navigation per submit, with no false confirmed-lead event', () => {
  const f = fixture('?interest=leggings&route=custom-design', 'accepted');
  const event = { preventDefault() {} };
  f.listeners.submit(event);
  assert.equal(f.navigations.length, 1);
  assert.equal(f.button.disabled, false);
  assert.match(decodeURIComponent(f.navigations[0]), /qa@example.com/);
  assert.equal(f.events[0][1], 'whatsapp_draft_opened');
  assert.doesNotMatch(JSON.stringify(f.events), /generate_lead|qa@example|Private sample/);
});

test('blocked popups expose a reusable draft link and unlock the form without leaving it', () => {
  const f = fixture('', 'declined', false);
  f.listeners.submit({ preventDefault() {} });
  assert.equal(f.navigations.length, 0);
  assert.equal(f.button.disabled, false);
  assert.equal(f.links[0].target, '_blank');
  assert.match(f.links[0].href, /^https:\/\/wa.me\/8618020755949\?text=/);
  f.listeners.input();
  assert.equal(f.links[0].hidden, true);
  assert.equal(f.links[0].href, undefined);
  f.listeners.submit({ preventDefault() {} });
  assert.equal(f.links.length, 1);
  assert.equal(f.links[0].hidden, false);
  assert.equal(f.events.length, 0);
});


test('SKU inquiry keeps the current language and rejects external or malformed source URLs', () => {
  for (const prefix of ['', '/fr', '/es', '/pt', '/ru', '/zh-cn']) {
    for (const source of ['/products/training-bra-59231/', '/fr/products/training-bra-59231/']) {
      const f = fixture('?' + new URLSearchParams({ sku:'SP-test', product:'Test style', source }), 'declined', true, prefix + '/request-a-quote/');
      f.listeners.submit({ preventDefault() {} });
      const draft = new URL(f.navigations[0]).searchParams.get('text');
      assert(draft.includes('Product page: https://glorystarwearing.com' + prefix + '/products/training-bra-59231/'));
      assert(draft.includes('SKU: SP-test'));
    }
  }
  for (const source of ['https://evil.example/products/test/', '//evil.example/', '/products/../', '/products/test/?email=private']) {
    const f=fixture('?' + new URLSearchParams({source}));
    f.listeners.submit({preventDefault(){}});
    assert(!new URL(f.navigations[0]).searchParams.get('text').includes('Product page:'));
  }
});
