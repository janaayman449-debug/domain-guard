import type {
  ApiClient,
  ApiDomain,
  ApiMonitoringCheck,
  ApiNotification,
  ApiRenewalRecord,
  ApiSslCheck,
  ApiUser,
  ApiWorkspace,
} from './api.types';
import type {
  Agency,
  AppNotification,
  Client,
  Domain,
  MonitoringCheck,
  RenewalEvent,
  RenewalStatus,
  SslCheck,
  TeamMember,
  User,
} from './models';

function idOf(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'object' && 'id' in value) return String((value as { id: unknown }).id);
  if (typeof value === 'object' && '_id' in value) return String((value as { _id: unknown })._id);
  return String(value);
}

export function sourceLabel(raw: string | undefined | null): string {
  switch (raw) {
    case 'rdap':
      return 'RDAP';
    case 'manual':
      return 'Manual entry';
    case 'renewal':
      return 'Renewal confirmation';
    case 'unknown':
      return 'Unknown';
    default:
      return raw ? String(raw) : 'Unknown';
  }
}

export function mapUser(api: ApiUser): User {
  const workspaceId = api.workspaceId ? String(api.workspaceId) : null;
  return {
    id: String(api.id),
    name: api.name,
    email: api.email,
    role: api.role,
    workspaceId,
    agencyId: workspaceId,
    status: api.status,
    joinDate: api.createdAt,
    mustChangePassword: api.mustChangePassword,
    lastLoginAt: api.lastLoginAt || null,
  };
}

export function mapWorkspace(api: ApiWorkspace): Agency {
  return {
    id: String(api.id),
    name: api.name,
    ownerName: api.ownerName || '',
    email: api.email || '',
    status: api.status,
    plan: api.plan || 'Starter',
    createdAt: api.createdAt,
    domainCount: Number(api.domainCount ?? 0),
    userCount: Number(api.userCount ?? 0),
    clientCount: Number(api.clientCount ?? 0),
    whatsappNumber: api.whatsappNumber || '',
    emailNotificationsEnabled: api.emailNotificationsEnabled !== false,
    whatsappNotificationsEnabled: api.whatsappNotificationsEnabled !== false,
  };
}

export function mapClient(api: ApiClient): Client {
  const workspaceId = String(api.workspaceId || '');
  return {
    id: String(api.id),
    workspaceId,
    agencyId: workspaceId,
    name: api.name,
    company: api.company,
    email: api.email || '',
    phone: api.phone || '',
    notes: api.notes || '',
    domainCount: Number(api.domainCount ?? 0),
    createdAt: api.createdAt,
  };
}

export function mapDomain(api: ApiDomain): Domain {
  const workspaceId = String(api.workspaceId || '');
  const client = api.client || null;
  return {
    id: String(api.id),
    workspaceId,
    agencyId: workspaceId,
    clientId: client ? String(client.id) : idOf(api.clientId),
    clientName: client?.company || client?.name || '',
    name: api.name,
    registrar: api.registrar || '',
    expirationDate: api.expirationDate || null,
    expirationSource: sourceLabel(api.expirationSource),
    expirationSourceRaw: api.expirationSource,
    expiryConfidence: api.expiryConfidence || 'unknown',
    monitoringStatus: api.monitoringStatus,
    domainStatus: api.domainStatus,
    verificationStatus:
      api.verificationStatus || (api.expiryConfidence === 'verified' ? 'Verified' : 'Unverified'),
    renewalStatus: api.renewalStatus,
    lastChecked: api.lastChecked || api.lastCheckedAt || null,
    lastCheckStatus: api.lastCheckStatus || null,
    lastCheckMessage: api.lastCheckMessage || '',
    sslStatus: api.sslStatus || 'Unknown',
    sslExpirationDate: api.sslExpirationDate || null,
    sslIssuer: api.sslIssuer || '',
    sslSubject: api.sslSubject || '',
    sslProtocol: api.sslProtocol || '',
    sslFingerprintSha256: api.sslFingerprintSha256 || '',
    lastSslCheckedAt: api.lastSslCheckedAt || null,
    lastSslMessage: api.lastSslMessage || '',
    lastSslErrorCode: api.lastSslErrorCode || '',
    renewalNotes: api.renewalNotes || '',
    history: [],
    sslHistory: [],
    createdAt: api.createdAt,
  };
}

export function mapCheck(api: ApiMonitoringCheck): MonitoringCheck {
  return {
    id: String(api.id),
    domainId: String(api.domainId),
    domainName: api.domainName || null,
    date: api.checkedAt || api.createdAt,
    result: api.outcome === 'success' ? 'Success' : api.outcome === 'no_expiry' ? 'No Expiry' : 'Failed',
    message: api.message || '',
    source: sourceLabel(api.source),
    expirationDate: api.expirationDate || null,
    confidence: api.confidence || 'unknown',
    httpStatus: api.httpStatus ?? null,
    errorCode: api.errorCode || '',
    durationMs: api.durationMs ?? 0,
  };
}

export function mapSslCheck(api: ApiSslCheck): SslCheck {
  return {
    id: String(api.id),
    domainId: String(api.domainId),
    domainName: api.domainName || null,
    date: api.checkedAt || api.createdAt,
    status: api.status || 'Unknown',
    outcome: api.outcome || 'unknown',
    validFrom: api.validFrom || null,
    validTo: api.validTo || null,
    daysRemaining: api.daysRemaining ?? null,
    issuer: api.issuer || '',
    subject: api.subject || '',
    fingerprintSha256: api.fingerprintSha256 || '',
    protocol: api.protocol || '',
    cipher: api.cipher || '',
    authorized: Boolean(api.authorized),
    authorizationError: api.authorizationError || '',
    errorCode: api.errorCode || '',
    message: api.message || '',
    durationMs: api.durationMs ?? 0,
  };
}

export function mapNotification(api: ApiNotification): AppNotification {
  const typeMap: Record<ApiNotification['type'], AppNotification['type']> = {
    expiry_30d: '30-day',
    expiry_7d: '7-day',
    expired: 'expired',
    monitoring_failure: 'monitoring-failure',
    ssl_30d: 'ssl-30-day',
    ssl_7d: 'ssl-7-day',
    ssl_expired: 'ssl-expired',
    ssl_invalid: 'ssl-invalid',
    ssl_unreachable: 'ssl-unreachable',
    intelligence_registered: 'intelligence-registered',
    intelligence_high_risk: 'intelligence-high-risk',
    intelligence_registration_change: 'intelligence-registration-change',
    intelligence_expiry: 'intelligence-expiry',
    intelligence_tls_expiry: 'intelligence-tls-expiry',
    system: 'system',
  };
  return {
    id: String(api.id),
    workspaceId: String(api.workspaceId || ''),
    agencyId: String(api.workspaceId || ''),
    type: typeMap[api.type] || 'system',
    title: api.title,
    message: api.message,
    date: api.createdAt,
    read: Boolean(api.read ?? api.readAt),
    domainId: api.domainId ? String(api.domainId) : null,
    domainName: api.domainName || undefined,
    emailStatus: api.emailStatus,
    emailError: api.emailError,
    whatsappStatus: api.whatsappStatus,
    whatsappError: api.whatsappError,
  };
}

export function mapTeamMember(api: ApiUser): TeamMember {
  const workspaceId = String(api.workspaceId || '');
  return {
    id: String(api.id),
    workspaceId,
    agencyId: workspaceId,
    name: api.name,
    email: api.email,
    role: api.role === 'agency_owner' ? 'Agency Owner' : 'Staff Member',
    status: api.status,
    joinDate: api.createdAt,
    mustChangePassword: api.mustChangePassword,
  };
}

export function mapRenewalRecord(api: ApiRenewalRecord): RenewalEvent {
  return {
    id: String(api.id),
    domainId: String(api.domainId),
    status: api.toStatus as RenewalStatus,
    fromStatus: (api.fromStatus as RenewalStatus | null) ?? null,
    note: api.note || '',
    date: api.createdAt,
    actor: api.actorName || 'User',
    newExpirationDate: api.newExpirationDate || null,
  };
}
