const logger = require('../utils/logger');
const { generateExpiryNotifications, generateSslNotifications } = require('../services/notification.service');
const { state } = require('./jobState');

async function runNotificationJob() {
  if (state.notifications.running) {
    return { skipped: true, reason: 'Notification job is already running' };
  }

  state.notifications.running = true;
  state.notifications.lastStartedAt = new Date().toISOString();
  state.notifications.lastError = null;
  const started = Date.now();

  try {
    const [expiry, ssl] = await Promise.all([
      generateExpiryNotifications(),
      generateSslNotifications(),
    ]);
    const result = {
      scanned: expiry.scanned + ssl.scanned,
      created: expiry.created + ssl.created,
      expiry,
      ssl,
      durationMs: Date.now() - started,
      finishedAt: new Date(),
    };
    state.notifications.lastResult = result;
    logger.info('Scheduled notification sweep completed', {
      scanned: result.scanned,
      created: result.created,
      expiryCreated: expiry.created,
      sslCreated: ssl.created,
    });
    return result;
  } catch (error) {
    state.notifications.lastError = error.message;
    logger.error('Scheduled notification sweep failed', { error: error.message });
    throw error;
  } finally {
    state.notifications.running = false;
    state.notifications.lastFinishedAt = new Date().toISOString();
  }
}

module.exports = { runNotificationJob };
