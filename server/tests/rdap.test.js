require('./testEnv');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const { lookupDomain, resetBootstrapCache, RdapError } = require('../src/services/rdap.service');

function response(body, status = 200, headers = {}) {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

function bootstrapFetch(rdapResponse) {
  return async (url) => {
    if (String(url).includes('data.iana.org')) {
      return response({ services: [[['com'], ['https://rdap.example/']]] });
    }
    return rdapResponse();
  };
}

describe('RDAP service', () => {
  it('extracts a verified expiry date and registrar from a live-compatible RDAP response', async () => {
    resetBootstrapCache();
    const result = await lookupDomain('Example.COM', {
      fetchImpl: bootstrapFetch(() =>
        response({
          ldhName: 'EXAMPLE.COM',
          status: ['active'],
          events: [
            { eventAction: 'registration', eventDate: '2019-08-13T04:00:00Z' },
            { eventAction: 'expiration', eventDate: '2027-08-13T04:00:00Z' },
          ],
          entities: [
            {
              roles: ['registrar'],
              vcardArray: ['vcard', [['fn', {}, 'text', 'Reserved Registrar']]],
            },
          ],
        }),
      ),
    });

    assert.equal(result.domain, 'example.com');
    assert.equal(result.creationDate.toISOString(), '2019-08-13T04:00:00.000Z');
    assert.equal(result.expirationDate.toISOString(), '2027-08-13T04:00:00.000Z');
    assert.equal(result.confidence, 'verified');
    assert.equal(result.registrar, 'Reserved Registrar');
    assert.equal(result.bootstrap, 'iana');
    assert.equal(result.rdapUrl, 'https://rdap.example/domain/example.com');
  });

  it('returns unknown confidence when RDAP has no expiration event', async () => {
    resetBootstrapCache();
    const result = await lookupDomain('noexpiry.com', {
      fetchImpl: bootstrapFetch(() => response({ ldhName: 'NOEXPIRY.COM', events: [] })),
    });
    assert.equal(result.expirationDate, null);
    assert.equal(result.creationDate, null);
    assert.equal(result.confidence, 'unknown');
  });

  it('rejects unsupported TLDs instead of calling a random service', async () => {
    resetBootstrapCache();
    await assert.rejects(
      () =>
        lookupDomain('example.unsupported', {
          fetchImpl: async (url) => {
            assert.match(String(url), /data\.iana\.org/);
            return response({ services: [[['com'], ['https://rdap.example/']]] });
          },
        }),
      (error) => error instanceof RdapError && error.code === 'UNSUPPORTED_TLD',
    );
  });

  it('maps rate limits, timeouts and invalid responses to explicit errors', async () => {
    resetBootstrapCache();
    await assert.rejects(
      () =>
        lookupDomain('example.com', {
          fetchImpl: bootstrapFetch(() => response({ error: 'rate limit' }, 429, { 'retry-after': '120' })),
        }),
      (error) => error.code === 'RDAP_RATE_LIMITED' && error.retryAfter === '120',
    );

    resetBootstrapCache();
    await assert.rejects(
      () =>
        lookupDomain('example.com', {
          fetchImpl: bootstrapFetch(() => {
            const error = new Error('aborted');
            error.name = 'AbortError';
            throw error;
          }),
        }),
      (error) => error.code === 'RDAP_TIMEOUT',
    );

    resetBootstrapCache();
    await assert.rejects(
      () =>
        lookupDomain('example.com', {
          fetchImpl: bootstrapFetch(() => response('<html>not json</html>', 200)),
        }),
      (error) => error.code === 'INVALID_RDAP_RESPONSE',
    );
  });
});
