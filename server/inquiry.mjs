import { createHash } from 'node:crypto';

export const recipient = 'kevin@glorystarwears.com';
const origins = new Set(['https://glorystarwearing.com', 'https://www.glorystarwearing.com']);
const limits = { name:150, email:254, message:1500, interest:100, country:150, whatsapp:40, company:150, website:500, route:150, quantity:200, timing:200, referral:150, sku:100, product:300, source:600, page:600, unit:100, specific:200, formName:100, language:20 };
const emailPattern = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function smtpSettings(env) {
  const port = Number(env.SMTP_PORT || 465);
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD || ![465,587].includes(port)) return null;
  return {
    host:env.SMTP_HOST, port, secure:port === 465, requireTLS:true,
    auth:{ user:env.SMTP_USER, pass:env.SMTP_PASSWORD },
    connectionTimeout:8000, greetingTimeout:8000, socketTimeout:15000,
    disableFileAccess:true, disableUrlAccess:true,
  };
}

export function validateInquiry(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > 12000) return null;
  if (typeof body.requestId !== 'string' || !idPattern.test(body.requestId) || body.website_confirm) return null;
  const values = {};
  for (const [key,max] of Object.entries(limits)) {
    if (body[key] != null && typeof body[key] !== 'string') return null;
    const value = (body[key] || '').trim();
    if (value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)) return null;
    values[key] = value;
  }
  if (!values.name || !values.message || !values.interest || !emailPattern.test(values.email)) return null;
  for (const key of ['page','source']) {
    if (!values[key]) continue;
    try {
      const url = new URL(values[key]);
      if (!origins.has(url.origin) || url.username || url.password) return null;
      if (key === 'source' && !/^\/(?:fr\/|es\/|pt\/|ru\/|zh-cn\/)?products\/[a-z0-9-]+\/$/.test(url.pathname)) return null;
      values[key] = 'https://glorystarwearing.com' + url.pathname;
    } catch { return null; }
  }
  return { requestId:body.requestId.toLowerCase(), values };
}

export function inquiryMail(inquiry, timestamp) {
  const { requestId, values } = inquiry;
  return {
    from: { name: 'Glory Star Wear website', address: recipient },
    to: recipient,
    replyTo: { address: values.email },
    subject: ['Glory Star Wear website inquiry', values.sku?.replace(/\s+/g, ' '), requestId].filter(Boolean).join(' · '),
    messageId: `<${requestId}@glorystarwearing.com>`,
    text: [
      'Glory Star Wear · https://glorystarwearing.com/',
      `Inquiry reference: ${requestId}`,
      `Received UTC: ${new Date(timestamp).toISOString()}`,
      `Requirements:\n${values.message}`,
      ...Object.entries(values).filter(([key, value]) => value && key !== 'message').map(([key, value]) => `${key}: ${value}`),
    ].join('\n\n'),
    disableFileAccess: true,
    disableUrlAccess: true,
  };
}

// These guards bound abuse/retries per warm function instance. Provider quotas
// and Vercel Firewall remain the cross-instance controls; no durable CRM is implied.
export function createInquiryHandler({ env=process.env, sendMail, verifyMail, log=()=>{}, now=Date.now } = {}) {
  const attempts = new Map(), deliveries = new Map();
  const windowMs = 15 * 60 * 1000;
  let readiness;
  const diagnostic = (event,reference,error) => {
    const codes = new Set(['EAUTH','ECONNECTION','ETIMEDOUT','ESOCKET','EENVELOPE','EMESSAGE']);
    try { log({ event, ...(reference ? {reference} : {}), ...(error ? {code:codes.has(error.code) ? error.code : 'mail_error'} : {}), at:new Date(now()).toISOString() }); } catch { /* Logging must not affect delivery. */ }
  };
  const ready = async () => {
    if (!verifyMail) return true;
    if (!readiness || now() >= readiness.expires) {
      const check = {expires:Infinity};
      check.promise = Promise.resolve().then(verifyMail).then(() => {
        check.expires = now() + 60000; return true;
      },error => {
        check.expires = now() + 15000;
        diagnostic('inquiry_mail_unavailable',null,error); return false;
      });
      readiness = check;
    }
    return readiness.promise;
  };
  return async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    const reply = (status,body) => res.status(status).json(body);
    const enabled = env.INQUIRY_EMAIL_ENABLED === 'true' && !!smtpSettings(env);
    if (req.method === 'GET') return reply(200,{ enabled:enabled && await ready() });
    if (req.method !== 'POST') { res.setHeader('Allow','GET, POST'); return reply(405,{ error:'method_not_allowed' }); }
    if (!origins.has(req.headers.origin)) return reply(403,{ error:'invalid_origin' });
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) return reply(415,{ error:'json_required' });
    if (!enabled) return reply(503,{ error:'email_unavailable' });
    let body;
    try { body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body; }
    catch { return reply(400,{ error:'invalid_request' }); }
    const inquiry = validateInquiry(body);
    if (!inquiry) return reply(400,{ error:'invalid_request' });
    const timestamp = now();
    for (const [key,item] of attempts) if (timestamp - item.at >= windowMs) attempts.delete(key);
    for (const [key,item] of deliveries) if (timestamp - item.at >= windowMs) deliveries.delete(key);
    const ip = String(req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
    const client = createHash('sha256').update(ip).digest('hex');
    const key = client + ':' + inquiry.requestId;
    const digest = createHash('sha256').update(JSON.stringify(inquiry.values)).digest('hex');
    if (deliveries.has(key)) {
      const previous = deliveries.get(key);
      if (previous.digest !== digest) return reply(409,{ error:'request_changed' });
      return reply(...await previous.promise);
    }
    const counter = attempts.get(client) || { at:timestamp, count:0 };
    if (counter.count >= 5 || attempts.size >= 10000 || deliveries.size >= 10000) {
      res.setHeader('Retry-After','900'); return reply(429,{ error:'try_later' });
    }
    counter.count++; attempts.set(client,counter);
    const promise = (async () => {
      try {
        const result = await sendMail(inquiryMail(inquiry, timestamp));
        if (!result.accepted?.some(address => String(address).toLowerCase() === recipient)) {
          diagnostic('inquiry_mail_not_accepted',inquiry.requestId); return [502,{ error:'delivery_not_accepted' }];
        }
        diagnostic('inquiry_mail_accepted',inquiry.requestId);
        return [200,{ status:'accepted', reference:inquiry.requestId }];
      } catch (error) {
        readiness = null; diagnostic('inquiry_mail_failed',inquiry.requestId,error);
        return [502,{ error:'delivery_not_accepted' }];
      }
    })();
    deliveries.set(key,{ at:timestamp, digest, promise });
    const result = await promise;
    if (result[0] !== 200) deliveries.delete(key);
    return reply(...result);
  };
}
