import nodemailer from 'nodemailer';
import { createInquiryHandler, smtpSettings } from './inquiry.mjs';

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow', ...extra },
});

export function createCloudflareWorker({ createTransport = nodemailer.createTransport, log = entry => console.info(JSON.stringify(entry)) } = {}) {
  let currentEnv, handler;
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
      if (!['GET', 'POST'].includes(request.method)) return json(405, { error: 'method_not_allowed' }, { Allow: 'GET, POST' });
      if (currentEnv !== env) {
        // Create sockets inside the current request, never reuse a transport
        // created in a different Workers request context.
        const transport = () => createTransport(smtpSettings(env));
        handler = createInquiryHandler({ env, verifyMail: () => transport().verify(), sendMail: mail => transport().sendMail(mail), log });
        currentEnv = env;
      }
      let body;
      if (request.method === 'POST') {
        if (!['https://glorystarwearing.com', 'https://www.glorystarwearing.com'].includes(request.headers.get('origin'))) return json(403, { error: 'invalid_origin' });
        if (!/^application\/json(?:;|$)/i.test(request.headers.get('content-type') || '')) return json(415, { error: 'json_required' });
        // Bound both declared and streamed bodies before decoding JSON.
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
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { return json(400, { error: 'invalid_request' }); }
      }
      const headers = Object.fromEntries(request.headers);
      // Do not trust visitor-supplied forwarding headers for rate limiting.
      headers['x-vercel-forwarded-for'] = request.headers.get('cf-connecting-ip') || 'unknown';
      let response;
      const responseHeaders = new Headers({ 'Content-Type': 'application/json; charset=utf-8' });
      const res = {
        code: 200,
        setHeader(name, value) { responseHeaders.set(name, value); },
        status(code) { this.code = code; return this; },
        json(value) { response = new Response(JSON.stringify(value), { status: this.code, headers: responseHeaders }); return this; },
      };
      try { await handler({ method: request.method, headers, body }, res); }
      catch { return json(502, { error: 'delivery_not_accepted' }); }
      return response;
    },
  };
}

export default createCloudflareWorker();
