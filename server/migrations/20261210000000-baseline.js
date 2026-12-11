// Baseline migration for DomainGuard
// Adoption date: 2026-12-10
// This migration represents the database's existing state at the time of migration tool adoption.
// It is a genuine NO-OP: no collections, indexes, or documents are created, modified, or deleted.

module.exports = {
  /**
   * @param db {import('mongodb').Db}
   * @param client {import('mongodb').MongoClient}
   * @returns {Promise<void>}
   */
  async up(db, client) {
    // NO-OP: Production database already has all collections and indexes
    // as defined by the current Mongoose models.
    // This migration exists solely to establish a baseline version in the changelog.
    // Do NOT create collections, indexes, or insert documents here.
  },

  /**
   * @param db {import('mongodb').Db}
   * @param client {import('mongodb').MongoClient}
   * @returns {Promise<void>}
   */
  async down(db, client) {
    // NO-OP: Baseline migration cannot be rolled back.
    // The database state before this migration is undefined (pre-migration-tool era).
    throw new Error('Baseline migration (20261210000000) cannot be rolled back');
  }
};