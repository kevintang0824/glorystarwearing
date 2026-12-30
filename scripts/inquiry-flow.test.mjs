import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { loadDraftHelper } from './test-inquiry-browser.mjs';

const source = fs.readFileSync(new URL('../assets/seo-pages.js', import.meta.url), 'utf8');

function fixture(query = '', consent = 'declined', popup = true, pathname = '/request-a-quote/', { loadHelper = true, lang = 'en-US', openThrows = false } = {}) {
  const events = [], navigations = [], listeners = {}, fallbackLinks = [];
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
    dataset: {},
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    append(link) { fallbackLinks.push(link); },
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
    open: () => {
      if (openThrows) throw new Error('Simulated popup error');
      return popup ? { opener: {}, location: { replace: url => navigations.push(url) } } : null;
    },
    setTimeout() {},
  };
  const document = {
    documentElement: { lang },
    addEventListener: (name, fn) => fn(),
    createElement: () => ({
      focus() {},
      setAttribute() {},
      removeAttribute(name) { delete this[name]; },
    }),
    querySelector: selector => selector.includes('data-field="interest"') ? interest
      : selector.includes('data-field="route"') ? route : null,
    querySelectorAll: selector => selector.includes('form[data-whatsapp-form]') ? [form] : [],
  };
  const links = loadHelper ? loadDraftHelper(window, form) : fallbackLinks;
  vm.runInNewContext(source, { document, window, URL, URLSearchParams });
  const dispatch = (name, arg) => (listeners[name] || []).forEach(fn => fn(arg));
  const compatListeners = {
    input: arg => dispatch('input', arg),
    change: arg => dispatch('change', arg),
    submit: arg => dispatch('submit', arg),
  };
  return { links, interest, route, listeners: compatListeners, events, navigations, button, form };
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

test('consented whatsapp_draft_opened analytics preserves product_sku without exposing PII', () => {
  const f = fixture('?interest=sports-bras&sku=SPWX26036', 'accepted');
  f.listeners.submit({ preventDefault() {} });
  assert.equal(f.events[0][1], 'whatsapp_draft_opened');
  assert.equal(f.events[0][2].product_sku, 'SPWX26036');
  assert.equal(f.events[0][2].product_interest, 'sports-bras');
  assert.doesNotMatch(JSON.stringify(f.events), /qa@example|Buyer Preview|Private sample/);
});

test('when GSWInquiry fails to load, quote form falls back safely for allowed, blocked, and throwing popups', () => {
  const allowed = fixture('?interest=leggings&sku=SP-fallback', 'declined', true, '/request-a-quote/', { loadHelper: false });
  allowed.listeners.submit({ preventDefault() {} });
  assert.equal(allowed.navigations.length, 1);
  assert.match(allowed.navigations[0], /^https:\/\/wa\.me\/8618020755949\?text=/);
  assert.equal(allowed.button.disabled, false);
  assert.equal(allowed.form.dataset.submitting, 'false');

  const blocked = fixture('', 'declined', false, '/fr/request-a-quote/', { loadHelper: false, lang: 'fr' });
  blocked.listeners.submit({ preventDefault() {} });
  assert.equal(blocked.navigations.length, 0);
  assert.equal(blocked.button.disabled, false);
  assert.equal(blocked.links.length, 1);
  assert.equal(blocked.links[0].target, '_blank');
  assert.equal(blocked.links[0].rel, 'noopener noreferrer');
  assert.equal(blocked.links[0].textContent, 'Ouvrir WhatsApp dans un nouvel onglet');
  assert.match(blocked.links[0].href, /^https:\/\/wa\.me\/8618020755949\?text=/);
  blocked.listeners.input();
  assert.equal(blocked.links[0].hidden, true);
  assert.equal(blocked.links[0].href, undefined);
  blocked.listeners.submit({ preventDefault() {} });
  assert.equal(blocked.links.length, 1);
  assert.equal(blocked.links[0].hidden, false);

  const throwing = fixture('', 'declined', true, '/zh-cn/request-a-quote/', { loadHelper: false, lang: 'zh-CN', openThrows: true });
  throwing.listeners.submit({ preventDefault() {} });
  assert.equal(throwing.navigations.length, 0);
  assert.equal(throwing.button.disabled, false);
  assert.equal(throwing.links.length, 1);
  assert.equal(throwing.links[0].textContent, '在新标签页打开 WhatsApp');
});
