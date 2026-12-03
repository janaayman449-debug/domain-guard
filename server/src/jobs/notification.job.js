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
    // Run both generators independently so one failing sweep never discards the other.
    const [expiryResult, sslResult] = await Promise.allSettled([
      generateExpiryNotifications(),
      generateSslNotifications(),
    ]);
    if (expiryResult.status === 'rejected' && sslResult.status === 'rejected') {
      throw expiryResult.reason;
    }
    const empty = { scanned: 0, created: 0 };
    const expiry = expiryResult.status === 'fulfilled' ? expiryResult.value : empty;
    const ssl = sslResult.status === 'fulfilled' ? sslResult.value : empty;
    const errors = [];
    if (expiryResult.status === 'rejected') errors.push(`expiry: ${expiryResult.reason?.message || expiryResult.reason}`);
    if (sslResult.status === 'rejected') errors.push(`ssl: ${sslResult.reason?.message || sslResult.reason}`);
    if (errors.length) {
      state.notifications.lastError = errors.join('; ');
      logger.error('Scheduled notification sweep completed with errors', { errors: state.notifications.lastError });
    }
    const result = {
      scanned: expiry.scanned + ssl.scanned,
      created: expiry.created + ssl.created,
      expiry,
      ssl,
      errors,
      durationMs: Date.now() - started,
      finishedAt: new Date(),
    };
    state.notifications.lastResult = result;
    logger.info('Scheduled notification sweep completed', {
      scanned: result.scanned,
      created: result.created,
      expiryCreated: expiry.created,
      sslCreated: ssl.created,
      errors: errors.length,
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
