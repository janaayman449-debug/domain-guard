const DAY_MS = 24 * 60 * 60 * 1000;

function expirationDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysUntil(dateValue, now = new Date()) {
  const date = expirationDate(dateValue);
  if (!date) return null;
  return Math.ceil((date.getTime() - now.getTime()) / DAY_MS);
}

function deriveDomainStatus(expiresAt, now = new Date()) {
  const days = daysUntil(expiresAt, now);
  if (days === null) return 'Unknown';
  if (days < 0) return 'Expired';
  if (days <= 30) return 'Expiring Soon';
  return 'Active';
}

function deriveMonitoringStatus({ domainStatus, expiryConfidence, lastCheckStatus }) {
  if (lastCheckStatus === 'failed') return 'Failed';
  if (!domainStatus || domainStatus === 'Unknown') return 'Pending';
  if (domainStatus === 'Expired') return 'Failed';
  if (domainStatus === 'Expiring Soon' || lastCheckStatus === 'no_expiry') return 'Warning';
  if (expiryConfidence !== 'verified') return 'Warning';
  return 'Healthy';
}

module.exports = {
  DAY_MS,
  expirationDate,
  daysUntil,
  deriveDomainStatus,
  deriveMonitoringStatus,
};
