require('./testEnv');
const { test, before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { connectDB, disconnectDB } = require('../src/config/db');
const { resetBootstrapCache } = require('../src/services/rdap.service');

let mongo;
let app;
let mongoUri;
let superToken;
let ownerToken;
let secondToken;
let workspace1;
let workspace2;
let client1;
let client2;
let domain1;
let domain2;
const originalFetch = globalThis.fetch;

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

before(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { systemBinary: findSystemMongoBinary() },
    instance: { dbName: 'domainguard_test' },
  });
  mongoUri = mongo.getUri('domainguard_test');
  await connectDB(mongoUri);
  app = require('../src/app');

  const User = require('../src/models/User');
  await User.create({
    name: 'Test Super Admin',
    email: 'super@test.local',
    password: 'SuperTest123!',
    role: 'super_admin',
    status: 'Active',
  });

  const superLogin = await request(app)
    .post('/api/auth/login')
    .send({ email: 'super@test.local', password: 'SuperTest123!' });
  assert.equal(superLogin.status, 200);
  superToken = superLogin.body.data.token;

  const first = await request(app).post('/api/auth/register').send({
    name: 'Owner One',
    email: 'owner1@test.local',
    password: 'OwnerPass123!',
    workspaceName: 'Workspace One',
  });
  assert.equal(first.status, 201);
  ownerToken = first.body.data.token;
  workspace1 = first.body.data.workspace;

  const second = await request(app).post('/api/auth/register').send({
    name: 'Owner Two',
    email: 'owner2@test.local',
    password: 'OwnerPass123!',
    workspaceName: 'Workspace Two',
  });
  assert.equal(second.status, 201);
  secondToken = second.body.data.token;
  workspace2 = second.body.data.workspace;
});

after(async () => {
  globalThis.fetch = originalFetch;
  await disconnectDB();
  if (mongo) await mongo.stop();
});

describe('authentication', () => {
  it('registers and logs in real users with hashed passwords', async () => {
    const User = require('../src/models/User');
    const stored = await User.findOne({ email: 'owner1@test.local' }).select('+password');
    assert.ok(stored.password.startsWith('$2'));
    assert.notEqual(stored.password, 'OwnerPass123!');

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner1@test.local', password: 'OwnerPass123!' });
    assert.equal(login.status, 200);
    assert.ok(login.body.data.token);

    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(me.status, 200);
    assert.equal(me.body.data.user.role, 'agency_owner');
    assert.equal(me.body.data.workspace.id, workspace1.id);

    const wrong = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner1@test.local', password: 'WrongPass123!' });
    assert.equal(wrong.status, 401);
  });

  it('rejects duplicate registration and bad tokens', async () => {
    const duplicate = await request(app).post('/api/auth/register').send({
      name: 'Duplicate',
      email: 'owner1@test.local',
      password: 'OwnerPass123!',
      workspaceName: 'Duplicate Workspace',
    });
    assert.equal(duplicate.status, 409);

    const unauthorized = await request(app).get('/api/clients');
    assert.equal(unauthorized.status, 401);
  });

  it('updates profile and password', async () => {
    const profile = await request(app)
      .put('/api/auth/me')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: 'Owner Two Updated' });
    assert.equal(profile.status, 200);
    assert.equal(profile.body.data.user.name, 'Owner Two Updated');

    const password = await request(app)
      .put('/api/auth/password')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ currentPassword: 'OwnerPass123!', newPassword: 'NewPass456!' });
    assert.equal(password.status, 200);

    const oldLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner2@test.local', password: 'OwnerPass123!' });
    assert.equal(oldLogin.status, 401);

    const newLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner2@test.local', password: 'NewPass456!' });
    assert.equal(newLogin.status, 200);
    secondToken = newLogin.body.data.token;
  });
});

describe('clients and domains', () => {
  it('creates, searches, updates and reads clients', async () => {
    const create = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Lena Ortiz',
        company: 'Ortiz Commerce',
        email: 'lena@ortiz.example',
        phone: '+1 415 555 0142',
        notes: 'Priority client',
      });
    assert.equal(create.status, 201);
    client1 = create.body.data.client;
    assert.equal(typeof client1.workspaceId, 'string');
    assert.equal(client1.workspaceId, workspace1.id);

    const second = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: 'Other Client', company: 'Other Company', email: 'other@example.com' });
    assert.equal(second.status, 201);
    client2 = second.body.data.client;

    const search = await request(app)
      .get('/api/clients?q=ortiz')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(search.status, 200);
    assert.equal(search.body.data.clients.length, 1);
    assert.equal(search.body.data.clients[0].domainCount, 0);

    const update = await request(app)
      .put(`/api/clients/${client1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ company: 'Ortiz Commerce Updated' });
    assert.equal(update.status, 200);
    assert.equal(update.body.data.client.company, 'Ortiz Commerce Updated');

    const get = await request(app)
      .get(`/api/clients/${client1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(get.status, 200);
    assert.equal(get.body.data.client.id, client1.id);
  });

  it('creates domains, derives expiry state and rejects duplicates', async () => {
    const expiring = new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString();
    const create = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'Example.COM',
        clientId: client1.id,
        registrar: 'Example Registrar',
        expirationDate: expiring,
      });
    assert.equal(create.status, 201);
    domain1 = create.body.data.domain;
    assert.equal(domain1.name, 'example.com');
    assert.equal(domain1.domainStatus, 'Expiring Soon');
    assert.equal(domain1.expiryConfidence, 'unverified');
    assert.equal(typeof domain1.workspaceId, 'string');
    assert.equal(domain1.workspaceId, workspace1.id);

    const second = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'example.org',
        clientId: client1.id,
        expirationDate: new Date(Date.now() + 120 * 24 * 60 * 60 * 1000).toISOString(),
      });
    assert.equal(second.status, 201);
    domain2 = second.body.data.domain;
    assert.equal(domain2.domainStatus, 'Active');

    const duplicate = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'example.com', clientId: client1.id });
    assert.equal(duplicate.status, 409);

    const filtered = await request(app)
      .get('/api/domains?domainStatus=Expiring%20Soon&sortBy=name&sortOrder=asc')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(filtered.status, 200);
    assert.equal(filtered.body.data.domains.length, 1);

    const detail = await request(app)
      .get(`/api/domains/${domain1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.domain.id, domain1.id);
    assert.ok(Array.isArray(detail.body.data.recentMonitoring));
  });

  it('manually updates the expiry date without claiming verification', async () => {
    const newExpiry = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
    const response = await request(app)
      .patch(`/api/domains/${domain1.id}/expiry`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expirationDate: newExpiry });
    assert.equal(response.status, 200);
    assert.equal(response.body.data.domain.expiryConfidence, 'unverified');
    assert.equal(response.body.data.domain.expirationSource, 'manual');
  });
});

describe('workspace isolation and roles', () => {
  it('prevents cross-workspace reads and ignores forged workspace ids', async () => {
    const client = await request(app)
      .get(`/api/clients/${client1.id}`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(client.status, 404);

    const domain = await request(app)
      .get(`/api/domains/${domain1.id}`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(domain.status, 404);

    const list = await request(app)
      .get(`/api/domains?workspaceId=${workspace1.id}`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(list.status, 200);
    assert.equal(list.body.data.domains.length, 0);

    const update = await request(app)
      .put(`/api/clients/${client1.id}`)
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ company: 'Hacked' });
    assert.equal(update.status, 404);
  });

  it('requires an explicit workspace for super admin tenant access', async () => {
    const missing = await request(app)
      .get('/api/domains')
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(missing.status, 400);

    const scoped = await request(app)
      .get('/api/domains')
      .set('Authorization', `Bearer ${superToken}`)
      .set('X-Workspace-Id', workspace1.id);
    assert.equal(scoped.status, 200);
    assert.equal(scoped.body.data.domains.length, 2);

    const deniedAdmin = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(deniedAdmin.status, 403);

    const adminOverview = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(adminOverview.status, 200);
    assert.equal(adminOverview.body.data.stats.workspaces, 2);
    assert.equal(adminOverview.body.data.stats.domains, 2);
  });

  it('restricts client and domain deletion to agency owners', async () => {
    const User = require('../src/models/User');
    await User.create({
      name: 'Staff Person',
      email: 'staff1@test.local',
      password: 'StaffPass123!',
      role: 'staff',
      workspaceId: workspace1.id,
      status: 'Active',
    });
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff1@test.local', password: 'StaffPass123!' });
    const staffToken = login.body.data.token;

    const deleteDomain = await request(app)
      .delete(`/api/domains/${domain2.id}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(deleteDomain.status, 403);

    const createDomain = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: 'staff-created.org', clientId: client1.id });
    assert.equal(createDomain.status, 201, JSON.stringify(createDomain.body));
    await request(app)
      .delete(`/api/domains/${createDomain.body.data.domain.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
  });
});

describe('dashboard, renewals and notifications', () => {
  it('calculates dashboard statistics from MongoDB records', async () => {
    const response = await request(app)
      .get('/api/dashboard/summary')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.dashboard.stats.totalDomains, 2);
    assert.equal(response.body.data.dashboard.stats.totalClients, 1);
    assert.equal(response.body.data.dashboard.stats.expiringDomains, 1);
    assert.ok(response.body.data.dashboard.renewals.Upcoming >= 1);
  });

  it('enforces the real renewal workflow and updates expiry on renewal', async () => {
    const steps = ['Client Notified', 'Awaiting Approval', 'Payment Pending'];
    for (const status of steps) {
      const response = await request(app)
        .put(`/api/renewals/${domain1.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ status, note: `Moved to ${status}` });
      assert.equal(response.status, 200);
    }

    const invalid = await request(app)
      .put(`/api/renewals/${domain1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'Upcoming' });
    assert.equal(invalid.status, 409);

    const renewedExpiry = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString();
    const renewed = await request(app)
      .put(`/api/renewals/${domain1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ status: 'Renewed', note: 'Client paid', newExpirationDate: renewedExpiry });
    assert.equal(renewed.status, 200);
    assert.equal(renewed.body.data.domain.renewalStatus, 'Renewed');
    assert.equal(renewed.body.data.domain.expiryConfidence, 'verified');
    assert.equal(renewed.body.data.domain.expirationSource, 'renewal');
    assert.equal(renewed.body.data.domain.domainStatus, 'Active');

    const history = await request(app)
      .get(`/api/renewals/${domain1.id}/history`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(history.status, 200);
    assert.equal(history.body.data.history.length, 4);

    const note = await request(app)
      .patch(`/api/renewals/${domain1.id}/note`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ note: 'Invoice archived.' });
    assert.equal(note.status, 200);
    assert.equal(note.body.data.record.note, 'Invoice archived.');
  });

  it('creates duplicate-safe notifications and updates read state', async () => {
    const { createNotification } = require('../src/services/notification.service');
    const payload = {
      workspaceId: workspace1.id,
      domainId: domain2.id,
      type: 'system',
      title: 'Test notification',
      message: 'Stored in MongoDB.',
      uniqueKey: `${workspace1.id}:test:${domain2.id}`,
    };
    const first = await createNotification(payload);
    const second = await createNotification(payload);
    assert.equal(first.created, true);
    assert.equal(second.created, false);

    const list = await request(app)
      .get('/api/notifications?unread=true')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(list.status, 200);
    assert.ok(list.body.data.notifications.length >= 1);
    const notification = list.body.data.notifications[0];
    assert.equal(notification.emailStatus, 'not_configured');

    const read = await request(app)
      .put(`/api/notifications/${notification.id}/read`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(read.status, 200);

    const all = await request(app)
      .put('/api/notifications/read-all')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(all.status, 200);
  });
});

describe('RDAP monitoring and jobs', () => {
  it('performs successful live-RDAP-compatible checks and persists history', async () => {
    const create = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'rdap-success.com', clientId: client1.id });
    assert.equal(create.status, 201, JSON.stringify(create.body));
    const id = create.body.data.domain.id;
    const expiry = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString();

    globalThis.fetch = async (url) => {
      if (String(url).includes('data.iana.org')) {
        return jsonResponse({ services: [[['com'], ['https://rdap.test/']]] });
      }
      return jsonResponse({
        ldhName: 'RDAP-SUCCESS.COM',
        status: ['active'],
        events: [{ eventAction: 'expiration', eventDate: expiry }],
        entities: [
          {
            roles: ['registrar'],
            vcardArray: ['vcard', [['fn', {}, 'text', 'Test Registrar']]],
          },
        ],
      });
    };
    resetBootstrapCache();

    const response = await request(app)
      .post(`/api/domains/${id}/check`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.outcome, 'success');
    assert.equal(response.body.data.domain.expiryConfidence, 'verified');
    assert.equal(response.body.data.domain.expirationSource, 'rdap');
    assert.equal(response.body.data.domain.registrar, 'Test Registrar');

    const detail = await request(app)
      .get(`/api/domains/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(detail.body.data.recentMonitoring.length, 1);
    assert.equal(detail.body.data.recentMonitoring[0].outcome, 'success');
  });

  it('records RDAP rate limits without inventing expiry dates', async () => {
    const create = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'rdap-failure.com', clientId: client1.id });
    const id = create.body.data.domain.id;

    globalThis.fetch = async () => jsonResponse({ error: 'rate limited' }, 429, { 'retry-after': '60' });
    const response = await request(app)
      .post(`/api/domains/${id}/check`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(response.status, 503);
    assert.equal(response.body.error.code, 'RDAP_RATE_LIMITED');
    assert.equal(response.body.data.domain.expirationDate, null);

    const detail = await request(app)
      .get(`/api/domains/${id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(detail.body.data.domain.expirationDate, null);
    assert.equal(detail.body.data.domain.monitoringStatus, 'Failed');
    assert.equal(detail.body.data.recentMonitoring[0].errorCode, 'RDAP_RATE_LIMITED');
  });

  it('runs the monitoring and notification jobs from the admin API', async () => {
    globalThis.fetch = async (url) => {
      if (String(url).includes('data.iana.org')) {
        return jsonResponse({ services: [[['com'], ['https://rdap.test/']]] });
      }
      const expiry = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
      return jsonResponse({
        events: [{ eventAction: 'expiration', eventDate: expiry }],
        entities: [],
      });
    };
    resetBootstrapCache();

    const monitoring = await request(app)
      .post('/api/admin/jobs/monitoring')
      .set('Authorization', `Bearer ${superToken}`)
      .send({ limit: 2 });
    assert.equal(monitoring.status, 200);
    assert.ok(monitoring.body.data.summary.checked >= 1);

    const notifications = await request(app)
      .post('/api/admin/jobs/notifications')
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(notifications.status, 200);
    assert.ok(notifications.body.data.summary.scanned >= 1);

    const firstCreated = notifications.body.data.summary.created;
    const second = await request(app)
      .post('/api/admin/jobs/notifications')
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(second.body.data.summary.created, 0);
    assert.ok(firstCreated >= 0);
  });
});

describe('reports and persistence', () => {
  it('returns database-backed reports and CSV exports', async () => {
    const domains = await request(app)
      .get('/api/reports/domains')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(domains.status, 200);
    assert.ok(domains.body.data.report.rows.length >= 3);

    const expiring = await request(app)
      .get('/api/reports/expiring')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(expiring.status, 200);
    assert.ok(expiring.body.data.report.summary.totalDomains >= 0);

    const renewals = await request(app)
      .get('/api/reports/renewals')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(renewals.status, 200);
    assert.ok(renewals.body.data.report.summary.Renewed >= 1);

    const csv = await request(app)
      .get('/api/reports/export/domains')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    assert.match(csv.text, /domain,client/);
    assert.match(csv.text, /rdap-success\.com/);
  });

  it('keeps records after a database reconnect', async () => {
    await disconnectDB();
    await connectDB(mongoUri);
    assert.equal(mongoose.connection.readyState, 1);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner1@test.local', password: 'OwnerPass123!' });
    assert.equal(login.status, 200);

    const response = await request(app)
      .get(`/api/domains/${domain1.id}`)
      .set('Authorization', `Bearer ${login.body.data.token}`);
    assert.equal(response.status, 200);
    assert.equal(response.body.data.domain.id, domain1.id);
  });
});

describe('bulk import, client sharing and audit logs', () => {
  it('imports CSV rows idempotently, creates clients and records an audit entry', async () => {
    const expiry = new Date(Date.now() + 45 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const csv = [
      'domain,clientName,clientCompany,clientEmail,registrar,expirationDate,renewalStatus,notes',
      `import-one.com,Ada Lovelace,Analytical Engines,ada@import.test,Import Registrar,${expiry},Upcoming,Imported from CSV`,
      'example.com,Lena Ortiz,Ortiz Commerce Updated,lena@ortiz.example,,,,',
    ].join('\n');

    const imported = await request(app)
      .post('/api/domains/import')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ csv });
    assert.equal(imported.status, 201, JSON.stringify(imported.body));
    assert.equal(imported.body.data.summary.total, 2);
    assert.equal(imported.body.data.summary.created, 1);
    assert.equal(imported.body.data.summary.updated, 1);
    assert.equal(imported.body.data.summary.failed, 0);
    assert.equal(imported.body.data.summary.createdClients, 1);

    const listed = await request(app)
      .get('/api/domains?q=import-one.com&limit=10')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.data.domains.length, 1);
    const importedDomain = listed.body.data.domains[0];
    assert.equal(importedDomain.client.company, 'Analytical Engines');
    assert.equal(importedDomain.registrar, 'Import Registrar');
    assert.equal(importedDomain.expiryConfidence, 'unverified');
    assert.equal(importedDomain.expirationSource, 'manual');

    const auditLogs = await request(app)
      .get('/api/audit-logs?action=domain.imported')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(auditLogs.status, 200);
    assert.ok(auditLogs.body.data.logs.length >= 1);
    assert.equal(auditLogs.body.data.logs[0].workspaceId, workspace1.id);
    assert.equal(auditLogs.body.data.logs[0].metadata.total, 2);

    const secondImport = await request(app)
      .post('/api/domains/import')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ csv });
    assert.equal(secondImport.status, 201);
    assert.equal(secondImport.body.data.summary.created, 0);
    assert.equal(secondImport.body.data.summary.updated, 2);
  });

  it('creates a revocable read-only client share and keeps internal fields private', async () => {
    const created = await request(app)
      .post(`/api/shares/clients/${client1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ expiresInDays: 7 });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const share = created.body.data.share;
    assert.equal(share.active, true);
    assert.match(share.token, /^[a-f0-9]{64}$/);
    assert.match(share.url, new RegExp(`/share/${share.token}$`));
    assert.equal(share.viewCount, 0);

    const publicView = await request(app).get(`/api/public/shares/${share.token}`);
    assert.equal(publicView.status, 200, JSON.stringify(publicView.body));
    const view = publicView.body.data;
    assert.equal(view.workspace.name, 'Workspace One');
    assert.equal(view.client.company, 'Ortiz Commerce Updated');
    assert.equal(view.client.notes, undefined);
    assert.equal(view.token, undefined);
    assert.ok(view.domains.some((domain) => domain.name === 'example.com'));
    assert.ok(view.domains.every((domain) => domain.workspaceId === undefined));
    assert.ok(view.domains.every((domain) => domain.notes === undefined));

    const listed = await request(app)
      .get(`/api/shares/clients/${client1.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.data.shares[0].viewCount, 1);
    assert.ok(listed.body.data.shares[0].lastViewedAt);

    const crossTenant = await request(app)
      .post(`/api/shares/clients/${client1.id}`)
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ expiresInDays: 7 });
    assert.equal(crossTenant.status, 404);

    const revoked = await request(app)
      .delete(`/api/shares/${share.id}`)
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(revoked.status, 200);
    assert.equal(revoked.body.data.share.active, false);

    const afterRevoke = await request(app).get(`/api/public/shares/${share.token}`);
    assert.equal(afterRevoke.status, 404);
    assert.equal(afterRevoke.body.error.code, 'SHARE_UNAVAILABLE');

    const shareAudit = await request(app)
      .get('/api/audit-logs?q=share')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(shareAudit.status, 200);
    const actions = shareAudit.body.data.logs.map((log) => log.action);
    assert.ok(actions.includes('client.share_created'));
    assert.ok(actions.includes('client.share_revoked'));
  });

  it('records notification delivery honestly when WhatsApp and email are not configured', async () => {
    const expirationDate = new Date(Date.now() + 5 * 24 * 60 * 60 * 1000).toISOString();
    const created = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'notify-honest.test', clientId: client1.id, expirationDate });
    assert.equal(created.status, 201, JSON.stringify(created.body));

    const Workspace = require('../src/models/Workspace');
    await Workspace.findByIdAndUpdate(workspace1.id, {
      whatsappNumber: '+201234567890',
      whatsappNotificationsEnabled: true,
    });

    const Domain = require('../src/models/Domain');
    const notificationService = require('../src/services/notification.service');
    const domain = await Domain.findById(created.body.data.domain.id);
    const result = await notificationService.notifyDomainExpiry(domain);
    assert.equal(result.created, true);
    assert.equal(result.notification.emailStatus, 'not_configured');
    assert.equal(result.notification.whatsappStatus, 'not_configured');
    assert.match(result.notification.whatsappError, /not configured/i);
    assert.deepEqual(result.notification.whatsappRecipients, ['+201234567890']);
    assert.ok(result.notification.emailRecipients.includes('owner1@test.local'));
  });

  it('creates a real test alert and reports delivery status without simulating success', async () => {
    const Workspace = require('../src/models/Workspace');
    await Workspace.findByIdAndUpdate(workspace1.id, {
      emailNotificationsEnabled: true,
      whatsappNotificationsEnabled: true,
    });

    const tested = await request(app)
      .post('/api/notifications/test')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    assert.equal(tested.status, 200, JSON.stringify(tested.body));
    assert.equal(tested.body.data.emailStatus, 'not_configured');
    assert.equal(tested.body.data.whatsappStatus, 'not_configured');
    assert.match(tested.body.data.emailError, /SMTP is not configured/i);
    assert.match(tested.body.data.whatsappError, /not configured/i);
    assert.equal(tested.body.data.notification.type, 'system');
    assert.equal(tested.body.data.notification.read, false);

    const audit = await request(app)
      .get('/api/audit-logs?action=notification.test_sent')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(audit.status, 200);
    assert.ok(audit.body.data.logs.some((log) => log.action === 'notification.test_sent'));

    await Workspace.findByIdAndUpdate(workspace1.id, {
      emailNotificationsEnabled: false,
      whatsappNotificationsEnabled: false,
    });
    const disabled = await request(app)
      .post('/api/notifications/test')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({});
    assert.equal(disabled.status, 200, JSON.stringify(disabled.body));
    assert.equal(disabled.body.data.emailStatus, 'not_configured');
    assert.match(disabled.body.data.emailError, /disabled/i);
    assert.equal(disabled.body.data.whatsappStatus, 'not_configured');
    assert.match(disabled.body.data.whatsappError, /disabled/i);

    await Workspace.findByIdAndUpdate(workspace1.id, {
      emailNotificationsEnabled: true,
      whatsappNotificationsEnabled: true,
    });
  });

  it('scopes tenant audit logs and lets platform admins inspect every workspace', async () => {
    const tenant = await request(app)
      .get('/api/audit-logs?limit=200')
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(tenant.status, 200);
    assert.ok(tenant.body.data.logs.length >= 1);
    assert.ok(tenant.body.data.logs.every((log) => log.workspaceId === workspace2.id));

    const admin = await request(app)
      .get('/api/admin/audit-logs?limit=200')
      .set('Authorization', `Bearer ${superToken}`);
    assert.equal(admin.status, 200);
    assert.ok(admin.body.data.logs.some((log) => log.workspaceName === 'Workspace One'));
    assert.ok(admin.body.data.logs.some((log) => log.action === 'domain.imported'));

    const forbidden = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(forbidden.status, 403);

    const actions = await request(app)
      .get('/api/audit-logs/actions')
      .set('Authorization', `Bearer ${ownerToken}`);
    assert.equal(actions.status, 200);
    assert.ok(actions.body.data.actions.includes('domain.imported'));
    assert.ok(actions.body.data.actions.includes('client.share_created'));
  });
});

describe('security regressions', () => {
  it('never lets a tenant widen audit-log scope with a forged workspaceId', async () => {
    const seeded = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: 'Audit Seed', company: 'Workspace Two Audit' });
    assert.equal(seeded.status, 201, JSON.stringify(seeded.body));

    const forged = await request(app)
      .get(`/api/audit-logs?workspaceId=${workspace1.id}&limit=200`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(forged.status, 200);
    assert.ok(forged.body.data.logs.length >= 1);
    assert.ok(forged.body.data.logs.every((log) => log.workspaceId === workspace2.id));
  });

  it('neutralizes spreadsheet formulas in exported CSV cells', async () => {
    const formulaClient = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: '=HYPERLINK("http://evil.test")', company: '=1+1' });
    assert.equal(formulaClient.status, 201, JSON.stringify(formulaClient.body));
    const clientId = formulaClient.body.data.client.id;

    const domain = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({
        name: 'formula-export.test',
        clientId,
        expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      });
    assert.equal(domain.status, 201, JSON.stringify(domain.body));

    const { exportCsv } = require('../src/services/report.service');
    const { csv } = await exportCsv(workspace2.id, 'domains');
    assert.ok(csv.includes('formula-export.test'));
    assert.ok(csv.includes("'=HYPERLINK"));
    assert.ok(csv.includes("'=1+1"));
    assert.ok(!csv.includes(',=HYPERLINK'));
    assert.ok(!csv.includes(',=1+1'));
  });

  it('disables public client shares while a workspace is suspended', async () => {
    const client = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: 'Suspended Share', company: 'Suspended Share Co' });
    assert.equal(client.status, 201, JSON.stringify(client.body));
    const clientId = client.body.data.client.id;

    const created = await request(app)
      .post(`/api/shares/clients/${clientId}`)
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ expiresInDays: 7 });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const token = created.body.data.share.token;

    const before = await request(app).get(`/api/public/shares/${token}`);
    assert.equal(before.status, 200);

    const suspend = await request(app)
      .patch(`/api/admin/workspaces/${workspace2.id}/status`)
      .set('Authorization', `Bearer ${superToken}`)
      .send({ status: 'Suspended' });
    assert.equal(suspend.status, 200, JSON.stringify(suspend.body));

    try {
      const blocked = await request(app).get(`/api/public/shares/${token}`);
      assert.equal(blocked.status, 404);
      assert.equal(blocked.body.error.code, 'SHARE_UNAVAILABLE');
    } finally {
      const resume = await request(app)
        .patch(`/api/admin/workspaces/${workspace2.id}/status`)
        .set('Authorization', `Bearer ${superToken}`)
        .send({ status: 'Active' });
      assert.equal(resume.status, 200, JSON.stringify(resume.body));
    }

    const after = await request(app).get(`/api/public/shares/${token}`);
    assert.equal(after.status, 200);
  });

  it('cascades client deletion across checks, renewals and shares', async () => {
    const User = require('../src/models/User');
    const Domain = require('../src/models/Domain');
    const Client = require('../src/models/Client');
    const MonitoringCheck = require('../src/models/MonitoringCheck');
    const SslCheck = require('../src/models/SslCheck');
    const RenewalRecord = require('../src/models/RenewalRecord');
    const ClientShare = require('../src/models/ClientShare');

    const owner = await User.findOne({ email: 'owner2@test.local' });
    const client = await request(app)
      .post('/api/clients')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ name: 'Cascade Client', company: 'Cascade Co' });
    assert.equal(client.status, 201, JSON.stringify(client.body));
    const clientId = client.body.data.client.id;

    const domain = await request(app)
      .post('/api/domains')
      .set('Authorization', `Bearer ${secondToken}`)
      .send({
        name: 'cascade-delete.test',
        clientId,
        expirationDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000).toISOString(),
      });
    assert.equal(domain.status, 201, JSON.stringify(domain.body));
    const domainId = domain.body.data.domain.id;

    const share = await request(app)
      .post(`/api/shares/clients/${clientId}`)
      .set('Authorization', `Bearer ${secondToken}`)
      .send({ expiresInDays: 7 });
    assert.equal(share.status, 201, JSON.stringify(share.body));

    await MonitoringCheck.create({
      workspaceId: workspace2.id,
      domainId,
      outcome: 'success',
      confidence: 'verified',
    });
    await SslCheck.create({
      workspaceId: workspace2.id,
      domainId,
      outcome: 'valid',
      status: 'Valid',
    });
    await RenewalRecord.create({
      workspaceId: workspace2.id,
      domainId,
      toStatus: 'Upcoming',
      actorId: owner._id,
      actorName: owner.name,
    });

    const deleted = await request(app)
      .delete(`/api/clients/${clientId}?cascade=true`)
      .set('Authorization', `Bearer ${secondToken}`);
    assert.equal(deleted.status, 200, JSON.stringify(deleted.body));
    assert.equal(deleted.body.data.deletedDomains, 1);

    assert.equal(await Domain.countDocuments({ workspaceId: workspace2.id, clientId }), 0);
    assert.equal(await Client.countDocuments({ _id: clientId }), 0);
    assert.equal(await ClientShare.countDocuments({ workspaceId: workspace2.id, clientId }), 0);
    assert.equal(await MonitoringCheck.countDocuments({ workspaceId: workspace2.id, domainId }), 0);
    assert.equal(await SslCheck.countDocuments({ workspaceId: workspace2.id, domainId }), 0);
    assert.equal(await RenewalRecord.countDocuments({ workspaceId: workspace2.id, domainId }), 0);
  });
});

describe('team owner safety', () => {
  let owner3Token;
  let owner3Id;
  let workspace3;
  let secondOwnerToken;
  let secondOwnerId;
  let staffToken;
  let staffId;

  before(async () => {
    const registered = await request(app).post('/api/auth/register').send({
      name: 'Owner Three',
      email: 'owner3@test.local',
      password: 'OwnerPass123!',
      workspaceName: 'Workspace Three',
    });
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    owner3Token = registered.body.data.token;
    owner3Id = registered.body.data.user.id;
    workspace3 = registered.body.data.workspace;
  });

  it('prevents the last active owner from demoting themselves', async () => {
    const response = await request(app)
      .put(`/api/team/${owner3Id}`)
      .set('Authorization', `Bearer ${owner3Token}`)
      .send({ role: 'staff' });

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.error.code, 'LAST_OWNER_PROTECTED');

    const User = require('../src/models/User');
    const Workspace = require('../src/models/Workspace');
    const owner = await User.findById(owner3Id);
    const workspace = await Workspace.findById(workspace3.id);
    assert.equal(owner.role, 'agency_owner');
    assert.equal(owner.status, 'Active');
    assert.equal(String(workspace.ownerUserId), owner3Id);
  });

  it('prevents the last active owner from deactivating themselves', async () => {
    const response = await request(app)
      .delete(`/api/team/${owner3Id}`)
      .set('Authorization', `Bearer ${owner3Token}`);

    assert.equal(response.status, 409, JSON.stringify(response.body));
    assert.equal(response.body.error.code, 'LAST_OWNER_PROTECTED');

    const User = require('../src/models/User');
    const owner = await User.findById(owner3Id);
    assert.equal(owner.role, 'agency_owner');
    assert.equal(owner.status, 'Active');
  });

  it('allows demotion when another active owner exists and keeps owner metadata consistent', async () => {
    const created = await request(app)
      .post('/api/team')
      .set('Authorization', `Bearer ${owner3Token}`)
      .send({
        name: 'Owner Three Backup',
        email: 'owner3-backup@test.local',
        password: 'OwnerPass123!',
        role: 'agency_owner',
      });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    secondOwnerId = created.body.data.member.id;

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'owner3-backup@test.local', password: 'OwnerPass123!' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    secondOwnerToken = login.body.data.token;

    const demoted = await request(app)
      .put(`/api/team/${owner3Id}`)
      .set('Authorization', `Bearer ${owner3Token}`)
      .send({ role: 'staff' });
    assert.equal(demoted.status, 200, JSON.stringify(demoted.body));
    assert.equal(demoted.body.data.member.role, 'staff');

    const User = require('../src/models/User');
    const Workspace = require('../src/models/Workspace');
    const owner = await User.findById(owner3Id);
    const workspace = await Workspace.findById(workspace3.id);
    assert.equal(owner.role, 'staff');
    assert.equal(String(workspace.ownerUserId), secondOwnerId);
    assert.equal(await User.countDocuments({ workspaceId: workspace3.id, role: 'agency_owner', status: 'Active' }), 1);
  });

  it('blocks staff from bypassing owner protection through the team API', async () => {
    const created = await request(app)
      .post('/api/team')
      .set('Authorization', `Bearer ${secondOwnerToken}`)
      .send({
        name: 'Staff Three',
        email: 'staff3@test.local',
        password: 'StaffPass123!',
        role: 'staff',
      });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    staffId = created.body.data.member.id;

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff3@test.local', password: 'StaffPass123!' });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    staffToken = login.body.data.token;

    const demote = await request(app)
      .put(`/api/team/${secondOwnerId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ role: 'staff' });
    assert.equal(demote.status, 403, JSON.stringify(demote.body));

    const deactivate = await request(app)
      .delete(`/api/team/${secondOwnerId}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(deactivate.status, 403, JSON.stringify(deactivate.body));

    const User = require('../src/models/User');
    const owner = await User.findById(secondOwnerId);
    assert.equal(owner.role, 'agency_owner');
    assert.equal(owner.status, 'Active');
  });

  it('preserves super admin team management while protecting the last owner', async () => {
    const updated = await request(app)
      .put(`/api/team/${staffId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .set('X-Workspace-Id', workspace3.id)
      .send({ name: 'Staff Three Updated' });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.data.member.name, 'Staff Three Updated');

    const blocked = await request(app)
      .delete(`/api/team/${secondOwnerId}`)
      .set('Authorization', `Bearer ${superToken}`)
      .set('X-Workspace-Id', workspace3.id);
    assert.equal(blocked.status, 409, JSON.stringify(blocked.body));
    assert.equal(blocked.body.error.code, 'LAST_OWNER_PROTECTED');
  });
});
