import nodemailer from 'nodemailer';
import { createInquiryHandler, smtpSettings } from '../server/inquiry.mjs';

let transport;
const mailer = () => transport ||= nodemailer.createTransport(smtpSettings(process.env));
export default createInquiryHandler({
  verifyMail: () => mailer().verify(),
  sendMail: mail => mailer().sendMail(mail),
  log: entry => console.info(JSON.stringify(entry)),
});
