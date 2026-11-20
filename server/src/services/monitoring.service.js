const Domain = require('../models/Domain');
const MonitoringCheck = require('../models/MonitoringCheck');
const config = require('../config/env');
const logger = require('../utils/logger');
const { lookupDomain, RdapError } = require('./rdap.service');
const { applyDerivedState, getDomain } = require('./domain.service');
const { notifyDomainExpiry, notifyMonitoringFailure } = require('./notification.service');

async function runPool(items, concurrency, worker) {
  let index = 0;
  const runners = Array.from({ length: Math.min(concurrency, Math.max(items.length, 1)) }, async () => {
    while (index < items.length) {
      const current = index;
      index += 1;
      await worker(items[current], current);
    }
  });
  await Promise.all(runners);
}

function truncated(value, max = 1000) {
  return String(value || '').slice(0, max);
}

async function performCheck(domain, options = {}) {
  const trigger = options.trigger || 'manual';
  const checkedBy = options.userId || null;
  const checkedAt = new Date();
  const started = Date.now();

  let lookup = null;
  let rdapError = null;
  try {
    lookup = await lookupDomain(domain.name, { fetchImpl: options.fetchImpl });
  } catch (error) {
    rdapError = error instanceof RdapError
      ? error
      : new RdapError('RDAP_UNKNOWN_ERROR', error.message || 'RDAP lookup failed');
  }

  let outcome;
  let message = '';
  let errorCode = '';
  let httpStatus = null;
  let rdapUrl = '';
  let expirationDate = null;
  let confidence = 'unknown';
  let registrar = '';

  if (rdapError) {
    outcome = 'failed';
    errorCode = rdapError.code;
    message = rdapError.message;
    httpStatus = rdapError.httpStatus;
    rdapUrl = rdapError.rdapUrl || '';
    domain.lastCheckStatus = 'failed';
    domain.lastCheckMessage = truncated(message);
  } else {
    httpStatus = lookup.httpStatus;
    rdapUrl = lookup.rdapUrl;
    expirationDate = lookup.expirationDate;
    confidence = lookup.confidence;
    registrar = lookup.registrar;
    domain.registrar = registrar || domain.registrar;
    domain.rdapStatuses = lookup.rdapStatuses;

    if (expirationDate) {
      outcome = 'success';
      message = 'RDAP check completed and expiration date was verified.';
      domain.expirationDate = expirationDate;
      domain.expirationSource = 'rdap';
      domain.expiryConfidence = 'verified';
      domain.expiryUpdatedAt = checkedAt;
      domain.expiryUpdatedBy = null;
      domain.lastCheckStatus = 'success';
      domain.lastCheckMessage = message;
    } else {
      outcome = 'no_expiry';
      message = 'RDAP responded but did not publish an expiration event. No expiry date was invented.';
      domain.expiryConfidence = domain.expirationDate ? 'unverified' : 'unknown';
      domain.lastCheckStatus = 'no_expiry';
      domain.lastCheckMessage = message;
    }
  }

  domain.lastCheckedAt = checkedAt;
  applyDerivedState(domain, checkedAt);
  await domain.save();

  const check = await MonitoringCheck.create({
    workspaceId: domain.workspaceId,
    domainId: domain._id,
    checkedAt,
    outcome,
    source: 'rdap',
    rdapUrl,
    httpStatus,
    registrar,
    expirationDate,
    confidence,
    errorCode,
    message,
    durationMs: Date.now() - started,
    checkedBy,
    trigger,
  });

  try {
    if (outcome === 'failed') {
      await notifyMonitoringFailure(domain, message);
    } else if (outcome === 'no_expiry') {
      await notifyMonitoringFailure(domain, message, 'Expiry date could not be verified');
    } else {
      await notifyDomainExpiry(domain);
    }
  } catch (error) {
    logger.error('Notification generation failed after monitoring check', {
      domainId: String(domain._id),
      error: error.message,
    });
  }

  return {
    ok: outcome !== 'failed',
    outcome,
    errorCode,
    message,
    check,
    domain,
  };
}

async function checkDomainById(workspaceId, domainId, options = {}) {
  const domain = await getDomain(workspaceId, domainId);
  return performCheck(domain, options);
}

async function checkAllDomains(workspaceId, options = {}) {
  const filter = { workspaceId };
  if (options.onlyDue) {
    const dueBefore = new Date(Date.now() - (options.minimumAgeMinutes || 60) * 60 * 1000);
    filter.$or = [{ lastCheckedAt: null }, { lastCheckedAt: { $lte: dueBefore } }];
  }
  const query = Domain.find(filter)
    .sort({ lastCheckedAt: 1, createdAt: 1 })
    .limit(options.limit || config.monitoring.batchSize);
  const domains = await query;

  const summary = {
    checked: domains.length,
    succeeded: 0,
    failed: 0,
    noExpiry: 0,
    results: [],
  };

  await runPool(domains, options.concurrency || config.monitoring.concurrency, async (domain) => {
    try {
      const result = await performCheck(domain, {
        trigger: options.trigger || 'bulk',
        userId: options.userId || null,
        fetchImpl: options.fetchImpl,
      });
      if (result.outcome === 'success') summary.succeeded += 1;
      else if (result.outcome === 'no_expiry') summary.noExpiry += 1;
      else summary.failed += 1;
      if (options.includeResults) {
        summary.results.push({
          domainId: String(domain._id),
          name: domain.name,
          outcome: result.outcome,
          errorCode: result.errorCode,
          message: result.message,
        });
      }
    } catch (error) {
      summary.failed += 1;
      logger.error('Domain check crashed', { domainId: String(domain._id), error: error.message });
      if (options.includeResults) {
        summary.results.push({
          domainId: String(domain._id),
          name: domain.name,
          outcome: 'failed',
          errorCode: 'CHECK_CRASHED',
          message: error.message,
        });
      }
    }
  });

  return summary;
}

module.exports = { performCheck, checkDomainById, checkAllDomains, runPool };
