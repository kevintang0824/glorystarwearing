// Dedicated GA4 web stream for glorystarwearing.com (property 548811252).
export const measurementId = 'G-G2KNP547HS';
export const privacyScript = '/assets/privacy-controls.js?v=20261109-2';
export const inquiryScriptVersion = '20261230-inquiry';
export const inquiryScripts = Object.freeze({
  'inquiry-email': `/assets/inquiry-email.js?v=${inquiryScriptVersion}`,
  'seo-pages': `/assets/seo-pages.js?v=${inquiryScriptVersion}`,
  'commercial-inquiry': `/assets/commercial-inquiry.js?v=${inquiryScriptVersion}`,
  'leggings-inquiry': `/assets/leggings-inquiry.js?v=${inquiryScriptVersion}`,
  'localized-site': `/assets/localized-site.js?v=${inquiryScriptVersion}`,
});
export const inquiryEmailScript = inquiryScripts['inquiry-email'];
export const seoPagesScript = inquiryScripts['seo-pages'];

// Catalog and translated editorial snapshots retain their reviewed copy and
// dates. Apply current tracking and governed inquiry script versions when
// rendering those snapshots.
export function normalizeAnalyticsMarkup(html) {
  let normalized = html;
  for (const [name, target] of Object.entries(inquiryScripts)) {
    normalized = normalized.replace(
      new RegExp(`(src=["'])/assets/${name}\\.js(?:\\?[^"']*)?(["'])`, 'gi'),
      `$1${target}$2`,
    );
  }
  return normalized.replace(
    /<script\b[^>]*\bsrc=["']\/assets\/privacy-controls\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi,
    `<script defer src="${privacyScript}" data-measurement-id="${measurementId}"></script>`,
  );
}
