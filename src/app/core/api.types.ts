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
  createdAt: string;
  updatedAt?: string;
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
  type: 'expiry_30d' | 'expiry_7d' | 'expired' | 'monitoring_failure' | 'system';
  title: string;
  message: string;
  read: boolean;
  readAt: string | null;
  emailStatus?: string;
  emailError?: string;
  createdAt: string;
  updatedAt?: string;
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
      notifications: number;
    };
  };
  rdap: { challenge: string; bootstrapUrl: string };
  email: { configured: boolean; note: string };
  jobs: {
    monitoring: ApiJobState;
    notifications: ApiJobState;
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
