const config = require('../config/env');
const logger = require('../utils/logger');
const { checkAllSsl } = require('../services/ssl-monitoring.service');
const { state } = require('./jobState');

async function runSslJob(options = {}) {
  if (!config.ssl.enabled) {
    return { skipped: true, reason: 'TLS monitoring is disabled by SSL_MONITORING_ENABLED=false' };
  }
  if (state.ssl.running) {
    return { skipped: true, reason: 'TLS monitoring job is already running' };
  }

  const startedAt = new Date();
  state.ssl.running = true;
  state.ssl.lastStartedAt = startedAt.toISOString();
  state.ssl.lastError = null;
  const startedMs = Date.now();

  try {
    const summary = await checkAllSsl(null, {
      onlyDue: true,
      trigger: 'scheduler',
      limit: options.limit || config.ssl.batchSize,
      concurrency: options.concurrency || config.ssl.concurrency,
      minimumAgeHours: config.ssl.minimumAgeHours,
    });
    const result = {
      ...summary,
      startedAt,
      finishedAt: new Date(),
      durationMs: Date.now() - startedMs,
    };
    state.ssl.lastResult = result;
    logger.info('Scheduled TLS monitoring job completed', {
      checked: result.checked,
      valid: result.valid,
      expiring: result.expiring,
      expired: result.expired,
      invalid: result.invalid,
      unreachable: result.unreachable,
      durationMs: result.durationMs,
    });
    return result;
  } catch (error) {
    state.ssl.lastError = error.message;
    logger.error('Scheduled TLS monitoring job failed', { error: error.message });
    throw error;
  } finally {
    state.ssl.running = false;
    state.ssl.lastFinishedAt = new Date().toISOString();
  }
}

module.exports = { runSslJob };
