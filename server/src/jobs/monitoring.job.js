const Domain = require('../models/Domain');
const config = require('../config/env');
const logger = require('../utils/logger');
const { performCheck, runPool } = require('../services/monitoring.service');
const { state } = require('./jobState');

async function runMonitoringJob(options = {}) {
  if (state.monitoring.running) {
    return { skipped: true, reason: 'Monitoring job is already running' };
  }

  const startedAt = new Date();
  state.monitoring.running = true;
  state.monitoring.lastStartedAt = startedAt.toISOString();
  state.monitoring.lastError = null;

  const summary = {
    checked: 0,
    succeeded: 0,
    failed: 0,
    noExpiry: 0,
    startedAt,
    finishedAt: null,
    durationMs: 0,
  };
  const startedMs = Date.now();

  try {
    const dueBefore = new Date(Date.now() - 60 * 60 * 1000);
    const domains = await Domain.find({
      $or: [{ lastCheckedAt: null }, { lastCheckedAt: { $lte: dueBefore } }],
    })
      .sort({ lastCheckedAt: 1, createdAt: 1 })
      .limit(options.limit || config.monitoring.batchSize);

    await runPool(domains, options.concurrency || config.monitoring.concurrency, async (domain) => {
      try {
        const result = await performCheck(domain, {
          trigger: 'scheduler',
          fetchImpl: options.fetchImpl,
        });
        summary.checked += 1;
        if (result.outcome === 'success') summary.succeeded += 1;
        else if (result.outcome === 'no_expiry') summary.noExpiry += 1;
        else summary.failed += 1;
      } catch (error) {
        summary.checked += 1;
        summary.failed += 1;
        logger.error('Scheduled domain check failed unexpectedly', {
          domainId: String(domain._id),
          error: error.message,
        });
      }
    });

    summary.finishedAt = new Date();
    summary.durationMs = Date.now() - startedMs;
    state.monitoring.lastResult = summary;
    logger.info('Scheduled monitoring job completed', {
      checked: summary.checked,
      succeeded: summary.succeeded,
      failed: summary.failed,
      noExpiry: summary.noExpiry,
      durationMs: summary.durationMs,
    });
    return summary;
  } catch (error) {
    state.monitoring.lastError = error.message;
    logger.error('Scheduled monitoring job failed', { error: error.message });
    throw error;
  } finally {
    state.monitoring.running = false;
    state.monitoring.lastFinishedAt = new Date().toISOString();
  }
}

module.exports = { runMonitoringJob };
