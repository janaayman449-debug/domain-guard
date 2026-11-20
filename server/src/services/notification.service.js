const Notification = require('../models/Notification');
const Domain = require('../models/Domain');
const Workspace = require('../models/Workspace');
const User = require('../models/User');
const logger = require('../utils/logger');
const { daysUntil } = require('../utils/status');
const { buildExpiryEmail, sendAlertEmail } = require('./email.service');

function dateKey(date) {
  return new Date(date).toISOString().slice(0, 10);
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
  const remaining = domain?.expirationDate ? daysUntil(domain.expirationDate) : null;

  notification.emailRecipients = recipients;
  if (!workspace) {
    notification.emailStatus = 'failed';
    notification.emailError = 'Workspace no longer exists.';
    await notification.save();
    return notification;
  }

  const { text, html } = buildExpiryEmail({
    workspaceName: workspace.name,
    domainName,
    title: notification.title,
    message: notification.message,
    expirationDate: domain?.expirationDate || null,
    daysRemaining: remaining,
  });

  const result = await sendAlertEmail({
    to: recipients,
    subject: `[DomainGuard] ${notification.title} — ${domainName}`,
    text,
    html,
  });

  notification.emailStatus = result.status;
  notification.emailError = result.error || '';
  notification.emailSentAt = result.status === 'sent' ? new Date() : null;
  await notification.save();
  return notification;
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

async function notifyDomainExpiry(domain) {
  const workspaceId = String(domain.workspaceId);
  const payload = expiryNotification(domain, workspaceId);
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
  notifyDomainExpiry,
  notifyMonitoringFailure,
  generateExpiryNotifications,
  markRead,
  markAllRead,
  recipientEmails,
};
