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
const NOTIFICATION_TYPES = ['expiry_30d', 'expiry_7d', 'expired', 'monitoring_failure', 'system'];
const EMAIL_STATUSES = ['pending', 'sent', 'failed', 'not_configured'];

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
  NOTIFICATION_TYPES,
  EMAIL_STATUSES,
  RENEWAL_TRANSITIONS,
};
