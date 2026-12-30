import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/privacy-controls.js', import.meta.url), 'utf8');

test('decline, accept, revoke and re-accept update consent without loading GA twice', () => {
  const nodes = [], controls = {}, head = [];
  let choice;
  const window = {
    localStorage: { getItem: () => choice, setItem: (_, value) => { choice = value; } },
  };
  const element = () => ({
    setAttribute() {},
    querySelector(selector) {
      return controls[selector] ||= { addEventListener: (_, handler) => { controls[selector].click = handler; } };
    },
  });
  const document = {
    currentScript: { dataset: { measurementId: 'G-TEST' } }, readyState: 'complete',
    getElementById: () => null, createElement: element, addEventListener() {},
    body: { append: item => nodes.push(item) }, head: { append: item => head.push(item) },
  };
  vm.runInNewContext(source, { document, window });
  assert.equal(window.gtag, undefined);
  controls['[data-cookie-decline]'].click();
  assert.equal(window.gtag, undefined);
  controls['[data-cookie-accept]'].click();
  controls['[data-cookie-decline]'].click();
  controls['[data-cookie-accept]'].click();
  const updates = window.dataLayer.filter(args => args[0] === 'consent' && args[1] === 'update');
  assert.deepEqual(Array.from(updates, args => args[2].analytics_storage), ['granted', 'denied', 'granted']);
  assert.equal(head.filter(item => item.src?.includes('googletagmanager.com')).length, 1);
  assert.equal(choice, 'accepted');
});
