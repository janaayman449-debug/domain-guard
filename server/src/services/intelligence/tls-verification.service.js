const config = require('../../config/env');
const { checkCertificate } = require('../ssl.service');
const { getConnectImpl, getTlsEnabled } = require('./providers');

const cache = new Map();

function cacheKey(domain) {
  return String(domain || '').trim().toLowerCase();
}

function clearCache() {
  cache.clear();
}

function cached(key) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

function unknownResult(message = 'TLS analysis was not requested for this scan.') {
  return {
    status: 'Unknown',
    expirationDate: null,
    daysRemaining: null,
    issuer: '',
    checkedAt: new Date(),
    errorCode: '',
    message,
    authorized: false,
    validFrom: null,
  };
}

/**
 * Run a real TLS handshake through the existing certificate service. A valid
 * certificate is reported as a certificate fact only; it is not evidence that
 * a lookalike domain is legitimate or safe.
 */
async function verifyTls(domain, options = {}) {
  if (!getTlsEnabled(config.intelligence.tlsEnabled) || options.enabled === false) {
    return unknownResult();
  }

  const key = cacheKey(domain);
  const hit = cached(key);
  if (hit) return hit;

  const checkedAt = new Date();
  const result = await checkCertificate(domain, {
    timeoutMs: options.timeoutMs || config.intelligence.tlsTimeoutMs,
    connectImpl: options.connectImpl || getConnectImpl(),
    port: options.port,
  });

  const value = {
    status: result.status || 'Unknown',
    expirationDate: result.validTo || null,
    daysRemaining: result.daysRemaining ?? null,
    issuer: result.issuer || '',
    checkedAt,
    errorCode: result.errorCode || '',
    message: result.message || '',
    authorized: Boolean(result.authorized),
    validFrom: result.validFrom || null,
  };
  const ttl =
    value.status === 'Unreachable' || value.status === 'Unknown'
      ? Math.min(config.intelligence.cacheTtlMs, 60 * 1000)
      : config.intelligence.cacheTtlMs;
  cache.set(key, { value, expiresAt: Date.now() + ttl });
  return value;
}

module.exports = { verifyTls, clearCache };
