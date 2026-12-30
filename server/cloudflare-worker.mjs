import nodemailer from 'nodemailer';
import { validateInquiry } from './inquiry.mjs';
import { createInquiryOutbox } from './inquiry-outbox.mjs';

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...extra },
});

export function createCloudflareWorker({ createTransport = nodemailer.createTransport, now = Date.now } = {}) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if (url.hostname === 'www.glorystarwearing.com') {
        url.hostname = 'glorystarwearing.com';
        url.protocol = 'https:';
        return Response.redirect(url.href, 308);
      }
      if (!['/api/inquiry', '/api/inquiry/'].includes(url.pathname)) {
        if (url.pathname === '/api' || url.pathname.startsWith('/api/')) return json(404, { error: 'not_found' });
        return env.ASSETS.fetch(request);
      }
      if (url.hostname !== 'glorystarwearing.com') return json(404, { error: 'not_found' });
      if (!['GET', 'POST'].includes(request.method)) return json(405, { error: 'method_not_allowed' }, { Allow: 'GET, POST' });
      try {
        const outbox = createInquiryOutbox({ env, createTransport, now });
        if (request.method === 'GET') return json(200, outbox.config);
        if (!['https://glorystarwearing.com', 'https://www.glorystarwearing.com'].includes(request.headers.get('origin'))) return json(403, { error: 'invalid_origin' });
        if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) return json(415, { error: 'json_required' });
        if (request.headers.get('sec-fetch-site') === 'cross-site') return json(403, { error: 'invalid_origin' });
        if (Number(request.headers.get('content-length')) > 12000) return json(413, { error: 'request_too_large' });
        const reader = request.body?.getReader();
        const chunks = []; let bytes = 0;
        if (reader) {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;
            bytes += value.byteLength;
            if (bytes > 12000) { await reader.cancel(); return json(413, { error: 'request_too_large' }); }
            chunks.push(value);
          }
        }
        let body;
        try { body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
        catch { return json(400, { error: 'invalid_request' }); }
        const inquiry = validateInquiry(body);
        if (!inquiry) return json(400, { error: 'invalid_request' });
        return json(...await outbox.receive(inquiry, request.headers.get('cf-connecting-ip') || 'unknown'));
      } catch {
        // Raw database and SMTP errors may contain private data.
        return json(503, { error: 'inquiry_unavailable' });
      }
    },
    async scheduled(_controller, env) {
      try {
        await createInquiryOutbox({ env, createTransport, now }).maintain();
      } catch {
        throw new Error('Inquiry outbox maintenance failed');
      }
    },
  };
}

export default createCloudflareWorker();
