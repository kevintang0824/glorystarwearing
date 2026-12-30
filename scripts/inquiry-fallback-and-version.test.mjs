import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  inquiryEmailScript,
  inquiryScripts,
  inquiryScriptVersion,
  normalizeAnalyticsMarkup,
  seoPagesScript,
} from './analytics-config.mjs';
import { updateHomeDraft } from './stage-inquiry-release.mjs';
import { loadDraftHelper } from './test-inquiry-browser.mjs';

const root = path.resolve(import.meta.dirname, '..');

function extractHomepageHandler(html) {
  const match = html.match(/<script\b[^>]*id="glorystarwearing-inquiry-handler"[^>]*>([\s\S]*?)<\/script>/i);
  assert.ok(match, 'Homepage inquiry handler script block not found');
  return match[1];
}

function runHomepageFixture(scriptSource, { loadHelper = true, popup = true, openThrows = false, lang = 'en-US' } = {}) {
  const navigations = [], events = [], listeners = {}, fallbackLinks = [];
  const submitButton = { disabled: false, setAttribute() {}, removeAttribute() {} };
  const fields = [
    { name: 'name', value: 'Homepage Buyer', closest: () => ({ querySelector: () => ({ textContent: 'Your name' }) }) },
    { name: 'email', value: 'buyer@example.test', closest: () => ({ querySelector: () => ({ textContent: 'Business email' }) }) },
    { name: 'message', value: 'Need 50 seamless sets', closest: () => ({ querySelector: () => ({ textContent: 'Requirements' }) }) },
  ];
  const form = {
    dataset: {},
    getAttribute: attr => attr === 'name' ? 'homepage_inquiry' : null,
    reportValidity: () => true,
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    append(link) { fallbackLinks.push(link); },
    querySelector(selector) {
      if (selector === "button[type='submit']") return submitButton;
      if (selector === 'a[data-gsw-whatsapp-fallback]') return fallbackLinks[0] || null;
      return null;
    },
    querySelectorAll(selector) {
      assert.ok(selector.includes(":not([name='website_confirm'])"), 'Homepage handler must exclude honeypot field');
      return fields;
    },
  };
  const window = {
    location: { origin: 'https://glorystarwearing.com', pathname: '/', href: 'https://glorystarwearing.com/' },
    localStorage: { getItem: () => 'declined' },
    gtag: (...args) => events.push(args),
    open: () => {
      if (openThrows) throw new Error('Simulated browser popup block');
      return popup ? { opener: {}, location: { replace: url => navigations.push(url) } } : null;
    },
    setTimeout() {},
  };
  const document = {
    documentElement: { lang },
    getElementById: () => null,
    addEventListener() {},
    querySelector: () => null,
    createElement: () => ({
      focus() {},
      setAttribute() {},
      removeAttribute(name) { delete this[name]; },
    }),
    querySelectorAll(selector) {
      if (selector === 'form.elementor-form') return [form];
      return [];
    },
  };
  const links = loadHelper ? loadDraftHelper(window, form, lang.toLowerCase().replace(/^en-.+$/, 'en')) : fallbackLinks;
  vm.runInNewContext(scriptSource, { document, window, URL, encodeURIComponent });
  const dispatch = (name, arg) => (listeners[name] || []).forEach(fn => fn(arg));
  return { form, submitButton, navigations, links, dispatch };
}

function runLocalizedSiteFixture({ loadHelper = true, popup = true, openThrows = false, code = 'es' } = {}) {
  const source = fs.readFileSync(path.join(root, 'assets/localized-site.js'), 'utf8');
  const navigations = [], listeners = {}, fallbackLinks = [];
  const submitButton = { disabled: false, setAttribute() {}, removeAttribute() {} };
  const productInput = { value: '', dataset: { label: 'Producto' } };
  const fields = [
    { value: 'Localized Buyer', dataset: { label: 'Nombre' } },
    { value: 'buyer@example.test', dataset: { label: 'Correo' } },
    { value: 'Need 40 leggings', dataset: { label: 'Requisitos' } },
  ];
  const form = {
    hidden: true,
    dataset: {},
    elements: { product: productInput },
    reportValidity: () => true,
    addEventListener(name, fn) { (listeners[name] ||= []).push(fn); },
    append(link) { fallbackLinks.push(link); },
    querySelector: selector => selector === '[type="submit"]' ? submitButton : null,
    querySelectorAll(selector) {
      assert.equal(selector, 'input[data-label],textarea[data-label]');
      return fields;
    },
  };
  const contextBox = { hidden: true, textContent: '' };
  const localeConfig = {
    code,
    base: `/${code.toLowerCase()}`,
    ui: {
      greeting: 'Hola Glory Star Wear',
      product: 'Modelo',
      reference: 'Referencia',
      source: 'Página del producto',
    },
  };
  const window = {
    open: () => {
      if (openThrows) throw new Error('Simulated popup block');
      return popup ? { opener: {}, location: { replace: url => navigations.push(url) } } : null;
    },
  };
  const location = {
    origin: 'https://glorystarwearing.com',
    pathname: `/${code.toLowerCase()}/request-a-quote/`,
    search: '?sku=SP-LOC&product=Yoga%20Pant&source=/products/pant-59243/',
    href: `https://glorystarwearing.com/${code.toLowerCase()}/request-a-quote/?sku=SP-LOC`,
  };
  const document = {
    documentElement: { lang: code },
    getElementById: id => id === 'gsw-locale-data' ? { textContent: JSON.stringify(localeConfig) } : null,
    createElement: () => ({
      focus() {},
      setAttribute() {},
      removeAttribute(name) { delete this[name]; },
    }),
    querySelector: selector => selector === '[data-native-inquiry]' ? form
      : selector === '[data-native-product-context]' ? contextBox : null,
  };
  const links = loadHelper ? loadDraftHelper(window, form, code.toLowerCase()) : fallbackLinks;
  vm.runInNewContext(source, { document, window, location, URL, URLSearchParams, encodeURIComponent });
  const dispatch = (name, arg) => (listeners[name] || []).forEach(fn => fn(arg));
  return { form, submitButton, navigations, links, dispatch, contextBox };
}

test('homepage inline inquiry handler works both with GSWInquiry and when GSWInquiry fails to load', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const scriptSource = extractHomepageHandler(html);
  const submitEvent = { preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };

  const normal = runHomepageFixture(scriptSource, { loadHelper: true, popup: false });
  normal.dispatch('submit', submitEvent);
  assert.equal(normal.submitButton.disabled, false);
  assert.equal(normal.links.length, 1);
  assert.match(normal.links[0].href, /^https:\/\/wa\.me\/8618020755949\?text=/);

  const fallbackAllowed = runHomepageFixture(scriptSource, { loadHelper: false, popup: true });
  fallbackAllowed.dispatch('submit', submitEvent);
  assert.equal(fallbackAllowed.navigations.length, 1);
  assert.match(decodeURIComponent(fallbackAllowed.navigations[0]), /Need 50 seamless sets/);
  assert.equal(fallbackAllowed.submitButton.disabled, false);
  assert.equal(fallbackAllowed.form.dataset.submitting, 'false');

  const fallbackBlocked = runHomepageFixture(scriptSource, { loadHelper: false, popup: false, lang: 'fr' });
  fallbackBlocked.dispatch('submit', submitEvent);
  assert.equal(fallbackBlocked.navigations.length, 0);
  assert.equal(fallbackBlocked.submitButton.disabled, false);
  assert.equal(fallbackBlocked.links.length, 1);
  assert.equal(fallbackBlocked.links[0].target, '_blank');
  assert.equal(fallbackBlocked.links[0].rel, 'noopener noreferrer');
  assert.equal(fallbackBlocked.links[0].textContent, 'Ouvrir WhatsApp dans un nouvel onglet');
  fallbackBlocked.dispatch('input');
  assert.equal(fallbackBlocked.links[0].hidden, true);
  assert.equal(fallbackBlocked.links[0].href, undefined);
  fallbackBlocked.dispatch('submit', submitEvent);
  assert.equal(fallbackBlocked.links.length, 1);
  assert.equal(fallbackBlocked.links[0].hidden, false);

  const fallbackThrows = runHomepageFixture(scriptSource, { loadHelper: false, openThrows: true, lang: 'zh-CN' });
  fallbackThrows.dispatch('submit', submitEvent);
  assert.equal(fallbackThrows.navigations.length, 0);
  assert.equal(fallbackThrows.submitButton.disabled, false);
  assert.equal(fallbackThrows.links.length, 1);
  assert.equal(fallbackThrows.links[0].textContent, '在新标签页打开 WhatsApp');
});

test('staged updateHomeDraft generates the same GSWInquiry load-failure fallback for localized homepages', () => {
  const legacyHtml = `<!doctype html><html lang="es"><body><script id="glorystarwearing-inquiry-handler">
(() => {
\tconst whatsappNumber = "8618020755949";
\tconst analyticsAllowed = () => false;
\tdocument.querySelectorAll("form.elementor-form").forEach(function (form) {
\t\tform.addEventListener("submit", function (event) {
\t\t\tevent.preventDefault();
\t\t\tevent.stopImmediatePropagation();
\t\t\tif (!form.reportValidity()) return;
\t\t\tif (form.dataset.submitting === "true") return;
\t\t\tform.dataset.submitting = "true";
\t\t\tconst submitButton = form.querySelector("button[type='submit']");
\t\t\tif (submitButton) submitButton.disabled = true;
\t\t\tconst releaseForm = function () { form.dataset.submitting = "false"; if (submitButton) submitButton.disabled = false; };
\t\t\tconst details = Array.from(form.querySelectorAll("input:not([type='hidden']), select, textarea")).map(function (f) { return f.value; });
\t\t\tconst message = details.join("\\n");
\t\t\tconst whatsappUrl = "https://wa.me/" + whatsappNumber + "?text=" + encodeURIComponent(message);
\t\t\tconst whatsappWindow = window.open("", "_blank");
\t\t\tif (whatsappWindow) {
\t\t\t\twhatsappWindow.opener = null;
\t\t\t\twhatsappWindow.location.replace(whatsappUrl);
\t\t\t\twindow.setTimeout(releaseForm, 2500);
\t\t\t} else {
\t\t\t\twindow.location.assign(whatsappUrl);
\t\t\t}
\t\t}, true);
\t});
})();
</script></body></html>`;
  const updated = updateHomeDraft(legacyHtml);
  const scriptSource = extractHomepageHandler(updated);
  const submitEvent = { preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {} };
  const f = runHomepageFixture(scriptSource, { loadHelper: false, openThrows: true, lang: 'es' });
  f.dispatch('submit', submitEvent);
  assert.equal(f.navigations.length, 0);
  assert.equal(f.submitButton.disabled, false);
  assert.equal(f.links.length, 1);
  assert.equal(f.links[0].rel, 'noopener noreferrer');
  assert.equal(f.links[0].textContent, 'Abrir WhatsApp en una pestaña nueva');
});

test('localized-site native inquiry handler falls back safely when GSWInquiry fails to load', () => {
  const allowed = runLocalizedSiteFixture({ loadHelper: false, popup: true, code: 'es' });
  allowed.dispatch('submit', { preventDefault() {} });
  assert.equal(allowed.navigations.length, 1);
  assert.match(decodeURIComponent(allowed.navigations[0]), /SP-LOC/);
  assert.equal(allowed.submitButton.disabled, false);
  assert.equal(allowed.form.dataset.submitting, 'false');

  const blocked = runLocalizedSiteFixture({ loadHelper: false, popup: false, code: 'ru' });
  blocked.dispatch('submit', { preventDefault() {} });
  assert.equal(blocked.navigations.length, 0);
  assert.equal(blocked.submitButton.disabled, false);
  assert.equal(blocked.links.length, 1);
  assert.equal(blocked.links[0].target, '_blank');
  assert.equal(blocked.links[0].rel, 'noopener noreferrer');
  assert.equal(blocked.links[0].textContent, 'Открыть WhatsApp в новой вкладке');
  blocked.dispatch('input');
  assert.equal(blocked.links[0].hidden, true);
  assert.equal(blocked.links[0].href, undefined);

  const throwing = runLocalizedSiteFixture({ loadHelper: false, openThrows: true, code: 'pt' });
  throwing.dispatch('submit', { preventDefault() {} });
  assert.equal(throwing.navigations.length, 0);
  assert.equal(throwing.submitButton.disabled, false);
  assert.equal(throwing.links.length, 1);
  assert.equal(throwing.links[0].textContent, 'Abrir WhatsApp num novo separador');
});

test('governed inquiry script versions stay synchronized across config, normalizer, and all source HTML', () => {
  assert.equal(inquiryEmailScript, `/assets/inquiry-email.js?v=${inquiryScriptVersion}`);
  assert.equal(seoPagesScript, `/assets/seo-pages.js?v=${inquiryScriptVersion}`);

  const sample = [
    '<script defer src="/assets/inquiry-email.js?v=20261117-1"></script>',
    '<script defer src="/assets/seo-pages.js?v=20261109-2"></script>',
    '<script defer src="/assets/commercial-inquiry.js?v=20261116-1"></script>',
    '<script defer src="/assets/leggings-inquiry.js?v=20261116-1"></script>',
    '<script defer src="/assets/localized-site.js?v=20260906-1"></script>',
  ].join('\n');
  const normalized = normalizeAnalyticsMarkup(sample);
  for (const expectedSrc of Object.values(inquiryScripts)) {
    assert.ok(normalized.includes(`src="${expectedSrc}"`), `normalizeAnalyticsMarkup missed ${expectedSrc}`);
  }

  const stale = [];
  const walk = (directory) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (['.catalog-build', '.git', '.vercel', '.wrangler', 'node_modules', 'products', 'public', 'release-cache-upload'].includes(entry.name)) continue;
      const full = path.join(directory, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.html')) {
        const html = fs.readFileSync(full, 'utf8');
        const rel = path.relative(root, full);
        for (const [name, expectedSrc] of Object.entries(inquiryScripts)) {
          const pattern = new RegExp(`<script\\b[^>]*src=["'](\\/assets\\/${name}\\.js(?:\\?[^"']*)?)["'][^>]*>`, 'gi');
          for (const match of html.matchAll(pattern)) {
            if (match[1] !== expectedSrc) stale.push(`${rel}: ${match[1]}`);
          }
        }
      }
    }
  };
  walk(root);
  assert.deepEqual(stale, [], `Stale inquiry script references found: ${stale.join(', ')}`);
});
