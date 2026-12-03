/**
 * Test seam for external network providers. Production always uses the real
 * global fetch and Node TLS connector; tests can replace them without making
 * live RDAP or TLS requests.
 */
let overrides = {};

function setProviders(next = {}) {
  overrides = { ...next };
}

function resetProviders() {
  overrides = {};
}

function getFetchImpl() {
  return overrides.fetchImpl || globalThis.fetch;
}

function getConnectImpl() {
  return overrides.connectImpl;
}

function getTlsEnabled(fallback = true) {
  return overrides.tlsEnabled === undefined ? fallback : Boolean(overrides.tlsEnabled);
}

module.exports = { setProviders, resetProviders, getFetchImpl, getConnectImpl, getTlsEnabled };
