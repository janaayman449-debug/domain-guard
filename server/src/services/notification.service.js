const Notification = require('../models/Notification');
const Domain = require('../models/Domain');
const Workspace = require('../models/Workspace');
const User = require('../models/User');
const logger = require('../utils/logger');
const { daysUntil } = require('../utils/status');
const { buildExpiryEmail, sendAlertEmail } = require('./email.service');
const { sendWhatsAppAlert } = require('./whatsapp.service');

function dateKey(date) {
  return new Date(date).toISOString().slice(0, 10);
}

function isSslType(type) {
  return String(type || '').startsWith('ssl_');
}

async function recipientEmails(workspaceId) {
  const [workspace, users] = await Promise.all([
    Workspace.findById(workspaceId).select('email').lean(),
    User.find({ workspaceId, status: 'Active' }).select('email').lean(),
  ]);
  const values = [workspace?.email, ...users.map((user) => user.email)]
    .filter(Boolean)
    .map((email) => String(email).trim().toLowerCase());
  return [...new Set(values)];
}

async function deliverEmail(notification, domain) {
  const workspace = await Workspace.findById(notification.workspaceId).lean();
  const recipients = await recipientEmails(notification.workspaceId);
  const domainName = domain?.name || 'Unknown domain';
  const kind = isSslType(notification.type) ? 'ssl' : 'domain';
  const expiryDate = kind === 'ssl' ? domain?.sslExpirationDate : domain?.expirationDate;
  const remaining = expiryDate ? daysUntil(expiryDate) : null;

  notification.emailRecipients = recipients;
  if (!workspace) {
    notification.emailStatus = 'failed';
    notification.emailError = 'Workspace no longer exists.';
    notification.emailSentAt = null;
    await notification.save();
    return notification;
  }
  if (workspace.emailNotificationsEnabled === false) {
    notification.emailStatus = 'not_configured';
    notification.emailError = 'Email notifications are disabled for this workspace.';
    notification.emailSentAt = null;
    await notification.save();
    return notification;
  }

  const { text, html } = buildExpiryEmail({
    workspaceName: workspace.name,
    domainName,
    title: notification.title,
    message: notification.message,
    expirationDate: expiryDate || null,
    daysRemaining: remaining,
    kind,
  });

  const result = await sendAlertEmail({
    to: recipients,
    subject: `[DomainGuard] ${notification.title} - ${domainName}`,
    text,
    html,
  });

  notification.emailStatus = result.status;
  notification.emailError = result.error || '';
  notification.emailSentAt = result.status === 'sent' ? new Date() : null;
  await notification.save();
  return notification;
}

async function deliverWhatsApp(notification, domain) {
  const workspace = await Workspace.findById(notification.workspaceId)
    .select('name whatsappNumber whatsappNotificationsEnabled')
    .lean();
  const domainName = domain?.name || 'Unknown domain';

  notification.whatsappRecipients = workspace?.whatsappNumber ? [workspace.whatsappNumber] : [];
  if (!workspace) {
    notification.whatsappStatus = 'failed';
    notification.whatsappError = 'Workspace no longer exists.';
    notification.whatsappSentAt = null;
    notification.whatsappMessageId = '';
    await notification.save();
    return notification;
  }
  if (workspace.whatsappNotificationsEnabled === false) {
    notification.whatsappStatus = 'not_configured';
    notification.whatsappError = 'WhatsApp notifications are disabled for this workspace.';
    notification.whatsappSentAt = null;
    notification.whatsappMessageId = '';
    await notification.save();
    return notification;
  }

  const result = await sendWhatsAppAlert({
    to: workspace.whatsappNumber,
    workspaceName: workspace.name,
    title: notification.title,
    domainName,
    message: notification.message,
  });

  notification.whatsappStatus = result.status;
  notification.whatsappError = result.error || '';
  notification.whatsappSentAt = result.status === 'sent' ? new Date() : null;
  notification.whatsappRecipients = result.recipients || notification.whatsappRecipients;
  notification.whatsappMessageId = result.messageId || '';
  await notification.save();
  return notification;
}

async function sendTestNotification(workspaceId, actor = null) {
  const uniqueKey = `${workspaceId}:test:${Date.now()}:${Math.random().toString(36).slice(2, 10)}`;
  return createNotification({
    workspaceId,
    domainId: null,
    type: 'system',
    title: 'DomainGuard test alert',
    message: `Test alert requested by ${actor?.name || 'a workspace owner'}. If this arrives by email or WhatsApp, that delivery channel is working. In-app delivery is always saved to your workspace.`,
    uniqueKey,
    // The test alert is not tied to a real domain. This label keeps the
    // provider messages clear without inventing a domain or expiry date.
    domain: { name: 'DomainGuard test' },
  });
}

async function createNotification({ workspaceId, domainId = null, type, title, message, uniqueKey, domain = null }) {
  let notification;
  try {
    notification = await Notification.create({
      workspaceId,
      domainId,
      type,
      title,
      message,
      uniqueKey,
    });
  } catch (error) {
    if (error.code === 11000) {
      return { notification: await Notification.findOne({ uniqueKey }), created: false };
    }
    throw error;
  }

  try {
    await deliverEmail(notification, domain);
  } catch (error) {
    logger.error('Failed while delivering notification email', {
      notificationId: String(notification._id),
      error: error.message,
    });
    notification.emailStatus = 'failed';
    notification.emailError = error.message;
    await notification.save();
  }

  try {
    await deliverWhatsApp(notification, domain);
  } catch (error) {
    logger.error('Failed while delivering WhatsApp notification', {
      notificationId: String(notification._id),
      error: error.message,
    });
    notification.whatsappStatus = 'failed';
    notification.whatsappError = error.message;
    await notification.save();
  }

  return { notification, created: true };
}

function expiryNotification(domain, workspaceId) {
  const remaining = daysUntil(domain.expirationDate);
  if (remaining === null) return null;

  let type;
  let title;
  let message;
  if (remaining < 0) {
    type = 'expired';
    title = 'Domain has expired';
    message = `${domain.name} expired ${Math.abs(remaining)} day(s) ago. Open the renewal workflow immediately.`;
  } else if (remaining <= 7) {
    type = 'expiry_7d';
    title = 'Domain expires within 7 days';
    message = `${domain.name} expires in ${remaining} day(s). Confirm renewal approval and payment.`;
  } else if (remaining <= 30) {
    type = 'expiry_30d';
    title = 'Domain expires within 30 days';
    message = `${domain.name} expires in ${remaining} day(s). Notify the client and prepare the renewal.`;
  } else {
    return null;
  }

  const expiryKey = dateKey(domain.expirationDate);
  return {
    workspaceId,
    domainId: domain._id,
    domain,
    type,
    title,
    message,
    uniqueKey: `${workspaceId}:${type}:${domain._id}:${expiryKey}`,
  };
}

function sslNotification(domain, result = {}) {
  const status = result.status || domain.sslStatus;
  // An unreachable check has no certificate expiry. Never reuse an old date to
  // make the incident look like a verified certificate result.
  const expiry = status === 'Unreachable' ? null : domain.sslExpirationDate || result.validTo || null;
  const remaining = expiry ? daysUntil(expiry) : null;
  const detail = result.message || domain.lastSslMessage || '';

  let type;
  let title;
  let message;
  if (status === 'Expired') {
    type = 'ssl_expired';
    title = 'TLS certificate has expired';
    message = `${domain.name} is serving an expired TLS certificate${remaining === null ? '' : ` (${Math.abs(remaining)} day(s) ago)`}. ${detail}`.trim();
  } else if (status === 'Expiring Soon' && remaining !== null && remaining <= 30) {
    type = remaining <= 7 ? 'ssl_7d' : 'ssl_30d';
    title = remaining <= 7 ? 'TLS certificate expires within 7 days' : 'TLS certificate expires within 30 days';
    message = `${domain.name} TLS certificate expires in ${remaining} day(s). ${detail}`.trim();
  } else if (status === 'Invalid') {
    type = 'ssl_invalid';
    title = 'TLS certificate is not trusted';
    message = `${domain.name} presented a certificate that failed trust validation. ${detail}`.trim();
  } else if (status === 'Unreachable') {
    type = 'ssl_unreachable';
    title = 'TLS certificate could not be checked';
    message = `${domain.name} could not complete a TLS handshake. ${detail}`.trim();
  } else {
    return null;
  }

  // Unreachable is an incident, not a daily certificate fact. Use the incident
  // start so repeated scheduled checks do not create duplicate alerts, while a
  // recovery followed by a new outage still creates a new alert.
  const incidentStart = status === 'Unreachable' ? domain.sslUnreachableSince || domain.lastSslCheckedAt : null;
  const keyDate = incidentStart ? new Date(incidentStart).toISOString() : dateKey(expiry || new Date());
  return {
    workspaceId: String(domain.workspaceId),
    domainId: domain._id,
    domain,
    type,
    title,
    message: message.slice(0, 2000),
    uniqueKey: `${domain.workspaceId}:${type}:${domain._id}:${keyDate}`,
  };
}

async function notifyDomainExpiry(domain) {
  const workspaceId = String(domain.workspaceId);
  const payload = expiryNotification(domain, workspaceId);
  if (!payload) return { created: false, notification: null };
  return createNotification(payload);
}

async function notifySslStatus(domain, result = {}) {
  const payload = sslNotification(domain, result);
  if (!payload) return { created: false, notification: null };
  return createNotification(payload);
}

async function notifyMonitoringFailure(domain, failureMessage, customTitle) {
  const workspaceId = String(domain.workspaceId);
  return createNotification({
    workspaceId,
    domainId: domain._id,
    domain,
    type: 'monitoring_failure',
    title: customTitle || 'Domain monitoring check failed',
    message: `${domain.name} could not be verified: ${failureMessage}. No expiry date was invented.`,
    uniqueKey: `${workspaceId}:monitoring_failure:${domain._id}:${dateKey(new Date())}`,
  });
}

async function generateExpiryNotifications(workspaceId = null) {
  const now = new Date();
  const threshold = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
  const filter = {
    expirationDate: { $ne: null, $lte: threshold },
    ...(workspaceId ? { workspaceId } : {}),
  };
  const domains = await Domain.find(filter).sort({ expirationDate: 1 }).limit(2000);
  let created = 0;

  for (const domain of domains) {
    const result = await notifyDomainExpiry(domain);
    if (result.created) created += 1;
  }

  return { scanned: domains.length, created };
}

async function generateSslNotifications(workspaceId = null) {
  const filter = {
    sslStatus: { $in: ['Expiring Soon', 'Expired', 'Invalid', 'Unreachable'] },
    ...(workspaceId ? { workspaceId } : {}),
  };
  const domains = await Domain.find(filter).sort({ sslExpirationDate: 1 }).limit(2000);
  let created = 0;

  for (const domain of domains) {
    const result = await notifySslStatus(domain, {
      status: domain.sslStatus,
      validTo: domain.sslExpirationDate,
      message: domain.lastSslMessage,
    });
    if (result.created) created += 1;
  }

  return { scanned: domains.length, created };
}

async function markRead(workspaceId, notificationId) {
  return Notification.findOneAndUpdate(
    { _id: notificationId, workspaceId },
    { $set: { readAt: new Date() } },
    { new: true },
  );
}

async function markAllRead(workspaceId) {
  const result = await Notification.updateMany(
    { workspaceId, readAt: null },
    { $set: { readAt: new Date() } },
  );
  return result.modifiedCount;
}

module.exports = {
  createNotification,
  sendTestNotification,
  notifyDomainExpiry,
  notifySslStatus,
  sslNotification,
  notifyMonitoringFailure,
  generateExpiryNotifications,
  generateSslNotifications,
  markRead,
  markAllRead,
  recipientEmails,
};
