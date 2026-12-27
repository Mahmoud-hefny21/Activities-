// The mail server (SMTP) and the address of the site for links in emails.
const { Club, SiteSetting, StudentAccount } = require('../../database/app-models');

const emailGreeting = require('./email-greeting').createEmailGreeting({ StudentAccount, Club });
const emailTemplates = require('./admin-emails').createEmailTemplates({ SiteSetting });

function getMailTransport() {
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, EMAIL_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !EMAIL_FROM) return null;
  const port = Number(SMTP_PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return require('nodemailer').createTransport({
    host: SMTP_HOST,
    port,
    secure: process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000
  });
}

function getSiteBaseUrl() {
  if (!process.env.APP_BASE_URL) return null;
  try {
    const baseUrl = new URL(process.env.APP_BASE_URL);
    if (!['http:', 'https:'].includes(baseUrl.protocol) || baseUrl.username || baseUrl.password) return null;
    if ((process.env.NODE_ENV === 'production' || process.env.VERCEL) && baseUrl.protocol !== 'https:') return null;
    return baseUrl.origin;
  } catch {
    return null;
  }
}

module.exports = { getMailTransport, emailGreeting, emailTemplates, getSiteBaseUrl };
