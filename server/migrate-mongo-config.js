// Migration configuration for DomainGuard
// Reads MongoDB connection from environment without exposing secrets

const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const config = {
  mongodb: {
    // URL is read from MONGODB_URI environment variable
    // Falls back to local development default if not set
    url: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/domainguard',

    // Database name is extracted from the connection string
    // If not in URI, defaults to 'domainguard'
    databaseName: (() => {
      try {
        const url = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/domainguard';
        const parsed = new URL(url);
        const dbName = parsed.pathname.slice(1).split('?')[0];
        return dbName || 'domainguard';
      } catch {
        return 'domainguard';
      }
    })(),

    options: {
      // Connection options - use driver defaults
      serverSelectionTimeoutMS: 10000,
    },
  },

  // Migrations directory - absolute path to avoid cwd resolution issues
  migrationsDir: path.resolve(__dirname, 'migrations'),

  // Collection for migration history (separate from application collections)
  changelogCollectionName: 'changelog',

  // Collection for distributed locking
  lockCollectionName: 'changelog_lock',

  // Lock TTL in seconds (0 = disabled)
  lockTtl: 300,

  // Migration file extension
  migrationFileExtension: '.js',

  // Enable file hash checksums for idempotency detection
  useFileHash: true,

  // Module system for migration files
  moduleSystem: 'commonjs',
};

module.exports = config;