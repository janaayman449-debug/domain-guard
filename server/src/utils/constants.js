const ROLES = Object.freeze({
  SUPER_ADMIN: 'super_admin',
  AGENCY_OWNER: 'agency_owner',
  STAFF: 'staff',
});

const WORKSPACE_STATUSES = ['Active', 'Suspended'];
const USER_STATUSES = ['Active', 'Inactive'];
const DOMAIN_STATUSES = ['Active', 'Expiring Soon', 'Expired', 'Unknown'];
const MONITORING_STATUSES = ['Healthy', 'Warning', 'Failed', 'Pending'];
const RENEWAL_STATUSES = ['Upcoming', 'Client Notified', 'Awaiting Approval', 'Payment Pending', 'Renewed'];
const EXPIRY_CONFIDENCE = ['verified', 'unverified', 'unknown'];
const MONITORING_OUTCOMES = ['success', 'failed', 'no_expiry'];
const SSL_STATUSES = ['Valid', 'Expiring Soon', 'Expired', 'Invalid', 'Unreachable', 'Unknown'];
const SSL_OUTCOMES = ['valid', 'expiring', 'expired', 'invalid', 'unreachable', 'unknown'];
const NOTIFICATION_TYPES = [
  'expiry_30d',
  'expiry_7d',
  'expired',
  'monitoring_failure',
  'ssl_30d',
  'ssl_7d',
  'ssl_expired',
  'ssl_invalid',
  'ssl_unreachable',
  'intelligence_registered',
  'intelligence_high_risk',
  'intelligence_registration_change',
  'intelligence_expiry',
  'intelligence_tls_expiry',
  'system',
];

const INTELLIGENCE_SCAN_STATUSES = ['queued', 'running', 'completed', 'partial', 'failed'];
const INTELLIGENCE_REGISTRATION_STATUSES = [
  'Registered',
  'Unregistered',
  'Unknown',
  'Unsupported TLD',
  'Rate Limited',
  'Lookup Failed',
];
const INTELLIGENCE_RISK_LEVELS = ['Low', 'Medium', 'High', 'Unknown'];
const INTELLIGENCE_TECHNIQUES = [
  'substitution',
  'omission',
  'addition',
  'transposition',
  'homoglyph',
  'tld-variation',
  'keyword',
  'hyphenation',
];
const INTELLIGENCE_SIMILARITY_BANDS = ['High', 'Medium', 'Low'];
const EMAIL_STATUSES = ['pending', 'sent', 'failed', 'not_configured'];
const WHATSAPP_STATUSES = ['pending', 'sent', 'failed', 'not_configured'];
const AUDIT_ACTIONS = [
  'workspace.updated',
  'workspace.status_changed',
  'client.created',
  'client.updated',
  'client.deleted',
  'client.share_created',
  'client.share_revoked',
  'domain.created',
  'domain.updated',
  'domain.deleted',
  'domain.imported',
  'domain.expiry_updated',
  'domain.checked',
  'domain.ssl_checked',
  'domain.ssl_bulk_checked',
  'domain.bulk_checked',
  'renewal.updated',
  'team.created',
  'team.updated',
  'team.deactivated',
  'user.status_changed',
  'job.monitoring_run',
  'job.ssl_run',
  'job.notifications_run',
  'notification.test_sent',
  'report.exported',
  'intelligence.scan_started',
  'intelligence.scan_completed',
  'intelligence.rescan_requested',
];

const RENEWAL_TRANSITIONS = Object.freeze({
  Upcoming: ['Client Notified'],
  'Client Notified': ['Awaiting Approval'],
  'Awaiting Approval': ['Payment Pending'],
  'Payment Pending': ['Renewed'],
  Renewed: [],
});

module.exports = {
  ROLES,
  WORKSPACE_STATUSES,
  USER_STATUSES,
  DOMAIN_STATUSES,
  MONITORING_STATUSES,
  RENEWAL_STATUSES,
  EXPIRY_CONFIDENCE,
  MONITORING_OUTCOMES,
  SSL_STATUSES,
  SSL_OUTCOMES,
  NOTIFICATION_TYPES,
  EMAIL_STATUSES,
  WHATSAPP_STATUSES,
  AUDIT_ACTIONS,
  RENEWAL_TRANSITIONS,
  INTELLIGENCE_SCAN_STATUSES,
  INTELLIGENCE_REGISTRATION_STATUSES,
  INTELLIGENCE_RISK_LEVELS,
  INTELLIGENCE_TECHNIQUES,
  INTELLIGENCE_SIMILARITY_BANDS,
};
