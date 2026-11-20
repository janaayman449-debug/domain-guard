const logger = require('../utils/logger');
const { generateExpiryNotifications } = require('../services/notification.service');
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
    const result = await generateExpiryNotifications();
    const summary = { ...result, durationMs: Date.now() - started, finishedAt: new Date() };
    state.notifications.lastResult = summary;
    logger.info('Scheduled notification sweep completed', {
      scanned: result.scanned,
      created: result.created,
    });
    return summary;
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
