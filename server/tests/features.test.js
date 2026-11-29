require('./testEnv');
const { describe, it } = require('node:test');
const assert = require('node:assert/strict');

const { deriveSslStatus, buildMessage, checkCertificate } = require('../src/services/ssl.service');
const { normalizeWhatsAppNumber, isConfigured, sendWhatsAppAlert } = require('../src/services/whatsapp.service');
const { sendAlertEmail } = require('../src/services/email.service');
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
