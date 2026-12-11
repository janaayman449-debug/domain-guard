const mongoose = require('mongoose');

const daysFromNow = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000);
const reset = process.argv.includes('--reset');

/**
 * Seed scripts create demo users and can wipe application data. They must never
 * run against production, even when invoked directly or through npm.
 */
function assertSeedAllowed({ nodeEnv = process.env.NODE_ENV || 'development', reset: resetRequested = reset } = {}) {
  if (nodeEnv === 'production') {
    const action = resetRequested ? 'reset' : 'seed';
    throw new Error(
      `Refusing to run the ${action} script in production. Use the application APIs or an explicitly approved migration instead.`,
    );
  }
}

if (require.main === module) {
  try {
    assertSeedAllowed();
  } catch (error) {
    console.error('[seed] refused:', error.message);
    process.exit(1);
  }
}

const config = require('../config/env');
const { connectDB } = require('../config/db');
const User = require('../models/User');
const Workspace = require('../models/Workspace');
const Client = require('../models/Client');
const Domain = require('../models/Domain');
const MonitoringCheck = require('../models/MonitoringCheck');
const Notification = require('../models/Notification');
const RenewalRecord = require('../models/RenewalRecord');
const { ROLES } = require('../utils/constants');
const { applyDerivedState } = require('../services/domain.service');

async function seedSuperAdmin() {
  if (!config.seed.superAdminEmail || !config.seed.superAdminPassword) {
    throw new Error(
      'SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD must be set in server/.env before running the seed script.',
    );
  }
  if (config.seed.superAdminPassword.length < 12) {
    throw new Error('SUPER_ADMIN_PASSWORD must be at least 12 characters');
  }

  let superAdmin = await User.findOne({ email: config.seed.superAdminEmail.toLowerCase() }).select('+password');
  if (!superAdmin) {
    superAdmin = await User.create({
      name: config.seed.superAdminName,
      email: config.seed.superAdminEmail,
      password: config.seed.superAdminPassword,
      role: ROLES.SUPER_ADMIN,
      workspaceId: null,
      status: 'Active',
    });
    console.log('[seed] created super admin');
  } else {
    superAdmin.name = config.seed.superAdminName;
    superAdmin.role = ROLES.SUPER_ADMIN;
    superAdmin.status = 'Active';
    superAdmin.password = config.seed.superAdminPassword;
    await superAdmin.save();
    console.log('[seed] super admin already existed; credentials refreshed');
  }
  return superAdmin;
}

async function wipeApplicationData(superAdminId) {
  // Defence in depth: a reset must not wipe data even if a future entry point
  // calls this helper without going through the normal seed command.
  assertSeedAllowed();
  await Promise.all([
    MonitoringCheck.deleteMany({}),
    Notification.deleteMany({}),
    RenewalRecord.deleteMany({}),
    Domain.deleteMany({}),
    Client.deleteMany({}),
    Workspace.deleteMany({}),
    User.deleteMany({ _id: { $ne: superAdminId } }),
  ]);
  console.log('[seed] wiped application data (super admin retained)');
}

async function createDemoWorkspace({ name, ownerName, ownerEmail, plan, clients, domains }) {
  const existing = await Workspace.findOne({ name });
  if (existing) return false;

  const owner = await User.create({
    name: ownerName,
    email: ownerEmail,
    password: config.seed.demoPassword,
    role: ROLES.AGENCY_OWNER,
    status: 'Active',
  });

  const workspace = await Workspace.create({
    name,
    ownerName,
    email: ownerEmail,
    status: 'Active',
    plan,
    ownerUserId: owner._id,
    createdBy: owner._id,
  });
  owner.workspaceId = workspace._id;
  owner.createdBy = owner._id;
  await owner.save();

  await User.create({
    name: `${name.split(' ')[0]} Operator`,
    email: `staff@${ownerEmail.split('@')[1]}`,
    password: config.seed.demoPassword,
    role: ROLES.STAFF,
    workspaceId: workspace._id,
    status: 'Active',
    createdBy: owner._id,
  });

  const clientDocs = await Client.insertMany(
    clients.map((client) => ({
      ...client,
      workspaceId: workspace._id,
      createdBy: owner._id,
    })),
  );

  const domainDocs = [];
  for (let index = 0; index < domains.length; index += 1) {
    const entry = domains[index];
    const client = clientDocs[index % clientDocs.length];
    const domain = new Domain({
      workspaceId: workspace._id,
      clientId: client._id,
      name: entry.name,
      registrar: entry.registrar,
      expirationDate: entry.expirationDate,
      expirationSource: entry.expirationDate ? 'manual' : 'unknown',
      expiryConfidence: entry.expirationDate ? 'unverified' : 'unknown',
      expiryUpdatedAt: entry.expirationDate ? new Date() : null,
      expiryUpdatedBy: entry.expirationDate ? owner._id : null,
      renewalStatus: entry.renewalStatus,
      renewalNotes: entry.renewalNotes,
      lastCheckedAt: null,
      lastCheckStatus: null,
      createdBy: owner._id,
    });
    applyDerivedState(domain);
    await domain.save();
    domainDocs.push(domain);
  }

  const ownedDomain = domainDocs[0];
  await RenewalRecord.create({
    workspaceId: workspace._id,
    domainId: ownedDomain._id,
    fromStatus: 'Upcoming',
    toStatus: ownedDomain.renewalStatus,
    note: 'Seed record: initial renewal workflow state.',
    actorId: owner._id,
    actorName: owner.name,
  });

  console.log(`[seed] created workspace: ${name}`);
  return true;
}

async function run() {
  // Re-check after dotenv has loaded server/.env. This catches a production
  // NODE_ENV in the file even when it was not exported in the shell.
  assertSeedAllowed({ nodeEnv: config.nodeEnv });
  await connectDB();
  const superAdmin = await seedSuperAdmin();

  if (reset) await wipeApplicationData(superAdmin._id);

  if (config.seed.demoData) {
    await createDemoWorkspace({
      name: 'Northstar Digital',
      ownerName: 'Avery Cole',
      ownerEmail: 'owner@northstar.demo',
      plan: 'Professional',
      clients: [
        { name: 'Lena Ortiz', company: 'Ortiz Commerce', email: 'lena@ortizcommerce.example', phone: '+1 415 555 0142', notes: 'Priority renewals.' },
        { name: 'David Kim', company: 'Kim & Harbor Legal', email: 'dkim@kimharbor.example', phone: '+1 206 555 0199', notes: 'Requires 30-day notice.' },
        { name: 'Priya Shah', company: 'Brightline Health', email: 'priya@brightlinehealth.example', phone: '+1 312 555 0114', notes: 'Multiple marketing domains.' },
      ],
      domains: [
        { name: 'example.com', registrar: '', expirationDate: daysFromNow(18), renewalStatus: 'Client Notified', renewalNotes: 'Renewal reminder sent (real notification history is created by the API).' },
        { name: 'example.org', registrar: '', expirationDate: daysFromNow(120), renewalStatus: 'Upcoming', renewalNotes: '' },
        { name: 'example.net', registrar: '', expirationDate: daysFromNow(-5), renewalStatus: 'Payment Pending', renewalNotes: 'Awaiting payment confirmation.' },
        { name: 'iana.org', registrar: '', expirationDate: null, renewalStatus: 'Upcoming', renewalNotes: 'Expiry will be populated by a live RDAP check.' },
      ],
    });

    await createDemoWorkspace({
      name: 'CipherWave Studio',
      ownerName: 'Mina Park',
      ownerEmail: 'owner@cipherwave.demo',
      plan: 'Growth',
      clients: [
        { name: 'Iris Chen', company: 'Lumen Events', email: 'iris@lumenevents.example', phone: '+1 646 555 0138', notes: 'Seasonal campaigns.' },
      ],
      domains: [
        { name: 'w3.org', registrar: '', expirationDate: daysFromNow(45), renewalStatus: 'Awaiting Approval', renewalNotes: 'Waiting for client sign-off.' },
        { name: 'example.edu', registrar: '', expirationDate: null, renewalStatus: 'Upcoming', renewalNotes: '' },
      ],
    });
  }

  console.log('\n[seed] complete');
  if (config.seed.demoData) {
    console.log('Demo workspace data was created.');
  }
  console.log('Run a live check with: POST /api/domains/:id/check');
  await mongoose.disconnect();
}

if (require.main === module) {
  run().catch(async (error) => {
    console.error('[seed] failed:', error.message);
    await mongoose.disconnect().catch(() => undefined);
    process.exit(1);
  });
}

module.exports = { assertSeedAllowed };
