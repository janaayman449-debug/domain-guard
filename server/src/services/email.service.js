const nodemailer = require('nodemailer');
const config = require('../config/env');
const logger = require('../utils/logger');

let transporter = null;

function isConfigured() {
  if (!config.email.host || !config.email.from) return false;
  // SMTP_USER without SMTP_PASS is an incomplete configuration, not an
  // anonymous relay. Refuse it rather than attempting a guaranteed failure.
  if (config.email.user && !config.email.pass) return false;
  return true;
}

function configurationNote() {
  if (!config.email.host || !config.email.from) {
    return 'SMTP is not configured. Set SMTP_HOST, SMTP_PORT and EMAIL_FROM to enable email delivery.';
  }
  if (config.email.user && !config.email.pass) {
    return 'SMTP_USER is set but SMTP_PASS is empty. Set both credentials or neither.';
  }
  return 'SMTP delivery is configured.';
}

function getTransporter() {
  if (!isConfigured()) return null;
  if (transporter) return transporter;

  transporter = nodemailer.createTransport({
    host: config.email.host,
    port: config.email.port,
    secure: config.email.secure,
    ...(config.email.user ? { auth: { user: config.email.user, pass: config.email.pass } } : {}),
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transporter;
}

async function sendAlertEmail({ to, subject, text, html }) {
  if (!isConfigured()) {
    return { status: 'not_configured', error: configurationNote() };
  }
  if (!Array.isArray(to) || to.length === 0) {
    return {
      status: 'not_configured',
      error: 'No notification recipients are available for this workspace.',
    };
  }

  try {
    const info = await getTransporter().sendMail({
      from: config.email.from,
      to: to.join(', '),
      replyTo: config.email.replyTo || undefined,
      subject,
      text,
      html,
    });
    logger.info('Notification email sent', { messageId: info.messageId, recipients: to.length });
    return { status: 'sent', messageId: info.messageId };
  } catch (error) {
    logger.error('Notification email failed', { error: error.message });
    return { status: 'failed', error: error.message };
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function buildExpiryEmail({
  workspaceName,
  domainName,
  title,
  message,
  expirationDate,
  daysRemaining,
  kind = 'domain',
}) {
  const expiry = expirationDate ? new Date(expirationDate).toISOString().slice(0, 10) : 'unknown';
  const daysText = daysRemaining === null ? 'unknown' : String(daysRemaining);
  const expiryLabel = kind === 'ssl' ? 'Certificate expiry' : 'Domain expiry';
  const safe = {
    workspaceName: escapeHtml(workspaceName),
    domainName: escapeHtml(domainName),
    title: escapeHtml(title),
    message: escapeHtml(message),
    expiry: escapeHtml(expiry),
    days: escapeHtml(daysText),
    expiryLabel: escapeHtml(expiryLabel),
    appUrl: escapeHtml(config.email.appBaseUrl),
  };

  const text = [
    `${title}`,
    '',
    message,
    '',
    `Workspace: ${workspaceName}`,
    `Domain: ${domainName}`,
    `${expiryLabel} date: ${expiry}`,
    `Days remaining: ${daysText}`,
    '',
    `Open DomainGuard: ${config.email.appBaseUrl}`,
  ].join('\n');

  const html = `<!doctype html>
<html><body style="margin:0;background:#050505;color:#e8ffe8;font-family:Arial,sans-serif">
  <div style="max-width:620px;margin:0 auto;padding:32px 24px">
    <div style="border:1px solid #00ff6633;background:#0a0f0a;padding:28px">
      <p style="margin:0 0 8px;color:#00ff66;font-size:12px;letter-spacing:2px">DOMAINGUARD ALERT</p>
      <h1 style="margin:0 0 20px;font-size:22px;color:#ffffff">${safe.title}</h1>
      <p style="margin:0 0 20px;line-height:1.6;color:#c9d8c9">${safe.message}</p>
      <table style="width:100%;border-collapse:collapse;margin:0 0 24px">
        <tr><td style="padding:8px 0;color:#7d8f7d">Workspace</td><td style="padding:8px 0;text-align:right">${safe.workspaceName}</td></tr>
        <tr><td style="padding:8px 0;color:#7d8f7d">Domain</td><td style="padding:8px 0;text-align:right;color:#00ff66">${safe.domainName}</td></tr>
        <tr><td style="padding:8px 0;color:#7d8f7d">${safe.expiryLabel}</td><td style="padding:8px 0;text-align:right">${safe.expiry}</td></tr>
        <tr><td style="padding:8px 0;color:#7d8f7d">Days remaining</td><td style="padding:8px 0;text-align:right">${safe.days}</td></tr>
      </table>
      <a href="${safe.appUrl}" style="display:inline-block;background:#00ff66;color:#000;text-decoration:none;padding:12px 20px;font-weight:700">Open DomainGuard</a>
      <p style="margin:24px 0 0;color:#607060;font-size:12px">This alert was generated from data stored in your DomainGuard workspace.</p>
    </div>
  </div>
</body></html>`;

  return { text, html };
}

module.exports = { isConfigured, configurationNote, sendAlertEmail, buildExpiryEmail };
