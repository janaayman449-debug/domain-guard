const config = require('../config/env');

class RdapError extends Error {
  constructor(code, message, options = {}) {
    super(message);
    this.name = 'RdapError';
    this.code = code;
    this.httpStatus = options.httpStatus || null;
    this.rdapUrl = options.rdapUrl || '';
    this.retryAfter = options.retryAfter || null;
  }
}

let bootstrapCache = null;
let bootstrapCacheAt = 0;

function resetBootstrapCache() {
  bootstrapCache = null;
  bootstrapCacheAt = 0;
}

async function fetchWithTimeout(url, fetchImpl, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, {
      signal: controller.signal,
      redirect: 'follow',
      headers: {
        Accept: 'application/rdap+json, application/json;q=0.9',
        'User-Agent': config.rdap.userAgent,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

async function loadBootstrap(fetchImpl) {
  if (bootstrapCache && Date.now() - bootstrapCacheAt < config.rdap.bootstrapTtlMs) {
    return bootstrapCache;
  }

  const response = await fetchWithTimeout(config.rdap.bootstrapUrl, fetchImpl, config.rdap.timeoutMs);
  if (!response.ok) {
    throw new RdapError('BOOTSTRAP_UNAVAILABLE', `IANA RDAP bootstrap returned HTTP ${response.status}`, {
      httpStatus: response.status,
      rdapUrl: config.rdap.bootstrapUrl,
    });
  }

  let body;
  try {
    body = await response.json();
  } catch (_error) {
    throw new RdapError('BOOTSTRAP_INVALID', 'IANA RDAP bootstrap response is not valid JSON', {
      rdapUrl: config.rdap.bootstrapUrl,
    });
  }

  if (!Array.isArray(body.services)) {
    throw new RdapError('BOOTSTRAP_INVALID', 'IANA RDAP bootstrap response has no services array', {
      rdapUrl: config.rdap.bootstrapUrl,
    });
  }

  const services = new Map();
  for (const service of body.services) {
    if (!Array.isArray(service) || !Array.isArray(service[0]) || !Array.isArray(service[1])) continue;
    const urls = service[1].filter((url) => typeof url === 'string');
    const preferred = urls.find((url) => url.startsWith('https://')) || urls[0];
    if (!preferred) continue;
    for (const tld of service[0]) services.set(String(tld).toLowerCase(), preferred);
  }

  bootstrapCache = services;
  bootstrapCacheAt = Date.now();
  return services;
}

function normalizeDomainName(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\.$/, '');
}

async function resolveRdapBaseUrl(domain, fetchImpl) {
  const tld = domain.split('.').pop();
  if (!tld) throw new RdapError('INVALID_DOMAIN', 'Domain name is invalid');

  try {
    const services = await loadBootstrap(fetchImpl);
    const base = services.get(tld);
    if (!base) {
      throw new RdapError(
        'UNSUPPORTED_TLD',
        `RDAP is not published for the .${tld} TLD. Enter the expiry date manually.`,
      );
    }
    return { baseUrl: base, bootstrap: 'iana' };
  } catch (error) {
    if (error instanceof RdapError && error.code === 'UNSUPPORTED_TLD') throw error;
    if (!config.rdap.fallbackBaseUrl) throw error;
    return { baseUrl: config.rdap.fallbackBaseUrl, bootstrap: 'fallback' };
  }
}

function extractEventDate(body, actionName) {
  const events = Array.isArray(body.events) ? body.events : [];
  for (const event of events) {
    const action = String(event.eventAction || event.action || '').toLowerCase();
    if (action !== actionName || !event.eventDate) continue;
    const date = new Date(event.eventDate);
    if (!Number.isNaN(date.getTime())) return date;
  }
  return null;
}

function extractExpirationDate(body) {
  return extractEventDate(body, 'expiration');
}

function findRegistrar(entities) {
  if (!Array.isArray(entities)) return '';
  for (const entity of entities) {
    const roles = Array.isArray(entity.roles) ? entity.roles.map((role) => String(role).toLowerCase()) : [];
    if (!roles.includes('registrar')) {
      const nested = findRegistrar(entity.entities);
      if (nested) return nested;
      continue;
    }

    const vcard = entity.vcardArray;
    if (Array.isArray(vcard) && Array.isArray(vcard[1])) {
      const fn = vcard[1].find((entry) => Array.isArray(entry) && entry[0] === 'fn');
      if (fn && fn[3]) return String(fn[3]);
    }
    if (entity.handle) return String(entity.handle);
  }
  return '';
}

async function lookupDomain(domainValue, options = {}) {
  const domain = normalizeDomainName(domainValue);
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const timeoutMs = options.timeoutMs || config.rdap.timeoutMs;

  if (!domain || !domain.includes('.')) {
    throw new RdapError('INVALID_DOMAIN', 'Domain name is invalid');
  }

  const { baseUrl, bootstrap } = await resolveRdapBaseUrl(domain, fetchImpl);
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const rdapUrl = /\/domain$/i.test(normalizedBase)
    ? `${normalizedBase}/${encodeURIComponent(domain)}`
    : `${normalizedBase}/domain/${encodeURIComponent(domain)}`;

  let response;
  try {
    response = await fetchWithTimeout(rdapUrl, fetchImpl, timeoutMs);
  } catch (error) {
    if (error.name === 'AbortError') {
      throw new RdapError('RDAP_TIMEOUT', `RDAP request timed out after ${timeoutMs}ms`, { rdapUrl });
    }
    throw new RdapError('RDAP_UNREACHABLE', `RDAP request failed: ${error.message}`, { rdapUrl });
  }

  if (!response.ok) {
    if (response.status === 404) {
      throw new RdapError('DOMAIN_NOT_FOUND', 'RDAP server reports that the domain was not found', {
        httpStatus: 404,
        rdapUrl,
      });
    }
    if (response.status === 429) {
      throw new RdapError('RDAP_RATE_LIMITED', 'RDAP server rate limit reached. The domain was not checked.', {
        httpStatus: 429,
        rdapUrl,
        retryAfter: response.headers.get('retry-after'),
      });
    }
    if (response.status >= 500) {
      throw new RdapError('RDAP_UPSTREAM_ERROR', `RDAP server returned HTTP ${response.status}`, {
        httpStatus: response.status,
        rdapUrl,
      });
    }
    throw new RdapError('RDAP_HTTP_ERROR', `RDAP server returned HTTP ${response.status}`, {
      httpStatus: response.status,
      rdapUrl,
    });
  }

  let body;
  try {
    body = await response.json();
  } catch (_error) {
    throw new RdapError('INVALID_RDAP_RESPONSE', 'RDAP server returned a non-JSON response', {
      httpStatus: response.status,
      rdapUrl,
    });
  }

  const creationDate = extractEventDate(body, 'registration');
  const expirationDate = extractExpirationDate(body);
  const registrar = findRegistrar(body.entities) || '';
  const rdapStatuses = Array.isArray(body.status) ? body.status.map(String) : [];

  return {
    domain,
    bootstrap,
    rdapUrl,
    httpStatus: response.status,
    registrar,
    creationDate,
    expirationDate,
    confidence: expirationDate ? 'verified' : 'unknown',
    rdapStatuses,
    ldhName: body.ldhName || domain,
  };
}

module.exports = {
  RdapError,
  lookupDomain,
  normalizeDomainName,
  resetBootstrapCache,
};
