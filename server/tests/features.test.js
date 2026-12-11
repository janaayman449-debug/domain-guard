require('./testEnv');
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

const {
  deriveSslStatus,
  buildMessage,
  checkCertificate,
  isBlockedAddress,
  validateResolvedAddresses,
} = require('../src/services/ssl.service');
const { applySslResult } = require('../src/services/ssl-monitoring.service');
const { sslNotification } = require('../src/services/notification.service');
const { assertSeedAllowed } = require('../src/scripts/seed');
const { normalizeWhatsAppNumber, isConfigured, sendWhatsAppAlert } = require('../src/services/whatsapp.service');
const { sendAlertEmail, isConfigured: isEmailConfigured } = require('../src/services/email.service');
const { parseCsv } = require('../src/services/import.service');
const { requestContext } = require('../src/services/audit.service');

const DAY = 24 * 60 * 60 * 1000;

describe('TLS certificate status', () => {
  it('reports expired certificates even when they expired within the current day', () => {
    const now = new Date('2026-11-26T12:00:00.000Z');
    assert.equal(
      deriveSslStatus(new Date(now.getTime() - 2 * 60 * 60 * 1000), { now }),
      'Expired',
    );
    assert.equal(
      deriveSslStatus(new Date(now.getTime() - 4 * DAY), { now }),
      'Expired',
    );
  });

  it('distinguishes trusted, untrusted and soon-to-expire certificates', () => {
    const now = new Date('2026-11-26T12:00:00.000Z');
    assert.equal(deriveSslStatus(new Date(now.getTime() + 10 * DAY), { now }), 'Expiring Soon');
    assert.equal(deriveSslStatus(new Date(now.getTime() + 120 * DAY), { now }), 'Valid');
    assert.equal(
      deriveSslStatus(new Date(now.getTime() + 120 * DAY), { authorized: false, now }),
      'Invalid',
    );
    assert.equal(deriveSslStatus(null, { now }), 'Unknown');
  });

  it('builds an honest expired message and returns Unreachable for invalid input', async () => {
    const message = buildMessage({
      status: 'Expired',
      validTo: new Date('2026-11-25T00:00:00.000Z'),
      daysRemaining: 0,
      authorizationError: '',
    });
    assert.match(message, /expired 1 day\(s\) ago/i);

    const result = await checkCertificate('');
    assert.equal(result.status, 'Unreachable');
    assert.equal(result.outcome, 'unreachable');
    assert.equal(result.validTo, null);
    assert.match(result.message, /valid domain/i);
  });

  it('blocks loopback, private, link-local and metadata addresses', () => {
    for (const address of [
      '127.0.0.1',
      '10.0.0.5',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '192.88.99.1',
      '198.51.100.1',
      '203.0.113.1',
      '224.0.0.1',
      '::1',
      'fe80::1',
      'fc00::1',
      'ff02::1',
      '::ffff:127.0.0.1',
    ]) {
      assert.equal(isBlockedAddress(address), true, `${address} must be blocked`);
    }
    for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
      assert.equal(isBlockedAddress(address), false, `${address} must be allowed`);
    }
  });

  it('blocks expanded, mapped, NAT64 and 6to4 IPv6 representations', () => {
    for (const address of [
      '0:0:0:0:0:0:0:1',
      '0:0:0:0:0:ffff:127.0.0.1',
      '0:0:0:0:0:ffff:7f00:1',
      '::ffff:10.0.0.1',
      '64:ff9b::7f00:1',
      '64:ff9b:1::a00:1',
      '2002:7f00:1::',
      '2002:0a00:0001::',
      'fe90::1',
      'fec0::1',
      'fd12:3456::1',
      '2001:db8::1',
      '2001::1',
      '2001:1::1',
      '2001:30::1',
      '3fff::1',
    ]) {
      assert.equal(isBlockedAddress(address), true, `${address} must be blocked`);
    }

    for (const address of [
      '8.8.4.4',
      '2606:4700:4700::1001',
      '2001:4860:4860::8888',
      '::ffff:8.8.8.8',
      '2002:0808:0808::',
    ]) {
      assert.equal(isBlockedAddress(address), false, `${address} must be allowed`);
    }
  });

  it('blocks IPv4-translated IPv6 addresses in dotted, compressed and expanded forms', () => {
    for (const address of [
      '::ffff:0:127.0.0.1',
      '::ffff:0:7f00:1',
      '::ffff:0:192.168.1.1',
      '::ffff:0:c0a8:101',
      '0000:0000:0000:0000:ffff:0000:7f00:0001',
      '0000:0000:0000:0000:ffff:0000:c0a8:0101',
    ]) {
      assert.equal(isBlockedAddress(address), true, `${address} must be blocked`);
    }
  });

  it('rejects a mixed DNS response instead of falling back to a public address', () => {
    assert.throws(
      () =>
        validateResolvedAddresses([
          { address: '8.8.8.8', family: 4 },
          { address: '10.0.0.7', family: 4 },
        ]),
      (error) => error.code === 'SSL_BLOCKED_ADDRESS',
    );
    assert.throws(
      () =>
        validateResolvedAddresses([
          { address: '2606:4700:4700::1111', family: 6 },
          { address: '::ffff:192.168.1.1', family: 6 },
        ]),
      (error) => error.code === 'SSL_BLOCKED_ADDRESS',
    );
    assert.throws(
      () =>
        validateResolvedAddresses([
          { address: '2606:4700:4700::1111', family: 6 },
          { address: '::ffff:0:127.0.0.1', family: 6 },
        ]),
      (error) => error.code === 'SSL_BLOCKED_ADDRESS',
    );
    assert.deepEqual(
      validateResolvedAddresses([
        { address: '8.8.8.8', family: 4 },
        { address: '2606:4700:4700::1111', family: 6 },
      ]).map((entry) => entry.address),
      ['8.8.8.8', '2606:4700:4700::1111'],
    );
  });

  it('refuses a literal private IP before opening a TLS connection', async () => {
    const result = await checkCertificate('127.0.0.1');
    assert.equal(result.status, 'Unreachable');
    assert.equal(result.errorCode, 'SSL_BLOCKED_ADDRESS');
  });

  it('reads real certificate dates from a handshake without treating a valid cert as safety', async () => {
    const future = new Date(Date.now() + 120 * DAY);
    const peer = {
      valid_from: '2026-01-01T00:00:00.000Z',
      valid_to: future.toISOString(),
      issuer: { O: 'Example CA' },
      subject: { CN: 'example.com' },
      fingerprint256: 'AA:BB:CC',
    };
    const fakeSocket = (cert, { authorized = true, authorizationError = '' } = {}) => {
      const socket = new EventEmitter();
      socket.setTimeout = () => {};
      socket.destroy = () => {};
      socket.getPeerCertificate = () => cert;
      socket.getCipher = () => ({ name: 'TLS_AES_256_GCM_SHA384' });
      socket.getProtocol = () => 'TLSv1.3';
      socket.authorized = authorized;
      socket.authorizationError = authorizationError;
      process.nextTick(() => socket.emit('secureConnect'));
      return socket;
    };

    const valid = await checkCertificate('example.com', {
      connectImpl: () => fakeSocket(peer),
      timeoutMs: 2000,
    });
    assert.equal(valid.status, 'Valid');
    assert.equal(valid.issuer, 'Example CA');
    assert.ok(valid.daysRemaining > 30);

    const expired = await checkCertificate('example.com', {
      connectImpl: () => fakeSocket({ ...peer, valid_to: new Date(Date.now() - DAY).toISOString() }),
      timeoutMs: 2000,
    });
    assert.equal(expired.status, 'Expired');
    assert.match(expired.message, /expired/i);

    const untrusted = await checkCertificate('example.com', {
      connectImpl: () =>
        fakeSocket(peer, { authorized: false, authorizationError: 'self signed certificate' }),
      timeoutMs: 2000,
    });
    assert.equal(untrusted.status, 'Invalid');
  });
});

describe('TLS expiry and unreachable notification state', () => {
  function certificateResult(status, overrides = {}) {
    return {
      status,
      outcome: status.toLowerCase().replace(/\s+/g, '_'),
      validFrom: new Date('2026-01-01T00:00:00.000Z'),
      validTo: new Date('2027-01-01T00:00:00.000Z'),
      daysRemaining: 30,
      issuer: 'Example CA',
      subject: 'example.com',
      fingerprintSha256: 'AA:BB:CC',
      protocol: 'TLSv1.3',
      authorized: true,
      authorizationError: '',
      errorCode: '',
      message: 'TLS certificate is valid and trusted.',
      ...overrides,
    };
  }

  function unreachableResult(message = 'TLS connection timed out.') {
    return certificateResult('Unreachable', {
      outcome: 'unreachable',
      validFrom: null,
      validTo: null,
      daysRemaining: null,
      issuer: '',
      subject: '',
      fingerprintSha256: '',
      protocol: '',
      authorized: false,
      errorCode: 'SSL_TIMEOUT',
      message,
    });
  }

  function domainFixture() {
    return {
      _id: 'domain-fixture',
      workspaceId: 'workspace-fixture',
      name: 'example.com',
      sslStatus: 'Valid',
      sslExpirationDate: new Date('2027-01-01T00:00:00.000Z'),
      sslUnreachableSince: null,
    };
  }

  it('clears a stale expiry after a valid certificate becomes unreachable', () => {
    const domain = domainFixture();
    const checkedAt = new Date('2026-12-01T00:00:00.000Z');
    applySslResult(domain, unreachableResult(), checkedAt);

    assert.equal(domain.sslStatus, 'Unreachable');
    assert.equal(domain.sslExpirationDate, null);
    assert.equal(domain.sslUnreachableSince.toISOString(), checkedAt.toISOString());
    assert.equal(domain.sslIssuer, '');

    const notification = sslNotification(domain, unreachableResult());
    assert.equal(notification.type, 'ssl_unreachable');
    assert.ok(notification.message.includes('could not complete a TLS handshake'));
    assert.ok(!notification.message.includes('2027-01-01'));
  });

  it('keeps one unreachable incident key across repeated checks and recovery starts fresh', () => {
    const domain = domainFixture();
    const firstCheck = new Date('2026-12-01T00:00:00.000Z');
    const secondCheck = new Date('2026-12-01T12:00:00.000Z');
    const recoveryCheck = new Date('2026-12-02T00:00:00.000Z');

    applySslResult(domain, unreachableResult(), firstCheck);
    const first = sslNotification(domain, unreachableResult());
    applySslResult(domain, unreachableResult('TLS connection timed out again.'), secondCheck);
    const second = sslNotification(domain, unreachableResult('TLS connection timed out again.'));

    assert.equal(domain.sslUnreachableSince.toISOString(), firstCheck.toISOString());
    assert.equal(first.uniqueKey, second.uniqueKey);

    const legacyDomain = domainFixture();
    legacyDomain.sslStatus = 'Unreachable';
    legacyDomain.sslExpirationDate = null;
    assert.equal(
      sslNotification(legacyDomain).uniqueKey,
      sslNotification(legacyDomain).uniqueKey,
      'a legacy unreachable domain without an incident marker must not create a new key on every call',
    );

    const recovery = certificateResult('Expiring Soon', {
      validTo: new Date(Date.now() + 10 * DAY),
      daysRemaining: 10,
      message: 'TLS certificate expires in 10 day(s).',
    });
    applySslResult(domain, recovery, recoveryCheck);

    assert.equal(domain.sslStatus, 'Expiring Soon');
    assert.equal(domain.sslExpirationDate.toISOString(), recovery.validTo.toISOString());
    assert.equal(domain.sslUnreachableSince, null);
    assert.equal(sslNotification(domain, recovery).type, 'ssl_30d');

    const laterOutage = new Date('2026-12-03T00:00:00.000Z');
    applySslResult(domain, unreachableResult(), laterOutage);
    const newIncident = sslNotification(domain, unreachableResult());
    assert.notEqual(first.uniqueKey, newIncident.uniqueKey);
    assert.equal(domain.sslUnreachableSince.toISOString(), laterOutage.toISOString());
  });

  it('preserves expired and 7-day/30-day certificate notification thresholds', () => {
    const expiredDomain = domainFixture();
    expiredDomain.sslStatus = 'Expired';
    expiredDomain.sslExpirationDate = new Date(Date.now() - 2 * DAY);
    const expired = sslNotification(expiredDomain, {
      status: 'Expired',
      validTo: expiredDomain.sslExpirationDate,
      message: 'Certificate expired.',
    });
    assert.equal(expired.type, 'ssl_expired');

    const sevenDayDomain = domainFixture();
    sevenDayDomain.sslStatus = 'Expiring Soon';
    sevenDayDomain.sslExpirationDate = new Date(Date.now() + 5 * DAY);
    assert.equal(sslNotification(sevenDayDomain).type, 'ssl_7d');

    const thirtyDayDomain = domainFixture();
    thirtyDayDomain.sslStatus = 'Expiring Soon';
    thirtyDayDomain.sslExpirationDate = new Date(Date.now() + 20 * DAY);
    assert.equal(sslNotification(thirtyDayDomain).type, 'ssl_30d');
  });
});

describe('seed script production guard', () => {
  it('refuses ordinary seed and reset execution in production', () => {
    assert.throws(
      () => assertSeedAllowed({ nodeEnv: 'production' }),
      /Refusing to run the seed script in production/,
    );
    assert.throws(
      () => assertSeedAllowed({ nodeEnv: 'production', reset: true }),
      /Refusing to run the reset script in production/,
    );
  });

  it('keeps local development seeding available', () => {
    assert.doesNotThrow(() => assertSeedAllowed({ nodeEnv: 'development' }));
    assert.doesNotThrow(() => assertSeedAllowed({ nodeEnv: 'test' }));
  });
});

describe('WhatsApp and email delivery configuration', () => {
  it('normalizes international WhatsApp recipients and rejects local-only values', () => {
    assert.equal(normalizeWhatsAppNumber('+20 123 456 7890'), '201234567890');
    assert.equal(normalizeWhatsAppNumber('(1) 415-555-0142'), '14155550142');
    assert.equal(normalizeWhatsAppNumber('0123456789'), '');
    assert.equal(normalizeWhatsAppNumber(''), '');
    assert.equal(normalizeWhatsAppNumber('not-a-number'), '');
    assert.equal(normalizeWhatsAppNumber('+1234567890123456'), '');
  });

  it('returns not_configured instead of simulating delivery without credentials', async () => {
    assert.equal(isConfigured(), false);
    const whatsapp = await sendWhatsAppAlert({
      to: '+201234567890',
      workspaceName: 'Test Workspace',
      title: 'Test alert',
      domainName: 'example.com',
      message: 'Test message',
    });
    assert.equal(whatsapp.status, 'not_configured');
    assert.match(whatsapp.error, /not configured/i);
    assert.equal(whatsapp.messageId, '');

    const email = await sendAlertEmail({
      to: ['owner@test.local'],
      subject: 'Test',
      text: 'Test',
      html: '<p>Test</p>',
    });
    assert.equal(email.status, 'not_configured');
    assert.match(email.error, /SMTP is not configured/i);
  });
});

describe('SMTP email delivery with a mocked transport', () => {
  const config = require('../src/config/env');
  const nodemailer = require('nodemailer');
  const originalCreateTransport = nodemailer.createTransport;
  const originalEmailConfig = { ...config.email };
  let sent = [];
  let transportOptions = null;
  let sendMailImpl = async () => ({ messageId: 'mock-message-id' });

  before(() => {
    Object.assign(config.email, {
      host: 'smtp.gmail.com',
      port: 465,
      secure: true,
      user: 'alerts@example.test',
      pass: 'mock-app-password',
      from: 'DomainGuard <alerts@example.test>',
      replyTo: 'support@example.test',
    });
    nodemailer.createTransport = (options) => {
      transportOptions = options;
      return {
        sendMail: (message) => {
          sent.push(message);
          return sendMailImpl(message);
        },
      };
    };
  });

  after(() => {
    nodemailer.createTransport = originalCreateTransport;
    Object.assign(config.email, originalEmailConfig);
  });

  it('sends through the configured Gmail SMTP transport', async () => {
    sent = [];
    sendMailImpl = async () => ({ messageId: 'mock-message-id' });
    assert.equal(isEmailConfigured(), true);

    const result = await sendAlertEmail({
      to: ['owner@test.local', 'staff@test.local'],
      subject: 'Domain expires within 7 days - example.com',
      text: 'Plain body',
      html: '<p>HTML body</p>',
    });

    assert.equal(result.status, 'sent');
    assert.equal(result.messageId, 'mock-message-id');
    assert.equal(transportOptions.host, 'smtp.gmail.com');
    assert.equal(transportOptions.port, 465);
    assert.equal(transportOptions.secure, true);
    assert.deepEqual(transportOptions.auth, {
      user: 'alerts@example.test',
      pass: 'mock-app-password',
    });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].from, config.email.from);
    assert.equal(sent[0].to, 'owner@test.local, staff@test.local');
    assert.equal(sent[0].replyTo, 'support@example.test');
    assert.equal(sent[0].subject, 'Domain expires within 7 days - example.com');
    assert.equal(sent[0].text, 'Plain body');
    assert.equal(sent[0].html, '<p>HTML body</p>');
  });

  it('returns a failed status instead of throwing when the transport rejects', async () => {
    sent = [];
    sendMailImpl = async () => {
      throw new Error('SMTP connection refused');
    };

    const result = await sendAlertEmail({
      to: ['owner@test.local'],
      subject: 'Test',
      text: 'Test',
      html: '<p>Test</p>',
    });

    assert.equal(result.status, 'failed');
    assert.equal(result.error, 'SMTP connection refused');
    assert.equal(sent.length, 1);
  });

  it('refuses incomplete credentials without attempting a send', async () => {
    sent = [];
    config.email.pass = '';
    try {
      assert.equal(isEmailConfigured(), false);
      const result = await sendAlertEmail({
        to: ['owner@test.local'],
        subject: 'Test',
        text: 'Test',
        html: '<p>Test</p>',
      });
      assert.equal(result.status, 'not_configured');
      assert.match(result.error, /SMTP_PASS/);
      assert.equal(sent.length, 0);
    } finally {
      config.email.pass = originalEmailConfig.pass;
    }
  });
});

describe('CSV import parsing', () => {
  it('parses BOM, CRLF, quoted commas, escaped quotes and header aliases', () => {
    const csv = [
      '\uFEFFdomain,client name,company,email,registrar,expiry,renewal status,notes',
      'example.com,"Lovelace, Ada",Analytical Engines,ada@example.com,Example Registrar,2027-12-31,Upcoming,"First, quoted note"',
      'example.org,"Ada ""The Countess"" Lovelace",Analytical Engines,ada@example.com,Example Registrar,2028-01-31,Upcoming,',
    ].join('\r\n');

    const rows = parseCsv(csv);
    assert.equal(rows.length, 2);
    assert.equal(rows[0].name, 'example.com');
    assert.equal(rows[0].clientName, 'Lovelace, Ada');
    assert.equal(rows[0].clientCompany, 'Analytical Engines');
    assert.equal(rows[0].clientEmail, 'ada@example.com');
    assert.equal(rows[0].expirationDate, '2027-12-31');
    assert.equal(rows[0].renewalStatus, 'Upcoming');
    assert.equal(rows[0].renewalNotes, 'First, quoted note');
    assert.equal(rows[1].clientName, 'Ada "The Countess" Lovelace');
  });

  it('ignores unknown headers and blank trailing lines', () => {
    const rows = parseCsv('domain,unknown\nexample.com,x\n\n');
    assert.equal(rows.length, 1);
    assert.equal(rows[0].name, 'example.com');
    assert.equal(rows[0].unknown, undefined);
  });
});

describe('Audit request context', () => {
  it('captures a bounded IP and user agent without throwing on partial requests', () => {
    const context = requestContext({
      ip: '203.0.113.5',
      get: (name) => (name === 'user-agent' ? 'DomainGuard Test Agent' : ''),
    });
    assert.equal(context.ip, '203.0.113.5');
    assert.equal(context.userAgent, 'DomainGuard Test Agent');

    const empty = requestContext(null);
    assert.equal(empty.ip, '');
    assert.equal(empty.userAgent, '');
  });
});

describe('Scheduled notification job isolation', () => {
  function loadJobWith(stubs) {
    const servicePath = require.resolve('../src/services/notification.service');
    const jobPath = require.resolve('../src/jobs/notification.job');
    const originalService = require.cache[servicePath];
    delete require.cache[jobPath];
    require.cache[servicePath] = {
      id: servicePath,
      filename: servicePath,
      loaded: true,
      children: [],
      paths: [],
      exports: stubs,
    };
    const job = require(jobPath);
    const restore = () => {
      delete require.cache[jobPath];
      if (originalService) require.cache[servicePath] = originalService;
      else delete require.cache[servicePath];
    };
    return { job, restore };
  }

  it('keeps the successful sweep when only one generator fails', async () => {
    const { job, restore } = loadJobWith({
      generateExpiryNotifications: async () => ({ scanned: 5, created: 2 }),
      generateSslNotifications: async () => {
        throw new Error('ssl sweep exploded');
      },
    });
    try {
      const result = await job.runNotificationJob();
      assert.deepEqual(result.expiry, { scanned: 5, created: 2 });
      assert.deepEqual(result.ssl, { scanned: 0, created: 0 });
      assert.equal(result.created, 2);
      assert.equal(result.errors.length, 1);
      assert.match(result.errors[0], /ssl sweep exploded/);
    } finally {
      restore();
    }
  });

  it('fails only when both generators reject', async () => {
    const { job, restore } = loadJobWith({
      generateExpiryNotifications: async () => {
        throw new Error('expiry boom');
      },
      generateSslNotifications: async () => {
        throw new Error('ssl boom');
      },
    });
    try {
      await assert.rejects(job.runNotificationJob(), /expiry boom/);
      const { state } = require('../src/jobs/jobState');
      assert.match(state.notifications.lastError, /expiry boom/);
    } finally {
      restore();
    }
  });
});
