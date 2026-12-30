import nodemailer from 'nodemailer';
import { randomUUID } from 'node:crypto';
import { smtpSettings, recipient } from '../server/inquiry.mjs';

const settings = smtpSettings(process.env);
if (!settings) throw new Error('Set SMTP_HOST, SMTP_PORT (465 or 587), SMTP_USER and SMTP_PASSWORD in the private environment.');
const transport = nodemailer.createTransport(settings);
try {
  await transport.verify();
  console.log('SMTP connection, TLS and authentication verified.');
  if (process.argv.includes('--send-test')) {
    const reference = randomUUID();
    const result = await transport.sendMail({
      from:{ name:'Glory Star Wear website',address:recipient },to:recipient,
      subject:`Website delivery verification ${reference}`,
      text:`Configuration test for glorystarwearing.com. This is not a customer inquiry.\nReference: ${reference}\nPlease confirm this message is visible in the intended business mailbox before enabling INQUIRY_EMAIL_ENABLED.`,
      disableFileAccess:true,disableUrlAccess:true,
    });
    if (!result.accepted?.includes(recipient)) throw new Error('Test not accepted');
    console.log(`Test accepted by SMTP. Reference: ${reference}. Inbox receipt still requires confirmation.`);
  }
} catch (error) {
  console.error(`SMTP verification failed (${error.code || 'delivery_error'}). Check private provider settings; credentials are not printed.`);
  process.exitCode=1;
}
