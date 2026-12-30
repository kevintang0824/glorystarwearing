// Dedicated GA4 web stream for glorystarwearing.com (property 548811252).
export const measurementId = 'G-G2KNP547HS';
export const privacyScript = '/assets/privacy-controls.js?v=20261109-2';
export const inquiryEmailScript = '/assets/inquiry-email.js?v=20261117-1';

// Catalog and translated editorial snapshots retain their reviewed copy and
// dates. Apply current tracking configuration when rendering those snapshots.
export function normalizeAnalyticsMarkup(html) {
  return html.replace(/(src=["'])\/assets\/inquiry-email\.js(?:\?[^"']*)?(["'])/gi,
    `$1${inquiryEmailScript}$2`).replace(/(src=["'])\/assets\/seo-pages\.js(?:\?[^"']*)?(["'])/gi,
    '$1/assets/seo-pages.js?v=20261109-2$2').replace(/<script\b[^>]*\bsrc=["']\/assets\/privacy-controls\.js(?:\?[^"']*)?["'][^>]*><\/script>/gi,
    `<script defer src="${privacyScript}" data-measurement-id="${measurementId}"></script>`);
}
