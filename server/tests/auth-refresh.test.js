require('./testEnv');
const { test, before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const jwt = require('jsonwebtoken');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { connectDB, disconnectDB } = require('../src/config/db');
const config = require('../src/config/env');
const RefreshToken = require('../src/models/RefreshToken');
const { sha256Hex } = require('../src/utils/token');

let mongo;
let app;
let ownerToken;
let owner2Token;
let staffToken;
let workspace1;
let client1;
let domain1;

function findSystemMongoBinary() {
  const root = require('node:path').resolve(__dirname, '../.mongo/dist');
  if (!require('node:fs').existsSync(root)) return undefined;
  const stack = [root];
  while (stack.length) {
    const current = stack.pop();
    for (const entry of require('node:fs').readdirSync(current, { withFileTypes: true })) {
      const full = require('node:path').join(current, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name === 'mongod.exe' || entry.name === 'mongod') return full;
    }
  }
  return undefined;
}

function setCookieEntries(res) {
  return [].concat(res.headers['set-cookie'] || []);
}

function cookieValue(res, name) {
  const entry = setCookieEntries(res).find((cookie) => cookie.startsWith(`${name}=`));
  return entry ? entry.slice(name.length + 1).split(';')[0] : null;
}

function cookieEntry(res, name) {
  return setCookieEntries(res).find((cookie) => cookie.startsWith(`${name}=`)) || '';
}

function sessionCookies(refreshToken, csrfToken) {
  return `refreshToken=${refreshToken}; csrfToken=${csrfToken}`;
}

async function loginSession(email, password) {
  const response = await request(app).post('/api/v1/auth/login').send({ email, password });
  assert.equal(response.status, 200);
  return {
    body: response.body.data,
    refreshToken: cookieValue(response, 'refreshToken'),
    csrfCookie: cookieValue(response, 'csrfToken'),
    cookies: sessionCookies(cookieValue(response, 'refreshToken'), cookieValue(response, 'csrfToken')),
  };
}

before(async () => {
  mongo = await MongoMemoryServer.create({
    binary: { systemBinary: findSystemMongoBinary() },
    instance: { dbName: 'domainguard_auth_test' },
  });
  await connectDB(mongo.getUri('domainguard_auth_test'));
  app = require('../src/app');

  const User = require('../src/models/User');

  const first = await request(app).post('/api/v1/auth/register').send({
    name: 'Owner One',
    email: 'owner1@auth.local',
    password: 'OwnerPass123!',
    workspaceName: 'Auth Workspace One',
  });
  assert.equal(first.status, 201);
  ownerToken = first.body.data.token;
  workspace1 = first.body.data.workspace;

  const second = await request(app).post('/api/v1/auth/register').send({
    name: 'Owner Two',
    email: 'owner2@auth.local',
    password: 'OwnerPass123!',
    workspaceName: 'Auth Workspace Two',
  });
  assert.equal(second.status, 201);
  owner2Token = second.body.data.token;

  await User.create({
    name: 'Staff Person',
    email: 'staff1@auth.local',
    password: 'StaffPass123!',
    role: 'staff',
    workspaceId: workspace1.id,
    status: 'Active',
  });
  const staffLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'staff1@auth.local', password: 'StaffPass123!' });
  assert.equal(staffLogin.status, 200);
  staffToken = staffLogin.body.data.token;

  const client = await request(app)
    .post('/api/v1/clients')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Lena Ortiz',
      company: 'Ortiz Commerce',
      email: 'lena@ortiz.example',
      phone: '+1 415 555 0142',
    });
  assert.equal(client.status, 201);
  client1 = client.body.data.client;

  const domain = await request(app)
    .post('/api/v1/domains')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'auth-example.com',
      clientId: client1.id,
      registrar: 'Example Registrar',
      expirationDate: new Date(Date.now() + 20 * 24 * 60 * 60 * 1000).toISOString(),
    });
  assert.equal(domain.status, 201);
  domain1 = domain.body.data.domain;
});

after(async () => {
  await disconnectDB();
  if (mongo) await mongo.stop();
});

describe('login cookies and access token', () => {
  it('issues a 15-minute access token plus HttpOnly refresh and readable CSRF cookies', async () => {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner1@auth.local', password: 'OwnerPass123!' });
    assert.equal(response.status, 200);
    assert.ok(response.body.data.accessToken);
    assert.equal(response.body.data.token, response.body.data.accessToken);
    assert.ok(response.body.data.csrfToken);

    const decoded = jwt.decode(response.body.data.accessToken);
    const lifetime = decoded.exp - decoded.iat;
    assert.ok(lifetime >= 890 && lifetime <= 910, `expected ~900s lifetime, got ${lifetime}`);

    const refreshEntry = cookieEntry(response, 'refreshToken');
    assert.match(refreshEntry, /HttpOnly/i);
    assert.match(refreshEntry, /SameSite=Lax/i);
    assert.match(refreshEntry, /Path=\//i);
    assert.match(refreshEntry, /Max-Age=604800/i);

    const csrfEntry = cookieEntry(response, 'csrfToken');
    assert.ok(csrfEntry.length > 0);
    assert.doesNotMatch(csrfEntry, /HttpOnly/i);
    assert.equal(cookieValue(response, 'csrfToken'), response.body.data.csrfToken);
  });
});

describe('refresh rotation', () => {
  it('rotates the refresh token, issues a working access token, and returns 409 for immediate replay of the old token', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(refreshed.status, 200);
    assert.ok(refreshed.body.data.accessToken);
    assert.notEqual(cookieValue(refreshed, 'refreshToken'), session.refreshToken);

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${refreshed.body.data.accessToken}`);
    assert.equal(me.status, 200);

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(replay.status, 409);
    assert.equal(replay.body.error.code, 'REFRESH_IN_PROGRESS');
  });

  it('allows exactly one of two concurrent refreshes to succeed', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');

    const attempt = () =>
      request(app)
        .post('/api/v1/auth/refresh')
        .set('Cookie', session.cookies)
        .set('X-CSRF-Token', session.body.csrfToken);

    const [a, b] = await Promise.all([attempt(), attempt()]);
    const statuses = [a.status, b.status].sort();
    assert.deepEqual(statuses, [200, 409]);
  });
});

describe('CSRF protection and bootstrap', () => {
  it('recovers a CSRF token after a page reload via csrfBootstrap using only the surviving cookies', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');

    // Simulate reload: brand-new request carrying only the browser cookie jar.
    const bootstrapped = await request(app)
      .post('/api/v1/auth/csrf-bootstrap')
      .set('Cookie', session.cookies);
    assert.equal(bootstrapped.status, 200);
    const freshCsrf = bootstrapped.body.data.csrfToken;
    assert.ok(freshCsrf);
    assert.equal(cookieValue(bootstrapped, 'csrfToken'), freshCsrf);

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set(
        'Cookie',
        sessionCookies(session.refreshToken, freshCsrf),
      )
      .set('X-CSRF-Token', freshCsrf);
    assert.equal(refreshed.status, 200);
  });

  it('rejects refresh without a CSRF header', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');
    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies);
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_INVALID');
  });

  it('rejects refresh with a wrong CSRF token', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');
    const wrong = 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    const cookies = sessionCookies(session.refreshToken, wrong);
    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', cookies)
      .set('X-CSRF-Token', wrong);
    assert.equal(response.status, 403);
    assert.equal(response.body.error.code, 'CSRF_INVALID');
  });
});

describe('replay detection and expiry', () => {
  it('revokes the whole family when a revoked token is replayed after the grace window', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');

    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(refreshed.status, 200);
    const successorCookies = sessionCookies(
      cookieValue(refreshed, 'refreshToken'),
      cookieValue(refreshed, 'csrfToken'),
    );
    const successorCsrf = refreshed.body.data.csrfToken;

    // Age the revocation beyond the grace window without waiting in real time.
    const aged = new Date(Date.now() - 11000);
    await RefreshToken.updateOne(
      { tokenHash: sha256Hex(session.refreshToken) },
      { $set: { revokedAt: aged, rotationStartedAt: aged } },
    );

    const replay = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(replay.status, 401);
    assert.equal(replay.body.error.code, 'TOKEN_REUSE_DETECTED');

    const successorAttempt = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', successorCookies)
      .set('X-CSRF-Token', successorCsrf);
    assert.equal(successorAttempt.status, 401);
  });

  it('rejects an expired refresh token without revoking its family', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');
    await RefreshToken.updateOne(
      { tokenHash: sha256Hex(session.refreshToken) },
      { $set: { expiresAt: new Date(Date.now() - 1000) } },
    );

    const response = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, 'REFRESH_EXPIRED');

    const doc = await RefreshToken.findOne({ tokenHash: sha256Hex(session.refreshToken) });
    assert.equal(doc.revokedAt, null);
  });
});

describe('logout and revocation', () => {
  it('revokes the session family and clears both cookies on logout', async () => {
    const session = await loginSession('owner1@auth.local', 'OwnerPass123!');

    const logout = await request(app)
      .post('/api/v1/auth/logout')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(logout.status, 200);
    assert.match(cookieEntry(logout, 'refreshToken'), /Max-Age=0/i);
    assert.match(cookieEntry(logout, 'csrfToken'), /Max-Age=0/i);

    const afterLogout = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', session.cookies)
      .set('X-CSRF-Token', session.body.csrfToken);
    assert.equal(afterLogout.status, 401);
  });
});

describe('legacy JWT compatibility', () => {
  it('accepts a pre-upgrade 7-day HS256 token for API access but does not mint a refresh session from it', async () => {
    const ownerDoc = await require('../src/models/User').findOne({ email: 'owner1@auth.local' });
    const legacyToken = jwt.sign(
      {
        sub: String(ownerDoc._id),
        role: ownerDoc.role,
        workspaceId: String(ownerDoc.workspaceId),
      },
      config.jwt.secret,
      { expiresIn: '7d', issuer: config.jwt.issuer, audience: config.jwt.audience },
    );

    const me = await request(app)
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${legacyToken}`);
    assert.equal(me.status, 200);

    const refresh = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Authorization', `Bearer ${legacyToken}`);
    assert.equal(refresh.status, 401);
    assert.equal(refresh.body.error.code, 'REFRESH_TOKEN_MISSING');
  });
});

describe('authorization and workspace isolation with new tokens', () => {
  it('allows staff reads, denies staff deletes, and blocks cross-workspace access', async () => {
    const clients = await request(app)
      .get('/api/v1/clients')
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(clients.status, 200);

    const remove = await request(app)
      .delete(`/api/v1/domains/${domain1.id}`)
      .set('Authorization', `Bearer ${staffToken}`);
    assert.equal(remove.status, 403);

    const crossWorkspace = await request(app)
      .get(`/api/v1/clients/${client1.id}`)
      .set('Authorization', `Bearer ${owner2Token}`);
    assert.equal(crossWorkspace.status, 404);
  });
});

describe('concurrent session cap', () => {
  it('prunes the oldest session family beyond the per-user limit', async () => {
    const registered = await request(app).post('/api/v1/auth/register').send({
      name: 'Cap User',
      email: 'cap@auth.local',
      password: 'CapPass123!',
      workspaceName: 'Cap Workspace',
    });
    assert.equal(registered.status, 201);

    const sessions = [];
    for (let i = 0; i < 6; i += 1) {
      // eslint-disable-next-line no-await-in-loop
      sessions.push(await loginSession('cap@auth.local', 'CapPass123!'));
    }

    const oldestAttempt = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', sessions[0].cookies)
      .set('X-CSRF-Token', sessions[0].body.csrfToken);
    assert.equal(oldestAttempt.status, 401);

    const newest = sessions[sessions.length - 1];
    const newestAttempt = await request(app)
      .post('/api/v1/auth/refresh')
      .set('Cookie', newest.cookies)
      .set('X-CSRF-Token', newest.body.csrfToken);
    assert.equal(newestAttempt.status, 200);
  });
});
