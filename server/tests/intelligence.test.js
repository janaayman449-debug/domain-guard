require('./testEnv');
process.env.INTELLIGENCE_TLS_ENABLED = 'false';
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { connectDB, disconnectDB } = require('../src/config/db');
const { resetBootstrapCache } = require('../src/services/rdap.service');
const detection = require('../src/services/intelligence/detection.service');
const { verifyRdap, clearCache: clearRdapCache } = require('../src/services/intelligence/rdap-verification.service');
const { assessRisk } = require('../src/services/intelligence/risk.service');
const { setProviders, resetProviders } = require('../src/services/intelligence/providers');
const scanService = require('../src/services/intelligence/scan.service');

let mongo;
let app;
let ownerToken;
let secondToken;
let superToken;
let staffToken;
let secondStaffToken;
let workspace1;
let workspace2;
let scanId;
let candidateId;
let registeredHosts = new Set();
let failHosts = new Set();
let rateLimitedHosts = new Set();
let mockDelayMs = 0;

function findSystemMongoBinary() {
  const root = path.resolve(__dirname, '../.mongo/dist');
  if (!fs.existsSync(root)) return undefined;
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === 'mongod.exe' || entry.name === 'mongod') return full;
    }
  }
  return undefined;
}

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

async function mockFetch(url) {
  if (mockDelayMs) await new Promise((resolve) => setTimeout(resolve, mockDelayMs));
  if (String(url).includes('data.iana.org')) {
    return jsonResponse({
      services: [
        [['com', 'org', 'net'], ['https://rdap.example/']],
      ],
    });
  }
  const match = String(url).match(/\/domain\/(.+)$/);
  const host = decodeURIComponent(match?.[1] || '').toLowerCase();
  if (rateLimitedHosts.has(host)) {
    return jsonResponse(
      { errorCode: 429, title: 'Rate limited' },
      429,
      { 'retry-after': '60' },
    );
  }
  if (failHosts.has(host)) {
    return jsonResponse({ errorCode: 500, title: 'Upstream failure' }, 500);
  }
  if (registeredHosts.has(host)) {
    return jsonResponse({
      ldhName: host.toUpperCase(),
      status: ['active'],
      events: [
        { eventAction: 'registration', eventDate: '2018-01-15T00:00:00Z' },
        { eventAction: 'expiration', eventDate: '2027-08-13T04:00:00Z' },
      ],
      entities: [
        {
          roles: ['registrar'],
          vcardArray: ['vcard', [['fn', {}, 'text', 'Example Registrar']]],
        },
      ],
    });
  }
  return jsonResponse({ errorCode: 404, title: 'Not Found' }, 404);
}

async function waitForScan(id, timeoutMs = 8000) {
  const started = Date.now();
  let latest;
  while (Date.now() - started < timeoutMs) {
    latest = await scanService.getScan(workspace1.id, id);
    if (['completed', 'partial', 'failed'].includes(latest.status)) return latest;
    await new Promise((resolve) => setTimeout(resolve, 60));
  }
  throw new Error(`Scan ${id} did not finish in ${timeoutMs}ms`);
}

async function waitForPublicScan(id, timeoutMs = 8000) {
  const started = Date.now();
  let latest;
  while (Date.now() - started < timeoutMs) {
    const response = await request(app).get(`/api/public/intelligence/scans/${id}`);
    assert.equal(response.status, 200);
    latest = response.body.data;
    if (['completed', 'partial', 'failed'].includes(latest.scan.status)) return latest;
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  throw new Error(`Public scan ${id} did not finish in ${timeoutMs}ms`);
}

before(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { systemBinary: findSystemMongoBinary() },
    instance: { dbName: 'domainguard_intelligence_test' },
  });
  await connectDB(mongo.getUri('domainguard_intelligence_test'));
  app = require('../src/app');
  setProviders({ fetchImpl: mockFetch, tlsEnabled: false });

  const User = require('../src/models/User');
  const Workspace = require('../src/models/Workspace');
  await User.create({
    name: 'Intelligence Super Admin',
    email: 'intel-super@test.local',
    password: 'SuperTest123!',
    role: 'super_admin',
    status: 'Active',
  });
  const superLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'intel-super@test.local', password: 'SuperTest123!' });
  assert.equal(superLogin.status, 200);
  superToken = superLogin.body.data.token;

  const first = await request(app).post('/api/auth/register').send({
    name: 'Intelligence Owner One',
    email: 'intel-owner1@test.local',
    password: 'OwnerPass123!',
    workspaceName: 'Intelligence Workspace One',
  });
  assert.equal(first.status, 201);
  ownerToken = first.body.data.token;
  workspace1 = first.body.data.workspace;

  const second = await request(app).post('/api/auth/register').send({
    name: 'Intelligence Owner Two',
    email: 'intel-owner2@test.local',
    password: 'OwnerPass123!',
    workspaceName: 'Intelligence Workspace Two',
  });
  assert.equal(second.status, 201);
  secondToken = second.body.data.token;
  workspace2 = second.body.data.workspace;

  await Workspace.updateMany(
    { _id: { $in: [workspace1.id, workspace2.id] } },
    { $set: { emailNotificationsEnabled: false, whatsappNotificationsEnabled: false } },
  );

  await User.create([
    {
      name: 'Intelligence Staff One',
      email: 'intel-staff1@test.local',
      password: 'StaffPass123!',
      role: 'staff',
      workspaceId: workspace1.id,
      status: 'Active',
    },
    {
      name: 'Intelligence Staff Two',
      email: 'intel-staff2@test.local',
      password: 'StaffPass123!',
      role: 'staff',
      workspaceId: workspace2.id,
      status: 'Active',
    },
  ]);
  const staffLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'intel-staff1@test.local', password: 'StaffPass123!' });
  assert.equal(staffLogin.status, 200);
  staffToken = staffLogin.body.data.token;
  const secondStaffLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'intel-staff2@test.local', password: 'StaffPass123!' });
  assert.equal(secondStaffLogin.status, 200);
  secondStaffToken = secondStaffLogin.body.data.token;
});

after(async () => {
  resetProviders();
  clearRdapCache();
  resetBootstrapCache();
  await disconnectDB();
  if (mongo) await mongo.stop();
});

describe('domain intelligence detection and risk', () => {
  it('normalizes IDN input and rejects IP addresses', () => {
    const normalized = detection.normalizeDomain('https://Bücher.example/');
    assert.equal(normalized.ascii, 'xn--bcher-kva.example');
    assert.equal(normalized.unicode, 'bücher.example');
    assert.throws(() => detection.normalizeDomain('192.168.1.1'), /IP addresses/);
    assert.throws(() => detection.normalizeDomain('not a domain'), /valid domain/);
  });

  it('generates bounded, de-duplicated candidates with multiple techniques', () => {
    const result = detection.generateCandidates('google.com', { maxCandidates: 40 });
    assert.ok(result.candidates.length > 8);
    assert.ok(result.candidates.length <= 40);
    assert.equal(new Set(result.candidates.map((item) => item.domain)).size, result.candidates.length);
    assert.ok(result.candidates.some((item) => item.techniques.includes('substitution')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('homoglyph')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('omission')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('addition')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('transposition')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('tld-variation')));
    assert.ok(result.candidates.some((item) => item.techniques.includes('keyword')));
    assert.ok(result.candidates.every((item) => item.domain !== 'google.com'));
    assert.ok(result.candidates.every((item) => item.detectionReasons.length > 0));
  });

  it('does not make registration alone a High risk finding', () => {
    const medium = assessRisk({
      similarityScore: 100,
      techniques: ['tld-variation'],
      registrationStatus: 'Registered',
      tls: { status: 'Valid' },
    });
    assert.notEqual(medium.level, 'High');
    assert.equal(medium.classification, 'Registered');

    const homoglyph = assessRisk({
      similarityScore: 90,
      techniques: ['homoglyph'],
      registrationStatus: 'Registered',
      tls: { status: 'Valid' },
    });
    assert.equal(homoglyph.level, 'High');
    assert.equal(homoglyph.classification, 'Suspicious');
  });

  it('keeps lookup failure and rate limiting as Unknown evidence', () => {
    const failed = assessRisk({
      similarityScore: 40,
      techniques: [],
      registrationStatus: 'Lookup Failed',
      tls: { status: 'Unknown' },
    });
    assert.equal(failed.level, 'Unknown');
    assert.notEqual(failed.classification, 'Unregistered');

    const rateLimited = assessRisk({
      similarityScore: 40,
      techniques: [],
      registrationStatus: 'Rate Limited',
      tls: { status: 'Unknown' },
    });
    assert.notEqual(rateLimited.classification, 'Unregistered');
  });

  it('maps definitive RDAP not-found separately from lookup failures', async () => {
    clearRdapCache();
    resetBootstrapCache();
    registeredHosts = new Set(['known.com']);
    failHosts = new Set();
    const registered = await verifyRdap('known.com', { fetchImpl: mockFetch });
    assert.equal(registered.registrationStatus, 'Registered');
    assert.ok(registered.expirationDate);

    const missing = await verifyRdap('missing.com', { fetchImpl: mockFetch });
    assert.equal(missing.registrationStatus, 'Unregistered');
    assert.equal(missing.expirationDate, null);

    const unsupported = await verifyRdap('missing.zz', { fetchImpl: mockFetch });
    assert.equal(unsupported.registrationStatus, 'Unsupported TLD');
    assert.equal(unsupported.expirationDate, null);

    rateLimitedHosts = new Set(['rate.com']);
    clearRdapCache();
    const limited = await verifyRdap('rate.com', { fetchImpl: mockFetch });
    assert.equal(limited.registrationStatus, 'Rate Limited');
    assert.equal(limited.expirationDate, null);
    assert.match(limited.message, /rate-limited/i);

    failHosts = new Set(['fail.com']);
    clearRdapCache();
    const failedNow = await verifyRdap('fail.com', { fetchImpl: mockFetch, timeoutMs: 1000 });
    assert.equal(failedNow.registrationStatus, 'Lookup Failed');
    assert.equal(failedNow.expirationDate, null);
    assert.match(failedNow.message, /not marked as unregistered/i);
  });
});

describe('domain intelligence API', () => {
  it('returns the existing scan for duplicate running requests', async () => {
    const User = require('../src/models/User');
    const owner = await User.findOne({ email: 'intel-owner1@test.local' }).lean();
    assert.ok(owner);
    mockDelayMs = 200;
    registeredHosts = new Set(['duplicate-protection.com']);
    failHosts = new Set();
    rateLimitedHosts = new Set();

    const first = await scanService.createScan(workspace1.id, owner._id, {
      domain: 'duplicate-protection.com',
      maxCandidates: 4,
      includeTls: false,
    });
    const second = await scanService.createScan(workspace1.id, owner._id, {
      domain: 'duplicate-protection.com',
      maxCandidates: 4,
      includeTls: false,
    });

    assert.equal(first.duplicate, false);
    assert.equal(second.duplicate, true);
    assert.equal(second.scan.id, first.scan.id);
    await waitForScan(first.scan.id);
    mockDelayMs = 0;
  });

  it('starts a scan, protects duplicate scans, and persists evidence', async () => {
    registeredHosts = new Set(['example.com']);
    failHosts = new Set();
    mockDelayMs = 20;
    const generated = detection.generateCandidates('example.com', { maxCandidates: 8 }).candidates;
    const registeredCandidate =
      generated.find(
        (item) => item.techniques.length === 1 && item.techniques[0] === 'substitution',
      ) || generated[0];
    registeredHosts.add(registeredCandidate.domain);

    const start = await request(app)
      .post('/api/intelligence/scan')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ domain: 'example.com', maxCandidates: 8, includeTls: false });
    assert.equal(start.status, 202);
    assert.equal(start.body.data.scan.domain, 'example.com');
    assert.equal(start.body.data.scan.status, 'queued');
    scanId = start.body.data.scan.id;

    const duplicate = await request(app)
      .post('/api/intelligence/scan')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ domain: 'example.com', maxCandidates: 8, includeTls: false });
    assert.ok([200, 202].includes(duplicate.status));
    if (duplicate.status === 200) assert.equal(duplicate.body.data.duplicate, true);

    const scan = await waitForScan(scanId);
    mockDelayMs = 0;
    assert.ok(['completed', 'partial'].includes(scan.status));
    assert.equal(scan.counts.candidates, 8);
    assert.equal(scan.original.registrationStatus, 'Registered');
    assert.ok(scan.original.expirationDate);

    const candidates = await request(app)
      .get(`/api/intelligence/scans/${scanId}/candidates?limit=50`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(candidates.status, 200);
    assert.equal(candidates.body.data.candidates.length, 8);
    const registered = candidates.body.data.candidates.find(
      (item) => item.domain === registeredCandidate.domain,
    );
    assert.ok(registered);
    assert.equal(registered.registrationStatus, 'Registered');
    assert.ok(registered.creationDate);
    if (registeredCandidate.techniques.length === 1 && registeredCandidate.techniques[0] === 'substitution') {
      assert.notEqual(registered.risk.level, 'High');
    }
    candidateId = registered.id;

    const detail = await request(app)
      .get(`/api/intelligence/candidates/${candidateId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.candidate.id, candidateId);

    const filtered = await request(app)
      .get(`/api/intelligence/scans/${scanId}/candidates?filter=registered`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(filtered.status, 200);
    assert.ok(filtered.body.data.candidates.length >= 1);

    const history = await request(app)
      .get('/api/intelligence/scans?limit=5')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(history.status, 200);
    assert.ok(history.body.data.scans.some((item) => item.id === scanId));
  });

  it('isolates scans by workspace and validates input', async () => {
    const otherWorkspace = await request(app)
      .get(`/api/intelligence/scans/${scanId}`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(otherWorkspace.status, 404);

    const otherCandidates = await request(app)
      .get(`/api/intelligence/scans/${scanId}/candidates`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(otherCandidates.status, 404);

    const invalid = await request(app)
      .post('/api/intelligence/scan')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ domain: '192.168.1.1' });
    assert.equal(invalid.status, 422);

    const noAuth = await request(app).get('/api/intelligence/scans');
    assert.equal(noAuth.status, 401);
  });

  it('scopes staff to their workspace and denies admin intelligence access', async () => {
    const own = await request(app)
      .get(`/api/intelligence/scans/${scanId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(own.status, 200);

    const foreign = await request(app)
      .get(`/api/intelligence/scans/${scanId}`)
      .set('Authorization', `Bearer ${secondStaffToken}`);
    assert.equal(foreign.status, 404);

    const admin = await request(app)
      .get('/api/admin/intelligence/scans')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(admin.status, 403);
  });

  it('preserves partial results when one RDAP lookup fails', async () => {
    registeredHosts = new Set(['partialtest.com']);
    failHosts = new Set();
    mockDelayMs = 0;
    const generated = detection.generateCandidates('partialtest.com', { maxCandidates: 6 }).candidates;
    failHosts.add(generated[0].domain);
    const start = await request(app)
      .post('/api/intelligence/scan')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ domain: 'partialtest.com', maxCandidates: 6, includeTls: false });
    assert.equal(start.status, 202);
    const scan = await waitForScan(start.body.data.scan.id);
    assert.equal(scan.status, 'partial');
    const candidates = await scanService.listCandidates(workspace1.id, scan._id, { limit: 20 });
    const failed = candidates.candidates.find((item) => item.domain === generated[0].domain);
    assert.equal(failed.registrationStatus, 'Lookup Failed');
    assert.notEqual(failed.registrationStatus, 'Unregistered');
    assert.match(failed.rdap.message, /not marked as unregistered/i);
  });

  it('allows super admins to read platform scans only through admin routes', async () => {
    const admin = await request(app)
      .get(`/api/admin/intelligence/scans?workspaceId=${workspace1.id}`)
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(admin.status, 200);
    assert.ok(admin.body.data.scans.length >= 1);

    const forbidden = await request(app)
      .get(`/api/admin/intelligence/scans?workspaceId=${workspace1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(forbidden.status, 403);
  });

  it('exposes candidate evidence to super admins through the admin route only', async () => {
    const list = await request(app)
      .get(`/api/admin/intelligence/scans/${scanId}/candidates?limit=50`)
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(list.status, 200);
    assert.ok(list.body.data.candidates.length >= 1);
    const sample = list.body.data.candidates[0];
    assert.ok(sample.risk);
    assert.ok(sample.rdap);
    assert.ok(sample.tls);

    const filtered = await request(app)
      .get(`/api/admin/intelligence/scans/${scanId}/candidates?filter=registered`)
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(filtered.status, 200);
    assert.ok(
      filtered.body.data.candidates.every((item) => item.registrationStatus === 'Registered'),
    );

    const forbidden = await request(app)
      .get(`/api/admin/intelligence/scans/${scanId}/candidates`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(forbidden.status, 403);
  });
});

describe('public domain tools', () => {
  it('serves anonymous RDAP registration facts without authentication', async () => {
    registeredHosts = new Set(['publiclookup-test.com']);
    failHosts = new Set();
    rateLimitedHosts = new Set();
    mockDelayMs = 0;

    const response = await request(app).get(
      '/api/public/domain-lookup?domain=publiclookup-test.com',
    );
    assert.equal(response.status, 200);
    const lookup = response.body.data.lookup;
    assert.equal(lookup.domain, 'publiclookup-test.com');
    assert.equal(lookup.registrationStatus, 'Registered');
    assert.equal(lookup.verified, true);
    assert.equal(lookup.registrar, 'Example Registrar');
    assert.ok(lookup.creationDate);
    assert.ok(lookup.expirationDate);
    assert.deepEqual(lookup.domainStatuses, ['active']);
    assert.match(lookup.verificationStatus, /Verified/);
    assert.equal(lookup.source, 'RDAP');
  });

  it('reports unregistered domains honestly and rejects invalid input', async () => {
    registeredHosts = new Set();
    failHosts = new Set();
    rateLimitedHosts = new Set();

    const unregistered = await request(app).get(
      '/api/public/domain-lookup?domain=absent-public-test.com',
    );
    assert.equal(unregistered.status, 200);
    const lookup = unregistered.body.data.lookup;
    assert.equal(lookup.registrationStatus, 'Unregistered');
    assert.equal(lookup.verified, false);
    assert.equal(lookup.expirationDate, null);
    assert.match(lookup.verificationStatus, /Not registered/);

    const invalid = await request(app).get('/api/public/domain-lookup?domain=192.168.1.1');
    assert.equal(invalid.status, 422);

    const missing = await request(app).get('/api/public/domain-lookup');
    assert.equal(missing.status, 422);
  });

  it('runs an ephemeral public lookalike scan without persisting workspace data', async () => {
    const IntelligenceScan = require('../src/models/IntelligenceScan');
    const before = await IntelligenceScan.countDocuments({});
    registeredHosts = new Set(['publicscan-test.com']);
    failHosts = new Set();
    rateLimitedHosts = new Set();
    mockDelayMs = 0;
    const generated = detection.generateCandidates('publicscan-test.com', {
      maxCandidates: 5,
    }).candidates;
    registeredHosts.add(generated[0].domain);

    const start = await request(app).post('/api/public/intelligence/scan').send({
      domain: 'publicscan-test.com',
      maxCandidates: 5,
      includeTls: false,
    });
    assert.equal(start.status, 202);
    assert.equal(start.body.data.scan.workspaceId, '');
    assert.ok(['queued', 'running'].includes(start.body.data.scan.status));
    const jobId = start.body.data.scan.id;
    assert.ok(jobId);

    const latest = await waitForPublicScan(jobId);
    assert.ok(['completed', 'partial'].includes(latest.scan.status));
    assert.equal(latest.candidates.length, 5);
    assert.equal(latest.scan.counts.candidates, 5);

    const sample = latest.candidates.find((item) => item.domain === generated[0].domain);
    assert.ok(sample);
    assert.equal(sample.registrationStatus, 'Registered');
    assert.ok(sample.rdap);
    assert.ok(sample.tls);
    assert.ok(sample.risk);
    assert.ok(sample.detectionReasons.length);

    const after = await IntelligenceScan.countDocuments({});
    assert.equal(after, before, 'public scans must not create workspace scan records');

    const tenantView = await request(app)
      .get(`/api/intelligence/scans/${jobId}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(tenantView.status, 422, 'public job ids are not workspace scan ids');
  });

  it('validates public scan input and unknown scan ids', async () => {
    const invalid = await request(app)
      .post('/api/public/intelligence/scan')
      .send({ domain: 'http://10.0.0.1' });
    assert.equal(invalid.status, 422);

    const badId = await request(app).get('/api/public/intelligence/scans/not-a-uuid');
    assert.equal(badId.status, 422);

    const missing = await request(app).get(
      `/api/public/intelligence/scans/${crypto.randomUUID()}`,
    );
    assert.equal(missing.status, 404);
  });
});
