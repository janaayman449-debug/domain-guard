const config = require('../../config/env');
const { lookupDomain, RdapError } = require('../rdap.service');
const { daysUntil } = require('../../utils/status');
const { getFetchImpl } = require('./providers');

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

function store(key, value, ttlMs) {
  cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  return value;
}

function classifyError(error) {
  const code = error?.code || 'RDAP_LOOKUP_FAILED';
  if (code === 'DOMAIN_NOT_FOUND') {
    return {
      registrationStatus: 'Unregistered',
      message:
        'The authoritative RDAP server reports that this domain is not registered. A lookup failure is never treated as proof of availability.',
    };
  }
  if (code === 'UNSUPPORTED_TLD') {
    return {
      registrationStatus: 'Unsupported TLD',
      message: error.message || 'RDAP is not published for this TLD.',
    };
  }
  if (code === 'RDAP_RATE_LIMITED') {
    return {
      registrationStatus: 'Rate Limited',
      message: 'The RDAP server rate-limited this lookup. The registration status is unknown.',
    };
  }
  return {
    registrationStatus: 'Lookup Failed',
    message: `The RDAP lookup failed (${code}). The domain was not marked as unregistered.`,
  };
}

/**
 * Verify one domain with the existing IANA-bootstrap RDAP service. The return
 * shape distinguishes a definitive not-found response from every kind of
 * lookup failure, and never invents an expiration date.
 */
async function verifyRdap(domain, options = {}) {
  const key = cacheKey(domain);
  const hit = cached(key);
  if (hit) return hit;

  const checkedAt = new Date();
  const timeoutMs = options.timeoutMs || config.intelligence.rdapTimeoutMs;
  try {
    const result = await lookupDomain(domain, {
      fetchImpl: options.fetchImpl || getFetchImpl(),
      timeoutMs,
    });
    const value = {
      registrationStatus: 'Registered',
      registrar: result.registrar || '',
      creationDate: result.creationDate || null,
      expirationDate: result.expirationDate || null,
      daysRemaining: daysUntil(result.expirationDate),
      status: 'Registered',
      errorCode: '',
      message: 'RDAP lookup confirmed the domain is registered.',
      httpStatus: result.httpStatus ?? null,
      rdapUrl: result.rdapUrl || '',
      rdapStatuses: Array.isArray(result.rdapStatuses) ? result.rdapStatuses : [],
      checkedAt,
    };
    return store(key, value, config.intelligence.cacheTtlMs);
  } catch (error) {
    const rdapError =
      error instanceof RdapError
        ? error
        : new RdapError('RDAP_LOOKUP_FAILED', error?.message || 'RDAP lookup failed');
    const classified = classifyError(rdapError);
    const value = {
      ...classified,
      registrar: '',
      creationDate: null,
      expirationDate: null,
      daysRemaining: null,
      status: classified.registrationStatus,
      errorCode: rdapError.code || 'RDAP_LOOKUP_FAILED',
      httpStatus: rdapError.httpStatus ?? null,
      rdapUrl: rdapError.rdapUrl || '',
      rdapStatuses: [],
      checkedAt,
    };
    const ttl =
      classified.registrationStatus === 'Unregistered'
        ? config.intelligence.cacheTtlMs
        : Math.min(config.intelligence.cacheTtlMs, 60 * 1000);
    return store(key, value, ttl);
  }
}

module.exports = { verifyRdap, clearCache };
