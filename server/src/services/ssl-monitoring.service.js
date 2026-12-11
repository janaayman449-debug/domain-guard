const Domain = require('../models/Domain');
const SslCheck = require('../models/SslCheck');
const config = require('../config/env');
const logger = require('../utils/logger');
const { checkCertificate } = require('./ssl.service');
const { getDomain } = require('./domain.service');
const { notifySslStatus } = require('./notification.service');
const { runPool } = require('./monitoring.service');

function truncate(value, max = 1000) {
  return String(value || '').slice(0, max);
}

/**
 * Apply one TLS result to the domain's current cache. A failed handshake must
 * not keep presenting the previous certificate expiry as if it was just
 * verified. The incident start is retained across repeated unreachable checks
 * so one continuous outage produces one notification series.
 */
function applySslResult(domain, result = {}, checkedAt = new Date()) {
  const previousStatus = domain.sslStatus;
  const status = result.status || 'Unknown';

  domain.sslStatus = status;
  domain.sslExpirationDate = result.validTo || null;
  domain.sslIssuer = truncate(result.issuer, 300);
  domain.sslSubject = truncate(result.subject, 300);
  domain.sslProtocol = truncate(result.protocol, 40);
  domain.sslFingerprintSha256 = truncate(result.fingerprintSha256, 200);
  domain.lastSslCheckedAt = checkedAt;
  domain.lastSslMessage = truncate(result.message);
  domain.lastSslErrorCode = truncate(result.errorCode, 80);

  if (status === 'Unreachable') {
    if (previousStatus !== 'Unreachable' || !domain.sslUnreachableSince) {
      domain.sslUnreachableSince = checkedAt;
    }
  } else {
    domain.sslUnreachableSince = null;
  }

  return domain;
}

async function performSslCheck(domain, options = {}) {
  const trigger = options.trigger || 'manual';
  const checkedBy = options.userId || null;
  const checkedAt = new Date();
  const started = Date.now();
  const result = await checkCertificate(domain.name, {
    timeoutMs: options.timeoutMs,
    connectImpl: options.connectImpl,
    port: options.port,
  });

  applySslResult(domain, result, checkedAt);
  await domain.save();

  const check = await SslCheck.create({
    workspaceId: domain.workspaceId,
    domainId: domain._id,
    checkedAt,
    outcome: result.outcome,
    status: result.status,
    validFrom: result.validFrom,
    validTo: result.validTo,
    daysRemaining: result.daysRemaining,
    issuer: result.issuer,
    subject: result.subject,
    fingerprintSha256: result.fingerprintSha256,
    protocol: result.protocol,
    cipher: result.cipher,
    authorized: Boolean(result.authorized),
    authorizationError: result.authorizationError,
    errorCode: result.errorCode,
    message: result.message,
    durationMs: result.durationMs || Date.now() - started,
    trigger,
    checkedBy,
  });

  try {
    await notifySslStatus(domain, result);
  } catch (error) {
    logger.error('Notification generation failed after TLS check', {
      domainId: String(domain._id),
      error: error.message,
    });
  }

  return {
    ok: result.status !== 'Unreachable',
    status: result.status,
    outcome: result.outcome,
    errorCode: result.errorCode,
    message: result.message,
    check,
    domain,
    result,
  };
}

async function checkSslByDomainId(workspaceId, domainId, options = {}) {
  const domain = await getDomain(workspaceId, domainId);
  return performSslCheck(domain, options);
}

async function checkAllSsl(workspaceId = null, options = {}) {
  const filter = {};
  if (workspaceId) filter.workspaceId = workspaceId;
  if (options.onlyDue) {
    const minimumAgeHours = options.minimumAgeHours || config.ssl.minimumAgeHours;
    const dueBefore = new Date(Date.now() - minimumAgeHours * 60 * 60 * 1000);
    filter.$or = [{ lastSslCheckedAt: null }, { lastSslCheckedAt: { $lte: dueBefore } }];
  }

  const domains = await Domain.find(filter)
    .sort({ lastSslCheckedAt: 1, createdAt: 1 })
    .limit(options.limit || config.ssl.batchSize);

  const summary = {
    checked: domains.length,
    valid: 0,
    expiring: 0,
    expired: 0,
    invalid: 0,
    unreachable: 0,
    unknown: 0,
    results: [],
  };

  await runPool(domains, options.concurrency || config.ssl.concurrency, async (domain) => {
    try {
      const result = await performSslCheck(domain, {
        trigger: options.trigger || 'bulk',
        userId: options.userId || null,
        timeoutMs: options.timeoutMs,
        connectImpl: options.connectImpl,
        port: options.port,
      });
      if (result.outcome === 'valid') summary.valid += 1;
      else if (result.outcome === 'expiring') summary.expiring += 1;
      else if (result.outcome === 'expired') summary.expired += 1;
      else if (result.outcome === 'invalid') summary.invalid += 1;
      else if (result.outcome === 'unreachable') summary.unreachable += 1;
      else summary.unknown += 1;

      if (options.includeResults) {
        summary.results.push({
          domainId: String(domain._id),
          name: domain.name,
          status: result.status,
          outcome: result.outcome,
          errorCode: result.errorCode,
          message: result.message,
        });
      }
    } catch (error) {
      summary.unreachable += 1;
      logger.error('TLS check crashed', { domainId: String(domain._id), error: error.message });
      if (options.includeResults) {
        summary.results.push({
          domainId: String(domain._id),
          name: domain.name,
          status: 'Unreachable',
          outcome: 'unreachable',
          errorCode: 'SSL_CHECK_CRASHED',
          message: error.message,
        });
      }
    }
  });

  return summary;
}

module.exports = { applySslResult, performSslCheck, checkSslByDomainId, checkAllSsl };
