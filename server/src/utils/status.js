const DAY_MS = 24 * 60 * 60 * 1000;

function expirationDate(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function daysUntil(dateValue, now = new Date()) {
  const date = expirationDate(dateValue);
  if (!date) return null;
  const diff = date.getTime() - now.getTime();
  // Round up while future so "less than a day left" is 1, and round down once
  // past so a domain that expired two hours ago is -1 rather than 0.
  return diff >= 0 ? Math.ceil(diff / DAY_MS) : Math.floor(diff / DAY_MS);
}

function deriveDomainStatus(expiresAt, now = new Date()) {
  const date = expirationDate(expiresAt);
  if (!date) return 'Unknown';
  const days = daysUntil(date, now);
  if (date.getTime() <= now.getTime()) return 'Expired';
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
