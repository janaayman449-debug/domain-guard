import type { Role } from './models';

export interface ApiMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: Array<{ field?: string; message?: string }>;
}

export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  meta?: ApiMeta;
  error?: ApiErrorBody;
  requestId?: string;
}

export interface ApiUser {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspaceId: string | null;
  status: 'Active' | 'Inactive';
  mustChangePassword?: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiWorkspace {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  status: 'Active' | 'Suspended';
  plan: string;
  ownerUserId?: string | null;
  whatsappNumber?: string;
  emailNotificationsEnabled?: boolean;
  whatsappNotificationsEnabled?: boolean;
  createdAt: string;
  updatedAt?: string;
  domainCount?: number;
  userCount?: number;
  clientCount?: number;
}

export interface ApiClient {
  id: string;
  workspaceId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  notes: string;
  domainCount?: number;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiDomain {
  id: string;
  workspaceId: string;
  clientId: string;
  client?: {
    id: string;
    name: string;
    company: string;
    email: string;
  } | null;
  workspace?: {
    id: string;
    name: string;
    status: string;
  } | null;
  name: string;
  registrar: string;
  expirationDate: string | null;
  expirationSource: string;
  expiryConfidence: 'verified' | 'unverified' | 'unknown';
  verificationStatus?: 'Verified' | 'Unverified';
  domainStatus: 'Active' | 'Expiring Soon' | 'Expired' | 'Unknown';
  monitoringStatus: 'Healthy' | 'Warning' | 'Failed' | 'Pending';
  renewalStatus: 'Upcoming' | 'Client Notified' | 'Awaiting Approval' | 'Payment Pending' | 'Renewed';
  renewalNotes: string;
  lastChecked?: string | null;
  lastCheckedAt?: string | null;
  lastCheckStatus?: 'success' | 'failed' | 'no_expiry' | null;
  lastCheckMessage?: string;
  sslStatus: 'Valid' | 'Expiring Soon' | 'Expired' | 'Invalid' | 'Unreachable' | 'Unknown';
  sslExpirationDate: string | null;
  sslIssuer: string;
  sslSubject: string;
  sslProtocol: string;
  sslFingerprintSha256: string;
  lastSslCheckedAt: string | null;
  lastSslMessage: string;
  lastSslErrorCode: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiSslCheck {
  id: string;
  workspaceId: string;
  domainId: string;
  domainName?: string | null;
  checkedAt: string;
  outcome: 'valid' | 'expiring' | 'expired' | 'invalid' | 'unreachable' | 'unknown';
  status: 'Valid' | 'Expiring Soon' | 'Expired' | 'Invalid' | 'Unreachable' | 'Unknown';
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  issuer: string;
  subject: string;
  fingerprintSha256: string;
  protocol: string;
  cipher: string;
  authorized: boolean;
  authorizationError: string;
  errorCode: string;
  message: string;
  durationMs: number;
  trigger: string;
  createdAt: string;
}

export interface ApiMonitoringCheck {
  id: string;
  workspaceId: string;
  domainId: string;
  domainName?: string | null;
  checkedAt: string;
  outcome: 'success' | 'failed' | 'no_expiry';
  source: string;
  rdapUrl?: string;
  httpStatus?: number | null;
  registrar?: string;
  expirationDate: string | null;
  confidence?: 'verified' | 'unverified' | 'unknown';
  errorCode?: string;
  message: string;
  durationMs?: number;
  trigger?: string;
  createdAt: string;
}

export interface ApiNotification {
  id: string;
  workspaceId: string;
  domainId: string | null;
  domainName?: string | null;
  type:
    | 'expiry_30d'
    | 'expiry_7d'
    | 'expired'
    | 'monitoring_failure'
    | 'ssl_30d'
    | 'ssl_7d'
    | 'ssl_expired'
    | 'ssl_invalid'
    | 'ssl_unreachable'
    | 'intelligence_registered'
    | 'intelligence_high_risk'
    | 'intelligence_registration_change'
    | 'intelligence_expiry'
    | 'intelligence_tls_expiry'
    | 'system';
  title: string;
  message: string;
  read: boolean;
  readAt: string | null;
  emailStatus?: string;
  emailError?: string;
  whatsappStatus?: string;
  whatsappError?: string;
  whatsappRecipients?: string[];
  whatsappMessageId?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiTestDeliveryResult {
  notification: ApiNotification;
  emailStatus: string;
  whatsappStatus: string;
  emailError: string;
  whatsappError: string;
}

export interface ApiRenewalRecord {
  id: string;
  workspaceId: string;
  domainId: string;
  fromStatus: string | null;
  toStatus: string;
  note: string;
  newExpirationDate: string | null;
  actorId: string;
  actorName: string;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiDashboard {
  stats: {
    totalDomains: number;
    totalClients: number;
    expiringDomains: number;
    expiredDomains: number;
    unknownExpiry: number;
    activeDomains: number;
    healthyDomains: number;
    monitoringFailed: number;
    sslExpiring: number;
    sslExpired: number;
    sslInvalid: number;
    sslUnreachable: number;
    sslHealthy: number;
    sslChecked: number;
    unreadNotifications: number;
  };
  renewals: Record<string, number>;
  recentMonitoring: ApiMonitoringCheck[];
  upcomingExpirations: Array<{
    id: string;
    name: string;
    expirationDate: string | null;
    daysRemaining: number | null;
    domainStatus: string;
    renewalStatus: string;
    client: { id: string; name: string; company: string } | null;
  }>;
  generatedAt: string;
}

export interface ApiAdminOverview {
  stats: {
    workspaces: number;
    activeWorkspaces: number;
    suspendedWorkspaces: number;
    users: number;
    superAdmins: number;
    owners: number;
    staff: number;
    clients: number;
    domains: number;
    checks24h: number;
    failedChecks24h: number;
    unreadNotifications: number;
  };
  domainsByStatus: Record<string, number>;
  recentWorkspaces: ApiWorkspace[];
  recentUsers: Array<ApiUser & { workspace?: string | null }>;
  generatedAt: string;
}

export interface ApiJobState {
  running: boolean;
  lastStartedAt: string | null;
  lastFinishedAt: string | null;
  lastResult: Record<string, unknown> | null;
  lastError: string | null;
}

export interface ApiSystemHealth {
  application: { status: string; uptimeSeconds: number };
  database: {
    status: string;
    latencyMs: number | null;
    error: string | null;
    counts: {
      workspaces: number;
      users: number;
      domains: number;
      monitoringChecks: number;
      sslChecks: number;
      notifications: number;
    };
  };
  rdap: { challenge: string; bootstrapUrl: string };
  ssl: { enabled: boolean; cron: string; challenge: string; note: string };
  email: { configured: boolean; note: string };
  whatsapp: { configured: boolean; provider: string; note: string };
  jobs: {
    monitoring: ApiJobState;
    notifications: ApiJobState;
    ssl: ApiJobState;
  };
  generatedAt: string;
}

export interface ApiPlatformReport {
  rows: Array<{
    workspaceId: string;
    workspace: string;
    status: string;
    plan: string;
    domains: number;
    active: number;
    expiring: number;
    expired: number;
    unknown: number;
    users: number;
  }>;
  totals: {
    domains: number;
    active: number;
    expiring: number;
    expired: number;
    unknown: number;
  };
  workspaceNames: Record<string, string>;
  generatedAt: string;
}

export interface ApiDomainReport {
  rows: Array<{
    id: string;
    domain: string;
    client: string;
    clientName: string;
    clientEmail: string;
    registrar: string;
    expirationDate: string | null;
    daysRemaining: number | null;
    domainStatus: string;
    monitoringStatus: string;
    renewalStatus: string;
    expiryConfidence: string;
    lastCheckedAt: string | null;
    sslStatus?: string;
    sslExpirationDate?: string | null;
    sslIssuer?: string;
    lastSslCheckedAt?: string | null;
  }>;
  summary: Record<string, number>;
  meta?: ApiMeta;
}

export interface ApiRenewalReport {
  rows: Array<{
    id: string;
    domain: string;
    client: string;
    expirationDate: string | null;
    daysRemaining: number | null;
    renewalStatus: string;
    renewalNotes: string;
    latestRenewalAt: string | null;
    latestRenewalActor: string;
  }>;
  summary: Record<string, number>;
  meta?: ApiMeta;
}

export interface ApiAuthResponse {
  token: string;
  user: ApiUser;
  workspace: ApiWorkspace | null;
}

export interface ApiMeResponse {
  user: ApiUser;
  workspace: ApiWorkspace | null;
}

export interface ApiWorkspaceResponse {
  workspace: ApiWorkspace;
}

export interface ApiTeamResponse {
  team: ApiUser[];
}

export interface ApiMonitoringSummary {
  checked: number;
  succeeded: number;
  failed: number;
  noExpiry: number;
  results: Array<{
    domainId: string;
    name: string;
    outcome: string;
    errorCode: string;
    message: string;
  }>;
  message?: string;
}

export interface ApiAuditLog {
  id: string;
  workspaceId: string | null;
  workspaceName?: string;
  actorId: string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string | null;
  entityLabel: string;
  description: string;
  metadata: Record<string, unknown>;
  ip: string;
  userAgent: string;
  createdAt: string;
}

export interface ApiClientShare {
  id: string;
  workspaceId: string;
  clientId: string;
  token: string;
  url: string;
  active: boolean;
  expiresAt: string;
  revokedAt: string | null;
  lastViewedAt: string | null;
  viewCount: number;
  createdAt: string;
}

export interface ApiSharedClientView {
  workspace: { name: string; ownerName: string };
  client: { name: string; company: string; email: string; phone: string };
  domains: Array<{
    name: string;
    registrar: string;
    expirationDate: string | null;
    daysRemaining: number | null;
    domainStatus: string;
    monitoringStatus: string;
    verificationStatus: string;
    sslStatus: string;
    sslExpirationDate: string | null;
  }>;
  expiresAt: string;
  generatedAt: string;
}

export interface ApiImportSummary {
  total: number;
  created: number;
  updated: number;
  failed: number;
  createdClients: number;
}

export interface ApiImportRowResult {
  row: number;
  name: string;
  status: 'created' | 'updated' | 'failed';
  message: string;
}

export interface ApiSslSummary {
  checked: number;
  valid: number;
  expiring: number;
  expired: number;
  invalid: number;
  unreachable: number;
  unknown: number;
  results: Array<{
    domainId: string;
    name: string;
    status: string;
    outcome: string;
    errorCode: string;
    message: string;
  }>;
  message?: string;
}

export type IntelligenceScanStatus = 'queued' | 'running' | 'completed' | 'partial' | 'failed';
export type IntelligenceRegistrationStatus =
  | 'Registered'
  | 'Unregistered'
  | 'Unknown'
  | 'Unsupported TLD'
  | 'Rate Limited'
  | 'Lookup Failed';
export type IntelligenceRiskLevel = 'Low' | 'Medium' | 'High' | 'Unknown';
export type IntelligenceSimilarityBand = 'High' | 'Medium' | 'Low';
export type IntelligenceTechnique =
  | 'substitution'
  | 'omission'
  | 'addition'
  | 'transposition'
  | 'homoglyph'
  | 'tld-variation'
  | 'keyword'
  | 'hyphenation';

export interface ApiIntelligenceOriginal {
  domain: string;
  registrationStatus: IntelligenceRegistrationStatus;
  registrar: string;
  creationDate: string | null;
  expirationDate: string | null;
  daysRemaining: number | null;
  rdapStatus: string;
  rdapCheckedAt: string | null;
  rdapMessage: string;
  tlsStatus: 'Valid' | 'Expiring Soon' | 'Expired' | 'Invalid' | 'Unreachable' | 'Unknown';
  tlsExpirationDate: string | null;
  tlsDaysRemaining: number | null;
  tlsIssuer: string;
  tlsCheckedAt: string | null;
  tlsMessage: string;
  tlsErrorCode: string;
}

export interface ApiIntelligenceScan {
  id: string;
  workspaceId: string;
  userId: string;
  domain: string;
  status: IntelligenceScanStatus;
  progress: {
    total: number;
    completed: number;
    rdapCompleted: number;
    tlsCompleted: number;
  };
  counts: {
    candidates: number;
    registered: number;
    unregistered: number;
    highRisk: number;
    suspicious: number;
    unknown: number;
  };
  original: ApiIntelligenceOriginal;
  options: { maxCandidates: number; includeTls: boolean };
  error: string;
  startedAt: string | null;
  completedAt: string | null;
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiIntelligenceCandidate {
  id: string;
  workspaceId: string;
  scanId: string;
  domain: string;
  unicodeDomain: string;
  similarityScore: number;
  similarityBand: IntelligenceSimilarityBand;
  detectionReasons: string[];
  techniques: IntelligenceTechnique[];
  registrationStatus: IntelligenceRegistrationStatus;
  registrar: string;
  creationDate: string | null;
  expirationDate: string | null;
  daysRemaining: number | null;
  rdap: {
    status: IntelligenceRegistrationStatus;
    errorCode: string;
    message: string;
    checkedAt: string | null;
    httpStatus: number | null;
    rdapUrl: string;
    rdapStatuses: string[];
  };
  tls: {
    status: 'Valid' | 'Expiring Soon' | 'Expired' | 'Invalid' | 'Unreachable' | 'Unknown';
    expirationDate: string | null;
    daysRemaining: number | null;
    issuer: string;
    checkedAt: string | null;
    errorCode: string;
    message: string;
    authorized: boolean;
    validFrom: string | null;
  };
  risk: {
    level: IntelligenceRiskLevel;
    score: number;
    reasons: string[];
    evidence: string[];
    classification:
      | 'Potential Lookalike'
      | 'Suspicious'
      | 'Registered'
      | 'Unregistered'
      | 'Unknown'
      | 'No Evidence of Malicious Activity';
  };
  lastCheckedAt: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface ApiIntelligenceScanResult {
  scan: ApiIntelligenceScan;
  duplicate: boolean;
}

export interface ApiPublicDomainLookup {
  domain: string;
  unicodeDomain: string;
  registrationStatus: IntelligenceRegistrationStatus;
  verificationStatus: string;
  verified: boolean;
  registrar: string;
  creationDate: string | null;
  expirationDate: string | null;
  daysRemaining: number | null;
  domainStatuses: string[];
  rdapStatus: string;
  rdapMessage: string;
  checkedAt: string | null;
  rdapUrl: string;
  source: 'RDAP';
}

export interface ApiPublicScanResponse {
  scan: ApiIntelligenceScan;
  candidates: ApiIntelligenceCandidate[];
}
