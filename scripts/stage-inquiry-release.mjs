import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { inquiryScriptVersion, inquiryScripts } from './analytics-config.mjs';

const root = path.resolve(import.meta.dirname, '..');
const origin = 'https://glorystarwearing.com';
const version = inquiryScriptVersion;
const assets = Object.keys(inquiryScripts);
const languages = ['', 'fr', 'es', 'pt', 'ru', 'zh-cn'];
const baseline = {
  'sitemap.xml': 'dae0250c14505c35530789acd7f268d3c17db22dbf978f8f920885c5ad8c4960',
  'index.html': 'ddac52a71cba365da2da771c0611764c9a03893d8753096244c6a540d640149a',
  'assets/inquiry-email.js': '4af2659ea717039b6d9272ec30d71144627cd3572e0e07375f7af0dc3c0ed51c',
  'activewear-sets-manufacturer/index.html': '0a73b2a874feb714a16216e541955ae8379f8445d831975fe051c0089b4690f4',
  'es/request-a-quote/index.html': 'b0a9e4ff8a007bdcf953e21ce8ce1ab0477e1017f2497356522acb0061ed2d26',
};
const privacy = {
  en: 'When you submit an inquiry on this site, Glory Star Wear stores your answers in a private Cloudflare database for up to 90 days and uses its business email service to notify the team. A submission receipt confirms storage. It does not confirm that someone has read the inquiry. A temporary keyed representation of the network address is removed from the active database after one day. Mailbox records are handled separately under the retention terms below.',
  fr: 'Lorsque vous envoyez une demande sur ce site, Glory Star Wear conserve vos réponses dans une base de données privée Cloudflare pendant au plus 90 jours et avertit l’équipe via sa messagerie professionnelle. Un accusé de réception confirme l’enregistrement de la demande, sans confirmer sa lecture. Un identifiant réseau calculé avec une clé est supprimé de la base active après un jour. Les messages sont conservés séparément selon les conditions ci-dessous.',
  es: 'Al enviar una consulta en este sitio, Glory Star Wear guarda tus respuestas en una base de datos privada de Cloudflare durante un máximo de 90 días y avisa al equipo por correo empresarial. El comprobante confirma que la consulta se guardó, sin confirmar que alguien la haya leído. Tras un día se elimina de la base activa el identificador de red calculado con una clave. Los mensajes se conservan por separado según los plazos indicados abajo.',
  pt: 'Ao enviar um pedido neste site, a Glory Star Wear guarda as respostas numa base de dados privada da Cloudflare durante até 90 dias e avisa a equipa por e-mail profissional. O comprovativo confirma o registo do pedido, sem confirmar a sua leitura. O identificador de rede calculado com uma chave é eliminado da base ativa após um dia. Os e-mails seguem os prazos de conservação abaixo.',
  ru: 'При отправке запроса на этом сайте Glory Star Wear хранит ответы в закрытой базе Cloudflare до 90 дней и уведомляет команду по деловой почте. Квитанция подтверждает сохранение запроса. Она не подтверждает его прочтение. Сетевой идентификатор, рассчитанный с использованием ключа, удаляется из активной базы через сутки. К письмам применяются указанные ниже сроки хранения.',
  'zh-cn': '您在本站提交询盘时，Glory Star Wear 会将信息保存于 Cloudflare 私有数据库中，最长 90 天，并通过企业邮箱通知团队。收到回执表示询盘已保存，工作人员可能尚未阅读。使用密钥生成的网络标识会在一天后从活动数据库删除。企业邮箱中的邮件适用下列保存条款。',
};

export function updateHomeDraft(html) {
  const inline = /const whatsappWindow = window\.open\("", "_blank"\);\s*if \(whatsappWindow\) \{\s*whatsappWindow\.opener = null;\s*whatsappWindow\.location\.replace\(whatsappUrl\);\s*window\.setTimeout\(releaseForm, 2500\);\s*\} else \{\s*window\.location\.assign\(whatsappUrl\);\s*\}/g;
  const replacement = [
    'try {',
    '\t\t\t\tif (typeof window.GSWInquiry?.openWhatsApp === "function") {',
    '\t\t\t\t\twindow.GSWInquiry.openWhatsApp(form, whatsappUrl);',
    '\t\t\t\t} else {',
    '\t\t\t\t\tlet link = form.querySelector("a[data-gsw-whatsapp-fallback]");',
    '\t\t\t\t\tif (link) { link.hidden = true; link.removeAttribute("href"); }',
    '\t\t\t\t\tlet popup;',
    '\t\t\t\t\tlet opened = false;',
    '\t\t\t\t\ttry {',
    '\t\t\t\t\t\tpopup = window.open("", "_blank");',
    '\t\t\t\t\t\tif (popup && !popup.closed) {',
    '\t\t\t\t\t\t\tpopup.opener = null;',
    '\t\t\t\t\t\t\tpopup.location.replace(whatsappUrl);',
    '\t\t\t\t\t\t\topened = true;',
    '\t\t\t\t\t\t}',
    '\t\t\t\t\t} catch {',
    '\t\t\t\t\t\ttry { popup?.close(); } catch { /* Browser may block access. */ }',
    '\t\t\t\t\t}',
    '\t\t\t\t\tif (!opened && typeof document.createElement === "function" && typeof form.append === "function") {',
    '\t\t\t\t\t\tif (!link) {',
    '\t\t\t\t\t\t\tconst labels = {',
    '\t\t\t\t\t\t\t\ten: "Open WhatsApp in a new tab",',
    '\t\t\t\t\t\t\t\tfr: "Ouvrir WhatsApp dans un nouvel onglet",',
    '\t\t\t\t\t\t\t\tes: "Abrir WhatsApp en una pestaña nueva",',
    '\t\t\t\t\t\t\t\tpt: "Abrir WhatsApp num novo separador",',
    '\t\t\t\t\t\t\t\tru: "Открыть WhatsApp в новой вкладке",',
    '\t\t\t\t\t\t\t\t"zh-cn": "在新标签页打开 WhatsApp"',
    '\t\t\t\t\t\t\t};',
    '\t\t\t\t\t\t\tconst lang = (document.documentElement?.lang || "en").toLowerCase().replace(/^en-.+$/, "en");',
    '\t\t\t\t\t\t\tlink = document.createElement("a");',
    '\t\t\t\t\t\t\tlink.className = "form-note";',
    '\t\t\t\t\t\t\tlink.setAttribute("data-gsw-whatsapp-fallback", "");',
    '\t\t\t\t\t\t\tlink.target = "_blank";',
    '\t\t\t\t\t\t\tlink.rel = "noopener noreferrer";',
    '\t\t\t\t\t\t\tlink.textContent = labels[lang] || labels.en;',
    '\t\t\t\t\t\t\tform.append(link);',
    '\t\t\t\t\t\t\tconst hideFallback = function () { link.hidden = true; link.removeAttribute("href"); };',
    '\t\t\t\t\t\t\tform.addEventListener("input", hideFallback);',
    '\t\t\t\t\t\t\tform.addEventListener("change", hideFallback);',
    '\t\t\t\t\t\t}',
    '\t\t\t\t\t\tlink.href = whatsappUrl;',
    '\t\t\t\t\t\tlink.hidden = false;',
    '\t\t\t\t\t\tlink.focus?.();',
    '\t\t\t\t\t}',
    '\t\t\t\t}',
    '\t\t\t} finally {',
    '\t\t\t\treleaseForm();',
    '\t\t\t}',
  ].join('\n');
  assert.equal([...html.matchAll(inline)].length, 1, 'Unexpected homepage draft handler');
  return html.replace(inline, replacement)
    .replace("input:not([type='hidden']), select, textarea", "input:not([type='hidden']):not([name='website_confirm']), select, textarea");
}

export function updatePrivacy(html, locale) {
  const starts = {
    en: 'When the email submission option',
    fr: 'Si vous choisissez l’envoi par e-mail',
    es: 'Si eliges el envío por correo',
    pt: 'Se escolher o envio por e-mail',
    ru: 'При выборе доступной отправки',
    'zh-cn': '在邮件提交功能可用',
  };
  const ends = {
    en: ' Hosting,', fr: ' Les prestataires', es: ' Los proveedores',
    pt: ' Os prestadores', ru: ' Поставщики', 'zh-cn': '托管、安全、邮件',
  };
  const language = locale || 'en';
  const start = html.indexOf(starts[language]);
  const end = html.indexOf(ends[language], start);
  assert.ok(start >= 0 && end > start, `Unexpected privacy text for ${language}`);
  return html.slice(0, start) + privacy[language] + html.slice(end);
}

function contextualQuote(html, route) {
  const matches = [...html.matchAll(/href="([^"]*\/request-a-quote\/\?[^"]*)"/g)];
  const parse = href => new URL(href.replaceAll('&amp;', '&'), origin);
  const example = matches.map(([, href]) => parse(href)).find(url => url.searchParams.has('sku'));
  assert.ok(example?.searchParams.get('sku') && example.searchParams.get('product'), `Missing product inquiry identity: ${route}`);
  assert.equal(example.searchParams.get('source'), route, `Product inquiry source mismatch: ${route}`);
  const requested = /href="(\/(?:fr\/|es\/|pt\/|ru\/|zh-cn\/)?request-a-quote\/(?:\?[^"]*)?)"/g;
  return html.replace(requested, (attribute, href) => {
    const url = parse(href);
    if (url.searchParams.has('sku')) {
      assert.equal(url.searchParams.get('sku'), example.searchParams.get('sku'), `Product inquiry SKU mismatch: ${route}`);
      assert.equal(url.searchParams.get('source'), route, `Product inquiry source mismatch: ${route}`);
      return attribute;
    }
    for (const key of ['sku', 'product', 'source']) url.searchParams.set(key, example.searchParams.get(key));
    return `href="${(url.pathname + url.search).replaceAll('&', '&amp;')}"`;
  });
}

export function updateHtml(html, relative) {
  const locale = relative.match(/^(fr|es|pt|ru|zh-cn)\//)?.[1] || '';
  const route = relative.replace(/^(?:fr|es|pt|ru|zh-cn)\//, '');
  if (route === 'index.html') html = updateHomeDraft(html);
  if (route === 'privacy-policy/index.html') html = updatePrivacy(html, locale);
  if (/^products\/[a-z0-9-]+\/index\.html$/.test(route)) {
    html = contextualQuote(html, '/' + relative.replace(/index\.html$/, ''));
  }
  if (/\bdata-native-inquiry\b/.test(html) && !html.includes('/assets/inquiry-email.js')) {
    html = html.replace('</head>', '<script defer src="/assets/inquiry-email.js"></script></head>');
  }
  for (const asset of assets) {
    const tag = new RegExp(`src="/assets/${asset}\\.js(?:\\?[^"]*)?"`, 'g');
    html = html.replace(tag, `src="/assets/${asset}.js?v=${version}"`);
  }
  return html;
}

function stage(base) {
  const target = path.join(root, '.wrangler/inquiry-release');
  assert.ok(!fs.existsSync(target), 'Use a fresh inquiry release directory');
  for (const [file, hash] of Object.entries(baseline)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(base, file))).digest('hex'), hash, `Unexpected deployed baseline: ${file}`);
  }
  const modified = new Set(assets.map(asset => `assets/${asset}.js`));
  const output = path.join(root, '.wrangler', `inquiry-stage-${process.pid}`);
  fs.mkdirSync(output, { recursive: false });
  let total = 0;
  try {
    function copy(dir, relative = '') {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = relative + entry.name;
        const source = path.join(base, file);
        const dest = path.join(output, file);
        assert.ok(!entry.name.startsWith('.') && !/^(?:node_modules|server|scripts|migrations)$/.test(entry.name), `Private path: ${file}`);
        if (entry.isDirectory()) {
          fs.mkdirSync(dest);
          copy(source, file + '/');
          continue;
        }
        assert.ok(entry.isFile() && !/\.(?:mjs|pem|key|log|jsonc|sqlite|db)$/i.test(file), `Unexpected release file: ${file}`);
        total++;
        if (modified.has(file)) {
          fs.copyFileSync(path.join(root, file), dest);
        } else if (file.endsWith('.html')) {
          const original = fs.readFileSync(source, 'utf8');
          const changed = updateHtml(original, file);
          if (changed !== original) {
            fs.writeFileSync(dest, changed);
            modified.add(file);
          } else fs.copyFileSync(source, dest);
        } else fs.copyFileSync(source, dest);
      }
    }
    copy(base);
    for (const locale of languages) {
      for (const file of ['index.html', 'request-a-quote/index.html', 'privacy-policy/index.html']) {
        assert.ok(modified.has(locale ? locale + '/' + file : file), `Missing localized update: ${locale}/${file}`);
      }
    }
    fs.renameSync(output, target);
    console.log(JSON.stringify({ baseline: 'c85c43ba-451f-49e2-8867-584f10d7d3c6', target, files: total, changed: modified.size }));
  } catch (error) {
    fs.rmSync(output, { recursive: true, force: true });
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  assert.equal(process.argv.length, 3, 'Usage: node scripts/stage-inquiry-release.mjs /absolute/path/to/seo-dec02-release');
  assert.ok(path.isAbsolute(process.argv[2]), 'A verified absolute baseline path is required');
  fs.mkdirSync(path.join(root, '.wrangler'), { recursive: true });
  stage(fs.realpathSync(process.argv[2]));
}
