export type Role = 'super_admin' | 'agency_owner' | 'staff';
export type DomainStatus = 'Active' | 'Expiring Soon' | 'Expired' | 'Unknown';
export type VerificationStatus = 'Verified' | 'Unverified';
export type RenewalStatus = 'Upcoming' | 'Client Notified' | 'Awaiting Approval' | 'Payment Pending' | 'Renewed';
export type MonitoringStatus = 'Healthy' | 'Warning' | 'Failed' | 'Pending';
export type SslStatus = 'Valid' | 'Expiring Soon' | 'Expired' | 'Invalid' | 'Unreachable' | 'Unknown';
export type AgencyStatus = 'Active' | 'Suspended';
export type NotificationType =
  | '30-day'
  | '7-day'
  | 'expired'
  | 'monitoring-failure'
  | 'ssl-30-day'
  | 'ssl-7-day'
  | 'ssl-expired'
  | 'ssl-invalid'
  | 'ssl-unreachable'
  | 'intelligence-registered'
  | 'intelligence-high-risk'
  | 'intelligence-registration-change'
  | 'intelligence-expiry'
  | 'intelligence-tls-expiry'
  | 'system';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  workspaceId?: string | null;
  /** Backwards-compatible alias for workspaceId used by the tenant UI. */
  agencyId?: string | null;
  status: 'Active' | 'Inactive';
  joinDate: string;
  mustChangePassword?: boolean;
  lastLoginAt?: string | null;
}

export interface Agency {
  id: string;
  name: string;
  ownerName: string;
  email: string;
  status: AgencyStatus;
  plan: string;
  createdAt: string;
  domainCount: number;
  userCount: number;
  clientCount?: number;
  whatsappNumber?: string;
  emailNotificationsEnabled?: boolean;
  whatsappNotificationsEnabled?: boolean;
}

export interface Client {
  id: string;
  workspaceId?: string;
  agencyId: string;
  name: string;
  company: string;
  email: string;
  phone: string;
  notes: string;
  domainCount?: number;
  createdAt: string;
}

export interface MonitoringCheck {
  id: string;
  domainId: string;
  domainName?: string | null;
  date: string;
  result: 'Success' | 'Failed' | 'No Expiry';
  message: string;
  source: string;
  expirationDate?: string | null;
  confidence?: 'verified' | 'unverified' | 'unknown';
  httpStatus?: number | null;
  errorCode?: string;
  durationMs?: number;
}

export interface SslCheck {
  id: string;
  domainId: string;
  domainName?: string | null;
  date: string;
  status: SslStatus;
  outcome: string;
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
}

export interface Domain {
  id: string;
  workspaceId?: string;
  agencyId: string;
  clientId: string;
  clientName?: string;
  name: string;
  registrar: string;
  expirationDate: string | null;
  expirationSource: string;
  expirationSourceRaw?: string;
  expiryConfidence?: 'verified' | 'unverified' | 'unknown';
  monitoringStatus: MonitoringStatus;
  domainStatus: DomainStatus;
  verificationStatus: VerificationStatus;
  renewalStatus: RenewalStatus;
  lastChecked: string | null;
  lastCheckStatus?: 'success' | 'failed' | 'no_expiry' | null;
  lastCheckMessage?: string;
  sslStatus: SslStatus;
  sslExpirationDate: string | null;
  sslIssuer: string;
  sslSubject: string;
  sslProtocol: string;
  sslFingerprintSha256: string;
  lastSslCheckedAt: string | null;
  lastSslMessage: string;
  lastSslErrorCode: string;
  renewalNotes: string;
  history: MonitoringCheck[];
  sslHistory?: SslCheck[];
  createdAt?: string;
}

export interface AppNotification {
  id: string;
  agencyId?: string;
  workspaceId?: string;
  type: NotificationType;
  title: string;
  message: string;
  date: string;
  read: boolean;
  domainId?: string | null;
  domainName?: string;
  emailStatus?: string;
  emailError?: string;
  whatsappStatus?: string;
  whatsappError?: string;
}

export interface TeamMember {
  id: string;
  agencyId: string;
  workspaceId?: string;
  name: string;
  email: string;
  role: 'Agency Owner' | 'Staff Member';
  status: 'Active' | 'Inactive';
  joinDate: string;
  mustChangePassword?: boolean;
}

export interface RenewalEvent {
  id: string;
  domainId: string;
  status: RenewalStatus;
  fromStatus?: RenewalStatus | null;
  note: string;
  date: string;
  actor: string;
  newExpirationDate?: string | null;
}

export interface ReportRow {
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
  renewalNotes?: string;
  latestRenewalAt?: string | null;
  latestRenewalActor?: string;
}

export interface ReportResult {
  rows: ReportRow[];
  summary: Record<string, number>;
  meta?: {
    total: number;
    page: number;
    limit: number;
    pages: number;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
  };
}

export interface Toast {
  id: string;
  title: string;
  message: string;
  type: 'success' | 'error' | 'info';
}
