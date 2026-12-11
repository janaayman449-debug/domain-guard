const tls = require('node:tls');
const dns = require('node:dns');
const net = require('node:net');
const { domainToASCII } = require('node:url');
const config = require('../config/env');

const DAY_MS = 24 * 60 * 60 * 1000;

// Scanning arbitrary hostnames must not reach loopback, private, link-local,
// CGNAT, multicast or cloud metadata addresses. This applies to both candidate
// lookalikes and registered domains. Addresses are parsed into their binary
// form so expanded IPv6, IPv4-mapped, IPv4-translated, NAT64 and 6to4 forms
// cannot bypass the checks through textual variations.
const BLOCKED_IPV4_RANGES = [
  ['0.0.0.0', 8], // "this" network / unspecified
  ['10.0.0.0', 8], // private
  ['100.64.0.0', 10], // CGNAT
  ['127.0.0.0', 8], // loopback
  ['169.254.0.0', 16], // link-local / metadata
  ['172.16.0.0', 12], // private
  ['192.0.0.0', 24], // IETF protocol assignments
  ['192.0.2.0', 24], // documentation
  ['192.88.99.0', 24], // deprecated 6to4 relay anycast
  ['192.168.0.0', 16], // private
  ['198.18.0.0', 15], // benchmarking
  ['198.51.100.0', 24], // documentation
  ['203.0.113.0', 24], // documentation
  ['224.0.0.0', 4], // multicast
  ['240.0.0.0', 4], // reserved and broadcast
];

function ipv4ToNumber(address) {
  if (!net.isIPv4(address)) return null;
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return null;
  }
  return ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0;
}

function ipv4InRange(value, base, bits) {
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (value & mask) === (base & mask);
}

function isBlockedIPv4(address) {
  const value = ipv4ToNumber(address);
  if (value === null) return true;
  return BLOCKED_IPV4_RANGES.some(([base, bits]) => ipv4InRange(value, ipv4ToNumber(base), bits));
}

function ipv4FromGroups(high, low) {
  return `${high >> 8}.${high & 0xff}.${low >> 8}.${low & 0xff}`;
}

/**
 * Parse an IPv6 address into eight 16-bit groups. Dotted IPv4 suffixes are
 * expanded first so both ::ffff:127.0.0.1 and ::ffff:7f00:1 are accepted.
 */
function ipv6Groups(address) {
  let value = String(address || '').trim().toLowerCase();
  const zoneIndex = value.indexOf('%');
  if (zoneIndex !== -1) value = value.slice(0, zoneIndex);
  if (!net.isIPv6(value)) return null;

  const lastColon = value.lastIndexOf(':');
  const lastPart = value.slice(lastColon + 1);
  if (net.isIPv4(lastPart)) {
    const ipv4 = ipv4ToNumber(lastPart);
    if (ipv4 === null) return null;
    value = `${value.slice(0, lastColon + 1)}${(ipv4 >>> 16).toString(16)}:${(ipv4 & 0xffff).toString(16)}`;
  }

  const pieces = value.split('::');
  if (pieces.length > 2) return null;
  const left = pieces[0] ? pieces[0].split(':') : [];
  const right = pieces.length === 2 && pieces[1] ? pieces[1].split(':') : [];
  const hasCompression = pieces.length === 2;
  if (left.length + right.length > 8) return null;

  const missing = 8 - left.length - right.length;
  if (!hasCompression && missing !== 0) return null;
  const groups = [
    ...left,
    ...Array(hasCompression ? missing : 0).fill('0'),
    ...right,
  ].map((part) => (/^[0-9a-f]{1,4}$/.test(part) ? parseInt(part, 16) : NaN));

  return groups.length === 8 && groups.every((group) => Number.isInteger(group)) ? groups : null;
}

function isBlockedIPv6(address) {
  const groups = ipv6Groups(address);
  if (!groups) return true;
  const [first, second] = groups;

  // :: and ::1
  if (groups.every((group) => group === 0)) return true;
  if (groups.slice(0, 7).every((group) => group === 0) && groups[7] === 1) return true;

  // IPv4-mapped ::ffff:0:0/96, IPv4-translated ::ffff:0:0:0/96 and deprecated
  // IPv4-compatible ::/96. The translated prefix is special-use and must never
  // be treated as an ordinary public IPv6 destination.
  if (groups.slice(0, 5).every((group) => group === 0) && groups[5] === 0xffff) {
    return isBlockedIPv4(ipv4FromGroups(groups[6], groups[7]));
  }
  if (groups.slice(0, 4).every((group) => group === 0) && groups[4] === 0xffff && groups[5] === 0) {
    return true;
  }
  if (groups.slice(0, 6).every((group) => group === 0)) return true;

  if ((first & 0xfe00) === 0xfc00) return true; // unique-local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
  if ((first & 0xffc0) === 0xfec0) return true; // deprecated site-local fec0::/10
  if ((first & 0xff00) === 0xff00) return true; // multicast ff00::/8

  // 6to4 embeds an IPv4 address in bits 16-47.
  if (first === 0x2002) return isBlockedIPv4(ipv4FromGroups(groups[1], groups[2]));

  // NAT64 prefixes are special-use and can embed an IPv4 destination.
  if (first === 0x0064 && second === 0xff9b) return true;

  // IETF protocol assignments (including Teredo, benchmarking and ORCHID),
  // documentation, discard-only, 6bone and the newer documentation prefix.
  if (first === 0x2001 && second <= 0x01ff) return true;
  if (first === 0x2001 && second === 0x0db8) return true;
  if (first === 0x0100 && groups.slice(1, 4).every((group) => group === 0)) return true;
  if (first === 0x3ffe) return true;
  if (first === 0x3fff && second <= 0x0fff) return true;

  return false;
}

function isBlockedAddress(address) {
  if (!address) return true;
  const value = String(address).trim();
  if (net.isIPv4(value)) return isBlockedIPv4(value);
  if (net.isIPv6(value) || value.includes(':')) return isBlockedIPv6(value);
  return true;
}

function blockedAddressError() {
  const error = new Error('Target resolves to a private, loopback or reserved network address');
  error.code = 'SSL_BLOCKED_ADDRESS';
  return error;
}

/**
 * Validate the complete DNS response, not just the first address. A response
 * containing any blocked address is rejected so a public answer cannot be
 * used to mask an internal one.
 */
function validateResolvedAddresses(addresses) {
  const list = Array.isArray(addresses) ? addresses : [];
  if (!list.length) throw blockedAddressError();
  for (const entry of list) {
    const address = typeof entry === 'string' ? entry : entry?.address;
    if (isBlockedAddress(address)) throw blockedAddressError();
  }
  return list;
}

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true, verbatim: true }, (error, addresses) => {
    if (error) return callback(error);
    try {
      const list = validateResolvedAddresses(addresses);
      if (options && options.all) return callback(null, list);
      return callback(null, list[0].address, list[0].family);
    } catch (lookupError) {
      return callback(lookupError);
    }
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
  if (net.isIP(host) && isBlockedAddress(host)) {
    return Promise.resolve(
      unreachable('SSL_BLOCKED_ADDRESS', blockedAddressError().message),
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

    const rejectBlockedRemote = () => {
      const remote = socket?.remoteAddress;
      if (remote && isBlockedAddress(remote)) {
        finish(unreachable('SSL_BLOCKED_ADDRESS', blockedAddressError().message));
        return true;
      }
      return false;
    };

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

    socket.once('connect', rejectBlockedRemote);

    socket.once('secureConnect', () => {
      if (rejectBlockedRemote()) return;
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
  validateResolvedAddresses,
  safeLookup,
};
