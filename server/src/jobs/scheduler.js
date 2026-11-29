const cron = require('node-cron');
const config = require('../config/env');
const logger = require('../utils/logger');
const { runMonitoringJob } = require('./monitoring.job');
const { runNotificationJob } = require('./notification.job');
const { runSslJob } = require('./ssl.job');

const tasks = [];
let startupTimer = null;

function schedule(name, expression, timezone, handler) {
  if (!cron.validate(expression)) {
    logger.error(`Invalid cron expression for ${name}`, { expression });
    return;
  }
  const task = cron.schedule(
    expression,
    () => {
      Promise.resolve(handler()).catch((error) => {
        logger.error(`${name} failed`, { error: error.message });
      });
    },
    { timezone, name },
  );
  tasks.push(task);
  logger.info(`${name} scheduled`, { expression, timezone });
}

function startSchedulers() {
  if (!config.monitoring.cronEnabled) {
    logger.warn('Scheduled jobs are disabled by CRON_ENABLED=false');
    return;
  }

  schedule('monitoring-job', config.monitoring.cron, config.monitoring.timezone, () => runMonitoringJob());
  if (config.ssl.enabled) {
    schedule('ssl-monitoring-job', config.ssl.cron, config.monitoring.timezone, () => runSslJob());
  }
  schedule(
    'notification-job',
    config.monitoring.notificationsCron,
    config.monitoring.timezone,
    () => runNotificationJob(),
  );

  if (config.monitoring.runOnStartup) {
    startupTimer = setTimeout(() => {
      runMonitoringJob().catch((error) => logger.error('Startup monitoring run failed', { error: error.message }));
      if (config.ssl.enabled) {
        runSslJob().catch((error) => logger.error('Startup TLS run failed', { error: error.message }));
      }
      runNotificationJob().catch((error) => logger.error('Startup notification run failed', { error: error.message }));
    }, 5000);
    if (typeof startupTimer.unref === 'function') startupTimer.unref();
  } else if (config.ssl.enabled && config.ssl.runOnStartup) {
    startupTimer = setTimeout(() => {
      runSslJob().catch((error) => logger.error('Startup TLS run failed', { error: error.message }));
    }, 5000);
    if (typeof startupTimer.unref === 'function') startupTimer.unref();
  }
}

function stopSchedulers() {
  for (const task of tasks) {
    try {
      task.stop();
    } catch (_error) {
      // The task may already be stopped.
    }
  }
  tasks.length = 0;
  if (startupTimer) {
    clearTimeout(startupTimer);
    startupTimer = null;
  }
}

module.exports = { startSchedulers, stopSchedulers };
