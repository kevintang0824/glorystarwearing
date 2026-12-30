import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../assets/inquiry-email.js', import.meta.url), 'utf8');

export function loadDraftHelper(window, form, language = 'en') {
  const links = [];
  form.append = link => links.push(link);
  const document = {
    documentElement: { lang: language },
    querySelectorAll: () => [],
    createElement: () => ({
      focus() {},
      removeAttribute(name) { delete this[name]; },
    }),
  };
  vm.runInNewContext(source, { window, document, WeakMap });
  return links;
}
