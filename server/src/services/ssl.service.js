const tls = require('node:tls');
const dns = require('node:dns');
const net = require('node:net');
const { domainToASCII } = require('node:url');
const config = require('../config/env');

const DAY_MS = 24 * 60 * 60 * 1000;

// Scanning arbitrary hostnames must not reach loopback, private, link-local,
// CGNAT, multicast or cloud metadata addresses. This applies to both candidate
// lookalikes and registered domains.
function isBlockedAddress(address) {
  if (!address) return true;
  if (net.isIPv4(address)) {
    const [a, b] = address.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }

  const value = String(address).toLowerCase();
  if (value === '::1' || value === '::') return true;
  if (value.startsWith('fe80:') || value.startsWith('fec0:')) return true;
  if (value.startsWith('fc') || value.startsWith('fd')) return true;
  if (value.startsWith('ff')) return true;
  if (value.startsWith('::ffff:')) {
    const mapped = value.slice(7);
    if (net.isIPv4(mapped)) return isBlockedAddress(mapped);
  }
  return false;
}

function blockedAddressError() {
  const error = new Error('Target resolves to a private, loopback or reserved network address');
  error.code = 'SSL_BLOCKED_ADDRESS';
  return error;
}

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error);
    const list = Array.isArray(addresses) ? addresses : [];
    const allowed = list.filter((entry) => !isBlockedAddress(entry.address));
    if (!allowed.length) return callback(blockedAddressError());
    if (options && options.all) return callback(null, allowed);
    return callback(null, allowed[0].address, allowed[0].family);
  });
}

function truncate(value, max = 300) {
  return String(value || '').slice(0, max);
}

function namePart(value) {
  if (!value) return '';
  if (typeof value === 'string') return value;
  return value.O || value.CN || value.OU || '';
}

function dateOrNull(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysBetween(date, now = new Date()) {
  if (!date) return null;
  return Math.ceil((date.getTime() - now.getTime()) / DAY_MS);
}

/**
 * Derive the public SSL state from the certificate date and Node's trust result.
 * Expired takes precedence over "not trusted"; a valid-but-untrusted cert is Invalid.
 */
function deriveSslStatus(validTo, { authorized = true, now = new Date() } = {}) {
  const expiry = dateOrNull(validTo);
  if (!expiry) return 'Unknown';
  const days = daysBetween(expiry, now);
  // Compare timestamps directly: Math.ceil turns a certificate that expired a
  // few hours ago into 0 days, which must still be reported as Expired.
  if (expiry.getTime() < now.getTime()) return 'Expired';
  if (authorized === false) return 'Invalid';
  if (days <= 30) return 'Expiring Soon';
  return 'Valid';
}

function outcomeFor(status) {
  switch (status) {
    case 'Valid':
      return 'valid';
    case 'Expiring Soon':
      return 'expiring';
    case 'Expired':
      return 'expired';
    case 'Invalid':
      return 'invalid';
    case 'Unreachable':
      return 'unreachable';
    default:
      return 'unknown';
  }
}

function buildMessage({ status, validTo, daysRemaining, authorizationError }) {
  const expiry = validTo ? validTo.toISOString().slice(0, 10) : 'unknown';
  const days = daysRemaining === null ? 'unknown' : String(daysRemaining);
  if (status === 'Valid') {
    return `TLS certificate is valid and trusted. Expires in ${days} day(s) (${expiry}).`;
  }
  if (status === 'Expiring Soon') {
    return `TLS certificate expires in ${days} day(s) (${expiry}). Renew it before it expires.`;
  }
  if (status === 'Expired') {
    const elapsed = Math.max(1, Math.abs(Number(daysRemaining) || 0));
    return `TLS certificate expired ${elapsed} day(s) ago (${expiry}).`;
  }
  if (status === 'Invalid') {
    const reason = authorizationError ? `: ${authorizationError}` : '';
    return `TLS certificate is presented but not trusted${reason}. Expiry date: ${expiry}.`;
  }
  return 'TLS certificate could not be checked.';
}

function unreachable(code, message, durationMs = 0) {
  return {
    status: 'Unreachable',
    outcome: 'unreachable',
    validFrom: null,
    validTo: null,
    daysRemaining: null,
    issuer: '',
    subject: '',
    fingerprintSha256: '',
    protocol: '',
    cipher: '',
    authorized: false,
    authorizationError: '',
    errorCode: code,
    message,
    durationMs,
  };
}

/**
 * Perform a real TLS handshake against port 443 (or an injected port/connector
 * for tests). rejectUnauthorized is deliberately false so expired, self-signed
 * or hostname-mismatched certificates are still reported with their real data
 * instead of being hidden behind a generic connection error.
 */
function checkCertificate(domainName, options = {}) {
  const started = Date.now();
  const timeoutMs = Math.min(
    Math.max(Number(options.timeoutMs) || config.ssl.timeoutMs || 10000, 1000),
    60000,
  );
  const host = domainToASCII(String(domainName || '').trim().toLowerCase().replace(/\.$/, ''));
  if (!host) {
    return Promise.resolve(
      unreachable('SSL_INVALID_DOMAIN', 'A valid domain name is required for a TLS check.'),
    );
  }

  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    let socket = null;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      try {
        socket?.destroy();
      } catch (_error) {
        // The socket may already be closed.
      }
      resolve({ ...result, durationMs: result.durationMs ?? Date.now() - started });
    };

    try {
      const connect = options.connectImpl || tls.connect;
      socket = connect({
        host,
        port: Number(options.port) || 443,
        servername: host,
        rejectUnauthorized: false,
        timeout: timeoutMs,
        lookup: options.lookup || safeLookup,
      });
    } catch (error) {
      return finish(unreachable('SSL_CONNECTION_FAILED', truncate(error.message, 1000)));
    }

    if (socket && typeof socket.setTimeout === 'function') {
      socket.setTimeout(timeoutMs);
    }

    timer = setTimeout(() => {
      finish(
        unreachable(
          'SSL_TIMEOUT',
          `TLS connection did not complete within ${timeoutMs} ms.`,
          Date.now() - started,
        ),
      );
    }, timeoutMs + 250);
    if (typeof timer.unref === 'function') timer.unref();

    if (!socket || typeof socket.once !== 'function') {
      return finish(unreachable('SSL_CONNECTION_FAILED', 'TLS socket could not be created.'));
    }

    socket.once('secureConnect', () => {
      try {
        const peer = socket.getPeerCertificate(true);
        const validFrom = dateOrNull(peer?.valid_from);
        const validTo = dateOrNull(peer?.valid_to);
        if (!validFrom || !validTo) {
          return finish(
            unreachable(
              'SSL_NO_CERTIFICATE',
              'TLS handshake completed but the server did not present a readable certificate.',
              Date.now() - started,
            ),
          );
        }

        const authorized = socket.authorized === true;
        const authorizationError = authorized ? '' : truncate(socket.authorizationError, 300);
        const daysRemaining = daysBetween(validTo, new Date());
        const status = deriveSslStatus(validTo, { authorized });
        const cipher = socket.getCipher?.();
        const result = {
          status,
          outcome: outcomeFor(status),
          validFrom,
          validTo,
          daysRemaining,
          issuer: truncate(namePart(peer.issuer), 300),
          subject: truncate(namePart(peer.subject), 300),
          fingerprintSha256: truncate(peer.fingerprint256, 200),
          protocol: truncate(socket.getProtocol?.() || '', 40),
          cipher: truncate(cipher?.name || '', 120),
          authorized,
          authorizationError,
          errorCode:
            status === 'Expired'
              ? 'SSL_EXPIRED'
              : status === 'Invalid'
                ? 'SSL_UNTRUSTED'
                : status === 'Expiring Soon'
                  ? 'SSL_EXPIRING_SOON'
                  : '',
          message: buildMessage({ status, validTo, daysRemaining, authorizationError }),
          durationMs: Date.now() - started,
        };
        return finish(result);
      } catch (error) {
        return finish(
          unreachable('SSL_CERTIFICATE_PARSE_FAILED', truncate(error.message, 1000), Date.now() - started),
        );
      }
    });

    socket.once('error', (error) => {
      finish(
        unreachable(
          error?.code === 'SSL_BLOCKED_ADDRESS' ? 'SSL_BLOCKED_ADDRESS' : 'SSL_CONNECTION_FAILED',
          truncate(error?.message || 'TLS connection failed.', 1000),
          Date.now() - started,
        ),
      );
    });

    socket.once('timeout', () => {
      finish(
        unreachable(
          'SSL_TIMEOUT',
          `TLS connection did not complete within ${timeoutMs} ms.`,
          Date.now() - started,
        ),
      );
    });

    socket.once('close', () => {
      if (!settled) {
        finish(
          unreachable(
            'SSL_CONNECTION_CLOSED',
            'TLS connection closed before a certificate was received.',
            Date.now() - started,
          ),
        );
      }
    });
  });
}

module.exports = {
  deriveSslStatus,
  outcomeFor,
  checkCertificate,
  buildMessage,
  isBlockedAddress,
};
