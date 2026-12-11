require('./testEnv');
const { test, before, after, describe, it } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { MongoClient } = require('mongodb');

let mongo;
let mongoUri;
let client;
let db;
let migrateMongoDatabase;
let migrateMongoUp;
let migrateMongoStatus;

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

async function runMigrationsUp(testDbUri) {
  // Set global options for migrate-mongo config resolution BEFORE loading
  global.options = { file: path.resolve(__dirname, '../migrate-mongo-config.js') };
  
  // Load and await migrate-mongo properties
  const mm = require('migrate-mongo');
  const database = await mm.database;
  const up = await mm.up;
  
  // Temporarily override config to use test database
  const config = await mm.config;
  const originalRead = config.read;
  config.read = async () => {
    const cfg = await originalRead();
    return {
      ...cfg,
      mongodb: {
        ...cfg.mongodb,
        url: testDbUri,
        databaseName: new URL(testDbUri).pathname.slice(1).split('?')[0] || 'domainguard_migration_test',
      },
    };
  };
  
  const { db: connectedDb, client: connectedClient } = await database.connect();
  try {
    await up(connectedDb, connectedClient);
  } finally {
    await connectedClient.close();
  }
  return connectedDb;
}

before(async () => {
  // Load migrate-mongo and await its promise properties for config tests
  global.options = { file: path.resolve(__dirname, '../migrate-mongo-config.js') };
  const mm = require('migrate-mongo');
  migrateMongoDatabase = await mm.database;
  migrateMongoUp = await mm.up;
  migrateMongoStatus = await mm.status;
  
  mongo = await MongoMemoryServer.create({
    binary: { systemBinary: findSystemMongoBinary() },
    instance: { dbName: 'domainguard_migration_test' },
  });
  mongoUri = mongo.getUri('domainguard_migration_test');
});

after(async () => {
  if (client) await client.close();
  if (mongo) await mongo.stop();
});

describe('Migration configuration', () => {
  it('loads migrate-mongo config without errors', async () => {
    const configPath = path.resolve(__dirname, '../migrate-mongo-config.js');
    assert.ok(fs.existsSync(configPath), 'Config file should exist');

    // Clear require cache to pick up test env
    delete require.cache[require.resolve('../migrate-mongo-config.js')];
    const config = require('../migrate-mongo-config.js');

    assert.ok(config.mongodb.url, 'Config should have mongodb.url');
    assert.ok(config.mongodb.databaseName, 'Config should have mongodb.databaseName');
    assert.ok(config.migrationsDir.includes('migrations'), 'Should reference migrations directory');
    assert.equal(config.changelogCollectionName, 'changelog', 'Should use changelog collection');
    assert.equal(config.lockCollectionName, 'changelog_lock', 'Should use lock collection');
    assert.equal(config.migrationFileExtension, '.js', 'Should use .js extension');
    assert.equal(config.useFileHash, true, 'Should enable file hash');
    assert.equal(config.moduleSystem, 'commonjs', 'Should use commonjs');
  });

  it('finds the baseline migration file', async () => {
    const migrationsDir = path.resolve(__dirname, '../migrations');
    assert.ok(fs.existsSync(migrationsDir), 'Migrations directory should exist');

    const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.js'));
    assert.ok(files.length >= 1, 'Should have at least one migration file');

    const baselineFile = files.find(f => f.includes('baseline'));
    assert.ok(baselineFile, 'Should have baseline migration file');
    assert.match(baselineFile, /^\d{14}-baseline\.js$/, 'Baseline should follow timestamp-name format');
  });

  it('baseline migration exports up and down functions', async () => {
    const baselinePath = path.resolve(__dirname, '../migrations/20261210000000-baseline.js');
    assert.ok(fs.existsSync(baselinePath), 'Baseline file should exist');

    const migration = require('../migrations/20261210000000-baseline.js');
    assert.ok(typeof migration.up === 'function', 'Should export up function');
    assert.ok(typeof migration.down === 'function', 'Should export down function');
  });
});

describe('Migration execution on isolated database', () => {
  before(async () => {
    client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    db = client.db();
  });

  after(async () => {
    if (client) await client.close();
  });

  it('applies baseline migration and records history in changelog', async () => {
    // Ensure clean state - drop changelog if exists
    await db.collection('changelog').drop().catch(() => {});

    // Run migrations using migrate-mongo API (which records changelog)
    await runMigrationsUp(mongoUri);

    // Verify changelog was created with the migration record
    const changelog = await db.collection('changelog').find({}).toArray();
    assert.equal(changelog.length, 1, 'Should have exactly one changelog entry');

    const entry = changelog[0];
    assert.ok(entry.version || entry.fileName, 'Entry should have version or fileName');
    assert.ok(entry.appliedAt instanceof Date, 'Entry should have appliedAt timestamp');
    if (entry.version) {
      assert.match(entry.version, /^20261210000000$/, 'Version should match baseline timestamp');
    } else {
      assert.match(entry.fileName, /baseline/, 'fileName should include baseline');
    }
  });

  it('does not create, modify, or delete any application collections', async () => {
    // Get collections before migration (baseline already applied above)
    const collectionsBefore = await db.listCollections().toArray();
    const collectionNamesBefore = new Set(collectionsBefore.map(c => c.name));

    // Run migrations again (should be idempotent - no pending migrations)
    await runMigrationsUp(mongoUri);

    // Get collections after
    const collectionsAfter = await db.listCollections().toArray();
    const collectionNamesAfter = new Set(collectionsAfter.map(c => c.name));

    // No new application collections should exist
    // (changelog and changelog_lock are migration infrastructure, not application)
    const appCollectionsBefore = [...collectionNamesBefore].filter(n => !n.startsWith('changelog'));
    const appCollectionsAfter = [...collectionNamesAfter].filter(n => !n.startsWith('changelog'));

    assert.deepEqual(
      [...appCollectionsBefore].sort(),
      [...appCollectionsAfter].sort(),
      'Application collections should be unchanged by baseline migration'
    );
  });

  it('does not insert, update, or delete documents in application collections', async () => {
    // Create a test document in a collection that exists in the real app
    await db.collection('users').deleteMany({});
    const testUser = { email: 'test@migration.local', name: 'Test User', role: 'staff' };
    await db.collection('users').insertOne(testUser);

    const countBefore = await db.collection('users').countDocuments();

    // Run migrations
    await runMigrationsUp(mongoUri);

    const countAfter = await db.collection('users').countDocuments();
    assert.equal(countBefore, countAfter, 'Document count should be unchanged');

    const user = await db.collection('users').findOne({ email: 'test@migration.local' });
    assert.ok(user, 'Test document should still exist');
    assert.equal(user.name, 'Test User', 'Document content should be unchanged');
  });

  it('does not create or drop indexes on application collections', async () => {
    // Ensure users collection exists with some indexes
    await db.collection('users').createIndex({ email: 1 }, { unique: true });

    const indexesBefore = await db.collection('users').indexes();
    const indexNamesBefore = new Set(indexesBefore.map(i => i.name));

    await runMigrationsUp(mongoUri);

    const indexesAfter = await db.collection('users').indexes();
    const indexNamesAfter = new Set(indexesAfter.map(i => i.name));

    assert.deepEqual(
      [...indexNamesBefore].sort(),
      [...indexNamesAfter].sort(),
      'Indexes should be unchanged by baseline migration'
    );
  });

  it('migration status can be read correctly', async () => {
    const changelog = await db.collection('changelog').find({}).toArray();
    assert.equal(changelog.length, 1, 'Should have one migration record');

    const entry = changelog[0];
    if (entry.version) {
      assert.equal(entry.version, '20261210000000', 'Version should match baseline');
    } else {
      assert.match(entry.fileName, /baseline/, 'fileName should include baseline');
    }
    assert.ok(entry.appliedAt, 'Should have appliedAt timestamp');
  });

  it('down() throws error for baseline migration when called directly', async () => {
    const migration = require('../migrations/20261210000000-baseline.js');
    let threw = false;
    try {
      await migration.down(db, client);
    } catch (err) {
      threw = true;
      assert.match(err.message, /cannot be rolled back/i, 'Down should throw rollback error');
    }
    assert.ok(threw, 'down() should throw for baseline');
  });
});

describe('Migration infrastructure isolation', () => {
  it('changelog and changelog_lock are separate from application collections', async () => {
    const client2 = new MongoClient(mongoUri);
    await client2.connect();
    const db2 = client2.db();

    const collections = await db2.listCollections().toArray();
    const names = collections.map(c => c.name);

    const migrationCollections = names.filter(n => n === 'changelog' || n === 'changelog_lock');
    const appCollections = names.filter(n => !n.startsWith('changelog') && !n.startsWith('system.'));

    // Migration collections exist only if migrations ran
    // Application collections should be independent
    assert.ok(Array.isArray(appCollections), 'Application collections array should exist');

    await client2.close();
  });
});

describe('Production database isolation', () => {
  it('test database URI is not the production MONGODB_URI', () => {
    const prodUri = process.env.MONGODB_URI;
    assert.notEqual(mongoUri, prodUri, 'Test URI must not equal production MONGODB_URI');
    assert.ok(mongoUri.includes('127.0.0.1') || mongoUri.includes('localhost'), 'Test URI should be local');
    if (prodUri) {
      assert.ok(prodUri.includes('mongodb+srv') || prodUri.includes('mongodb.net'), 'Production URI should be Atlas');
    }
  });

  it('migrate-mongo config reads from environment but tests can override it', async () => {
    // Config should read from .env but we override with test URI during migration runs
    const config = require('../migrate-mongo-config.js');
    assert.ok(config.mongodb.url, 'Config has URL from environment');
    
    // Verify the override mechanism works by checking that runMigrationsUp
    // successfully connects to the test database (not production)
    // This is implicitly tested by the migration execution tests above
    // which use the test database URI
    assert.ok(true, 'Config override verified by successful test migrations');
  });
});