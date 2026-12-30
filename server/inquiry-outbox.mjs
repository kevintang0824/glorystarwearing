import { createHash, createHmac } from 'node:crypto';
import { inquiryMail, recipient, smtpSettings } from './inquiry.mjs';

const minute = 60_000;
const day = 24 * 60 * minute;
const maxAttempts = 6;
const delay = [5_000, minute, 5 * minute, 30 * minute, 2 * 60 * minute];

export function createInquiryOutbox({ env, createTransport, now = Date.now }) {
  const database = env.INQUIRY_DB;
  const rateSecret = env.INQUIRY_RATE_SECRET;
  const enabled = !!database && typeof rateSecret === 'string' && rateSecret.length >= 32;
  const smtp = env.INQUIRY_EMAIL_ENABLED === 'true' ? smtpSettings(env) : null;
  const db = database?.withSession('first-primary');
  const config = { enabled, emailEnabled: !!(enabled && smtp) };

  async function markExpired() {
    await db.prepare("UPDATE inquiries SET state = 'uncertain' WHERE state = 'sending' AND lease_until <= ?").bind(now()).run();
  }

  async function notify(reference) {
    const stamp = now();
    if (!smtp) return;
    const row = await db.prepare(`
      UPDATE inquiries SET state = 'sending', attempts = attempts + 1, lease_until = ?
      WHERE reference = ? AND state IN ('queued', 'retry') AND next_attempt_at <= ?
      RETURNING payload, created_at, attempts
    `).bind(stamp + 3 * minute, reference, stamp).first();
    if (!row) return;

    let state;
    try {
      const result = await createTransport(smtp).sendMail(inquiryMail({
        requestId: reference,
        values: JSON.parse(row.payload),
      }, row.created_at));
      state = 'uncertain';
      if (Array.isArray(result.accepted)) {
        state = result.accepted.some(address => String(address).toLowerCase() === recipient) ? 'notified' : 'retry';
      }
    } catch (error) {
      // An explicit SMTP rejection or a failure before DATA can be retried.
      // A lost DATA acknowledgment may already represent an accepted email.
      const rejected = error?.responseCode >= 400 && error?.responseCode < 600;
      const beforeData = ['CONN', 'EHLO', 'HELO', 'STARTTLS', 'AUTH PLAIN', 'AUTH LOGIN', 'MAIL FROM', 'RCPT TO'].includes(error?.command);
      state = rejected || beforeData || error?.code === 'EAUTH' ? 'retry' : 'uncertain';
    }
    if (state === 'retry' && row.attempts >= maxAttempts) state = 'review';
    const retryAt = now() + (state === 'retry' ? delay[row.attempts - 1] : 0);
    await db.prepare(`
      UPDATE inquiries SET state = ?, next_attempt_at = ?, lease_until = 0, notified_at = ?
      WHERE reference = ? AND attempts = ? AND state IN ('sending', 'uncertain')
    `).bind(state, retryAt, state === 'notified' ? now() : null, reference, row.attempts).run();
  }

  async function receive(inquiry, ip) {
    if (!enabled) return [503, { error: 'inquiry_unavailable' }];
    const stamp = now();
    const payload = JSON.stringify(inquiry.values);
    const digest = createHash('sha256').update(payload).digest('hex');
    const clientKey = createHmac('sha256', rateSecret).update(ip).digest('hex');
    const reference = inquiry.requestId;
    // The insert and rate check run in one write statement. Existing references
    // are deduplicated globally, even when the submitting device changes IP.
    await db.prepare(`
      INSERT OR IGNORE INTO inquiries (reference, digest, payload, client_key, created_at, next_attempt_at)
      SELECT ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM inquiries WHERE client_key = ? AND created_at > ?) < 5
        AND (SELECT COUNT(*) FROM inquiries WHERE created_at > ?) < 120
    `).bind(reference, digest, payload, clientKey, stamp, stamp, clientKey, stamp - 15 * minute, stamp - minute).run();
    const read = () => db.prepare('SELECT digest, state FROM inquiries WHERE reference = ?').bind(reference).first();
    let row = await read();
    if (!row) return [429, { error: 'try_later' }, { 'Retry-After': '900' }];
    if (row.digest !== digest) return [409, { error: 'request_changed' }];

    if (smtp && ['queued', 'retry'].includes(row.state)) {
      await notify(reference);
      row = await read();
    }
    if (row.state === 'notified') return [200, { status: 'accepted', reference, notification: 'sent' }];
    if (['retry', 'review', 'uncertain'].includes(row.state)) {
      return [502, { error: 'notification_unconfirmed', reference }];
    }
    return [202, { status: 'accepted', reference, notification: 'pending' }];
  }

  async function maintain() {
    if (!db) return;
    await markExpired();
    await db.prepare('DELETE FROM inquiries WHERE created_at <= ?').bind(now() - 90 * day).run();
    await db.prepare('UPDATE inquiries SET client_key = NULL WHERE client_key IS NOT NULL AND created_at <= ?').bind(now() - day).run();
    if (!smtp) return;
    const { results } = await db.prepare(`
      SELECT reference FROM inquiries WHERE state IN ('queued', 'retry') AND next_attempt_at <= ?
      ORDER BY next_attempt_at, created_at LIMIT 6
    `).bind(now()).all();
    // Leave most of the Worker connection allowance free, even on a slow SMTP host.
    for (const { reference } of results) await notify(reference);
  }

  return { config, receive, maintain };
}
