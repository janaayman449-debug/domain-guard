import { Injectable, computed, inject, signal } from '@angular/core';
import type {
  ApiAdminOverview,
  ApiAuditLog,
  ApiClient,
  ApiClientShare,
  ApiDashboard,
  ApiDomain,
  ApiDomainReport,
  ApiImportRowResult,
  ApiImportSummary,
  ApiIntelligenceCandidate,
  ApiIntelligenceScan,
  ApiIntelligenceScanResult,
  ApiMeResponse,
  ApiMeta,
  ApiMonitoringCheck,
  ApiMonitoringSummary,
  ApiNotification,
  ApiPlatformReport,
  ApiPublicDomainLookup,
  ApiPublicScanResponse,
  ApiRenewalRecord,
  ApiRenewalReport,
  ApiSslCheck,
  ApiSslSummary,
  ApiSystemHealth,
  ApiTestDeliveryResult,
  ApiUser,
  ApiWorkspace,
  ApiWorkspaceResponse,
} from './api.types';
import {
  mapCheck,
  mapClient,
  mapDomain,
  mapNotification,
  mapRenewalRecord,
  mapSslCheck,
  mapTeamMember,
  mapUser,
  mapWorkspace,
} from './api.mappers';
import { ApiError, ApiService, type QueryParams } from './api.service';
import type {
  Agency,
  AppNotification,
  Client,
  Domain,
  MonitoringCheck,
  RenewalEvent,
  RenewalStatus,
  ReportResult,
  ReportRow,
  Role,
  SslCheck,
  TeamMember,
  User,
} from './models';
import { downloadBlob } from './utils';

type ReportType = 'all' | 'expiring' | 'expired' | 'ssl' | 'renewal';

@Injectable({ providedIn: 'root' })
export class DataService {
  private readonly api = inject(ApiService);

  private readonly _workspace = signal<Agency | null>(null);
  private readonly _agencies = signal<Agency[]>([]);
  private readonly _users = signal<User[]>([]);
  private readonly _clients = signal<Client[]>([]);
  private readonly _domains = signal<Domain[]>([]);
  private readonly _notifications = signal<AppNotification[]>([]);
  private readonly _teamMembers = signal<TeamMember[]>([]);
  private readonly _monitoringChecks = signal<MonitoringCheck[]>([]);
  private readonly _renewalHistory = signal<Record<string, RenewalEvent[]>>({});
  private readonly _dashboard = signal<ApiDashboard | null>(null);
  private readonly _adminOverview = signal<ApiAdminOverview | null>(null);
  private readonly _adminHealth = signal<ApiSystemHealth | null>(null);
  private readonly _adminReport = signal<ApiPlatformReport | null>(null);
  private readonly _report = signal<ReportResult | null>(null);
  private readonly _loading = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _loadedRole = signal<Role | 'tenant' | null>(null);

  readonly workspace = this._workspace.asReadonly();
  readonly agencies = this._agencies.asReadonly();
  readonly users = this._users.asReadonly();
  readonly clients = this._clients.asReadonly();
  readonly domains = this._domains.asReadonly();
  readonly notifications = this._notifications.asReadonly();
  readonly teamMembers = this._teamMembers.asReadonly();
  readonly monitoringChecks = this._monitoringChecks.asReadonly();
  readonly dashboard = this._dashboard.asReadonly();
  readonly adminOverview = this._adminOverview.asReadonly();
  readonly adminHealth = this._adminHealth.asReadonly();
  readonly adminReport = this._adminReport.asReadonly();
  readonly report = this._report.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly loaded = computed(() => this._loadedRole() !== null);

  // ---------------------------------------------------------------- loading

  async ensureLoaded(role: Role, force = false): Promise<void> {
    const target: Role | 'tenant' = role === 'super_admin' ? 'super_admin' : 'tenant';
    if (!force && this._loadedRole() === target) return;
    try {
      if (target === 'super_admin') await this.loadAdminData();
      else await this.loadWorkspaceData();
    } catch {
      // The error signal carries the user-facing message; the shell renders it.
    }
  }

  async loadWorkspaceData(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const [workspaceResponse, clients, domains, checks, notifications, team, dashboardResponse] =
        await Promise.all([
          this.api.get<ApiWorkspaceResponse>('/workspace'),
          this.fetchAll<ApiClient>('/clients', 'clients'),
          this.fetchAll<ApiDomain>('/domains', 'domains'),
          this.fetchAll<ApiMonitoringCheck>('/monitoring/checks', 'checks', { limit: 200 }),
          this.fetchAll<ApiNotification>('/notifications', 'notifications'),
          this.fetchAll<ApiUser>('/team', 'team'),
          this.api.get<{ dashboard: ApiDashboard; workspace: ApiWorkspace }>('/dashboard/summary'),
        ]);

      const workspace = mapWorkspace(dashboardResponse.data.workspace || workspaceResponse.data.workspace);
      const mappedChecks = checks.map(mapCheck);
      const checksByDomain = new Map<string, MonitoringCheck[]>();
      for (const check of mappedChecks) {
        const list = checksByDomain.get(check.domainId) || [];
        list.push(check);
        checksByDomain.set(check.domainId, list);
      }

      const mappedDomains = domains.map((raw) => {
        const domain = mapDomain(raw);
        domain.history = (checksByDomain.get(domain.id) || []).slice(0, 50);
        return domain;
      });

      this._workspace.set(workspace);
      this._agencies.set([workspace]);
      this._clients.set(clients.map(mapClient));
      this._domains.set(mappedDomains);
      this._monitoringChecks.set(mappedChecks);
      this._notifications.set(notifications.map(mapNotification));
      this._teamMembers.set(team.map(mapTeamMember));
      this._dashboard.set(dashboardResponse.data.dashboard);
      this._loadedRole.set('tenant');
    } catch (error) {
      this._error.set(this.messageOf(error));
      throw error;
    } finally {
      this._loading.set(false);
    }
  }

  async loadAdminData(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const [overview, health, report, workspaces, users, domains] = await Promise.all([
        this.api.get<ApiAdminOverview>('/admin/overview'),
        this.api.get<ApiSystemHealth>('/admin/system-health'),
        this.api.get<ApiPlatformReport>('/admin/reports'),
        this.fetchAll<ApiWorkspace>('/admin/workspaces', 'workspaces'),
        this.fetchAll<ApiUser>('/admin/users', 'users'),
        this.fetchAll<ApiDomain>('/admin/domains', 'domains'),
      ]);

      this._adminOverview.set(overview.data);
      this._adminHealth.set(health.data);
      this._adminReport.set(report.data);
      this._agencies.set(workspaces.map(mapWorkspace));
      this._users.set(users.map(mapUser));
      this._domains.set(domains.map(mapDomain));
      this._workspace.set(null);
      this._clients.set([]);
      this._teamMembers.set([]);
      this._notifications.set([]);
      this._monitoringChecks.set([]);
      this._loadedRole.set('super_admin');
    } catch (error) {
      this._error.set(this.messageOf(error));
      throw error;
    } finally {
      this._loading.set(false);
    }
  }

  async refreshWorkspace(): Promise<void> {
    await this.loadWorkspaceData();
  }

  async refreshAdmin(): Promise<void> {
    await this.loadAdminData();
  }

  clear(): void {
    this._workspace.set(null);
    this._agencies.set([]);
    this._users.set([]);
    this._clients.set([]);
    this._domains.set([]);
    this._notifications.set([]);
    this._teamMembers.set([]);
    this._monitoringChecks.set([]);
    this._renewalHistory.set({});
    this._dashboard.set(null);
    this._adminOverview.set(null);
    this._adminHealth.set(null);
    this._adminReport.set(null);
    this._report.set(null);
    this._error.set(null);
    this._loadedRole.set(null);
  }

  // ------------------------------------------------------------- query view

  clientsForAgency(agencyId: string): Client[] {
    return this._clients().filter((client) => !agencyId || client.agencyId === agencyId);
  }

  domainsForAgency(agencyId: string): Domain[] {
    return this._domains().filter((domain) => !agencyId || domain.agencyId === agencyId);
  }

  teamForAgency(agencyId: string): TeamMember[] {
    return this._teamMembers().filter((member) => !agencyId || member.agencyId === agencyId);
  }

  notificationsFor(_user: User | null): AppNotification[] {
    return this._notifications();
  }

  domainById(id: string): Domain | undefined {
    return this._domains().find((domain) => domain.id === id);
  }

  clientById(id: string): Client | undefined {
    return this._clients().find((client) => client.id === id);
  }

  agencyById(id: string): Agency | undefined {
    return this._agencies().find((agency) => agency.id === id);
  }

  renewalEventsForDomain(domainId: string): RenewalEvent[] {
    return (this._renewalHistory()[domainId] || [])
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  // ------------------------------------------------------------------ clients

  async addClient(payload: {
    name: string;
    company: string;
    email: string;
    phone?: string;
    notes?: string;
  }): Promise<Client> {
    const response = await this.api.post<{ client: ApiClient }>('/clients', payload);
    const client = mapClient(response.data.client);
    this._clients.update((items) => [client, ...items]);
    this._workspace.update((workspace) =>
      workspace ? { ...workspace, clientCount: (workspace.clientCount || 0) + 1 } : workspace,
    );
    return client;
  }

  async updateClient(
    id: string,
    payload: Partial<Pick<Client, 'name' | 'company' | 'email' | 'phone' | 'notes'>>,
  ): Promise<Client> {
    const response = await this.api.put<{ client: ApiClient }>(`/clients/${id}`, payload);
    const client = mapClient(response.data.client);
    this._clients.update((items) => items.map((item) => (item.id === id ? client : item)));
    return client;
  }

  async deleteClient(id: string): Promise<void> {
    await this.api.delete<{ message: string }>(`/clients/${id}`, { cascade: true });
    this._clients.update((items) => items.filter((item) => item.id !== id));
    this._domains.update((items) => items.filter((item) => item.clientId !== id));
  }

  // ------------------------------------------------------------------ domains

  async addDomain(payload: {
    name: string;
    clientId: string;
    registrar?: string;
    expirationDate?: string | null;
    renewalStatus?: RenewalStatus;
    renewalNotes?: string;
  }): Promise<Domain> {
    const response = await this.api.post<{ domain: ApiDomain }>('/domains', payload);
    const domain = mapDomain(response.data.domain);
    this._domains.update((items) => [domain, ...items]);
    return domain;
  }

  async updateDomain(
    id: string,
    payload: {
      name?: string;
      clientId?: string;
      registrar?: string;
      expirationDate?: string | null;
      renewalNotes?: string;
    },
  ): Promise<Domain> {
    const response = await this.api.put<{ domain: ApiDomain }>(`/domains/${id}`, payload);
    const updated = mapDomain(response.data.domain);
    const existing = this.domainById(id);
    updated.history = existing?.history || [];
    updated.sslHistory = existing?.sslHistory || [];
    this._domains.update((items) => items.map((item) => (item.id === id ? updated : item)));
    return updated;
  }

  async deleteDomain(id: string): Promise<void> {
    await this.api.delete<{ message: string }>(`/domains/${id}`);
    this._domains.update((items) => items.filter((item) => item.id !== id));
  }

  async checkDomain(id: string): Promise<{ outcome: string; message: string }> {
    try {
      const response = await this.api.post<{
        domain: ApiDomain;
        check: ApiMonitoringCheck;
        outcome: string;
        message: string;
      }>(`/domains/${id}/check`);
      await this.loadWorkspaceData();
      return { outcome: response.data.outcome, message: response.data.message };
    } catch (error) {
      await this.loadWorkspaceData().catch(() => undefined);
      throw error;
    }
  }

  async checkAllDomains(): Promise<ApiMonitoringSummary> {
    const response = await this.api.post<ApiMonitoringSummary>('/domains/check-all');
    await this.loadWorkspaceData();
    return response.data;
  }

  async loadAuditLogs(params: QueryParams = {}, admin = false): Promise<{
    logs: ApiAuditLog[];
    total: number;
    page: number;
    limit: number;
  }> {
    const response = await this.api.get<{ logs: ApiAuditLog[] }>(
      admin ? '/admin/audit-logs' : '/audit-logs',
      params,
    );
    return {
      logs: response.data.logs,
      total: response.meta?.total ?? response.data.logs.length,
      page: response.meta?.page ?? 1,
      limit: response.meta?.limit ?? 25,
    };
  }

  async loadClientShares(clientId: string): Promise<ApiClientShare[]> {
    const response = await this.api.get<{ shares: ApiClientShare[] }>(`/shares/clients/${clientId}`);
    return response.data.shares;
  }

  async createClientShare(clientId: string, expiresInDays: number): Promise<ApiClientShare> {
    const response = await this.api.post<{ share: ApiClientShare }>(`/shares/clients/${clientId}`, {
      expiresInDays,
    });
    return response.data.share;
  }

  async revokeClientShare(shareId: string): Promise<ApiClientShare> {
    const response = await this.api.delete<{ share: ApiClientShare }>(`/shares/${shareId}`);
    return response.data.share;
  }

  async importDomains(csv: string): Promise<{ summary: ApiImportSummary; results: ApiImportRowResult[] }> {
    const response = await this.api.post<{ summary: ApiImportSummary; results: ApiImportRowResult[] }>(
      '/domains/import',
      { csv },
    );
    await this.loadWorkspaceData();
    return response.data;
  }

  async checkSsl(id: string): Promise<{ status: string; outcome: string; message: string }> {
    const response = await this.api.post<{
      domain: ApiDomain;
      check: ApiSslCheck;
      status: string;
      outcome: string;
      message: string;
    }>(`/domains/${id}/ssl-check`);
    await this.loadWorkspaceData();
    return {
      status: response.data.status,
      outcome: response.data.outcome,
      message: response.data.message,
    };
  }

  async checkAllSsl(): Promise<ApiSslSummary> {
    const response = await this.api.post<ApiSslSummary>('/domains/check-ssl-all');
    await this.loadWorkspaceData();
    return response.data;
  }

  async loadSslChecks(domainId: string): Promise<SslCheck[]> {
    const response = await this.api.get<{ checks: ApiSslCheck[] }>(`/domains/${domainId}/ssl-checks`, {
      limit: 50,
    });
    const checks = response.data.checks.map(mapSslCheck);
    this._domains.update((items) =>
      items.map((item) => (item.id === domainId ? { ...item, sslHistory: checks } : item)),
    );
    return checks;
  }

  async updateWorkspaceSettings(payload: {
    name?: string;
    ownerName?: string;
    email?: string;
    whatsappNumber?: string;
    emailNotificationsEnabled?: boolean;
    whatsappNotificationsEnabled?: boolean;
  }): Promise<Agency> {
    const response = await this.api.patch<ApiWorkspaceResponse>('/workspace', payload);
    const workspace = mapWorkspace(response.data.workspace);
    this._workspace.set(workspace);
    this._agencies.update((items) =>
      items.map((item) => (item.id === workspace.id ? { ...item, ...workspace } : item)),
    );
    return workspace;
  }

  // ----------------------------------------------------------------- renewals

  async loadRenewalHistory(domainId: string): Promise<RenewalEvent[]> {
    const response = await this.api.get<{ history: ApiRenewalRecord[] }>(`/renewals/${domainId}/history`);
    const events = response.data.history.map(mapRenewalRecord);
    this._renewalHistory.update((current) => ({ ...current, [domainId]: events }));
    return events;
  }

  async updateRenewal(
    domainId: string,
    status: RenewalStatus,
    note: string,
    newExpirationDate?: string | null,
  ): Promise<Domain> {
    const response = await this.api.put<{ domain: ApiDomain; record: ApiRenewalRecord }>(
      `/renewals/${domainId}`,
      {
        status,
        note,
        ...(newExpirationDate ? { newExpirationDate } : {}),
      },
    );
    const domain = mapDomain(response.data.domain);
    const existing = this.domainById(domainId);
    domain.history = existing?.history || [];
    domain.sslHistory = existing?.sslHistory || [];
    this._domains.update((items) => items.map((item) => (item.id === domainId ? domain : item)));
    const record = mapRenewalRecord(response.data.record);
    this._renewalHistory.update((current) => ({
      ...current,
      [domainId]: [record, ...(current[domainId] || [])],
    }));
    return domain;
  }

  // ------------------------------------------------------------ notifications

  async sendTestNotification(): Promise<{
    notification: AppNotification;
    emailStatus: string;
    whatsappStatus: string;
    emailError: string;
    whatsappError: string;
  }> {
    const response = await this.api.post<ApiTestDeliveryResult>('/notifications/test');
    const notification = mapNotification(response.data.notification);
    this._notifications.update((items) => [
      notification,
      ...items.filter((item) => item.id !== notification.id),
    ]);
    return { ...response.data, notification };
  }

  async markNotificationRead(id: string): Promise<void> {
    await this.api.put<{ notification: ApiNotification }>(`/notifications/${id}/read`);
    this._notifications.update((items) =>
      items.map((item) => (item.id === id ? { ...item, read: true } : item)),
    );
  }

  async markAllNotificationsRead(): Promise<number> {
    const response = await this.api.put<{ modified: number }>('/notifications/read-all');
    this._notifications.update((items) => items.map((item) => ({ ...item, read: true })));
    return response.data.modified;
  }

  async deleteNotification(id: string): Promise<void> {
    await this.api.delete<{ message: string }>(`/notifications/${id}`);
    this._notifications.update((items) => items.filter((item) => item.id !== id));
  }

  async refreshNotifications(): Promise<void> {
    const notifications = await this.fetchAll<ApiNotification>('/notifications', 'notifications');
    this._notifications.set(notifications.map(mapNotification));
  }

  // --------------------------------------------------------------------- team

  async addTeamMember(payload: {
    name: string;
    email: string;
    password: string;
    role: 'agency_owner' | 'staff';
    status?: 'Active' | 'Inactive';
  }): Promise<TeamMember> {
    const response = await this.api.post<{ member: ApiUser }>('/team', payload);
    const member = mapTeamMember(response.data.member);
    this._teamMembers.update((items) => [member, ...items]);
    return member;
  }

  async updateTeamMember(
    id: string,
    payload: Partial<Pick<TeamMember, 'name' | 'status'>> & { role?: 'agency_owner' | 'staff' },
  ): Promise<TeamMember> {
    const response = await this.api.put<{ member: ApiUser }>(`/team/${id}`, payload);
    const member = mapTeamMember(response.data.member);
    this._teamMembers.update((items) => items.map((item) => (item.id === id ? member : item)));
    return member;
  }

  async deactivateTeamMember(id: string): Promise<TeamMember> {
    const response = await this.api.delete<{ member: ApiUser }>(`/team/${id}`);
    const member = mapTeamMember(response.data.member);
    this._teamMembers.update((items) => items.map((item) => (item.id === id ? member : item)));
    return member;
  }

  // -------------------------------------------------------------------- admin

  async setAgencyStatus(id: string, status: Agency['status']): Promise<void> {
    const response = await this.api.patch<{ workspace: ApiWorkspace }>(`/admin/workspaces/${id}/status`, {
      status,
    });
    const workspace = mapWorkspace(response.data.workspace);
    this._agencies.update((items) =>
      items.map((item) =>
        item.id === id
          ? { ...item, status: workspace.status, domainCount: item.domainCount, userCount: item.userCount }
          : item,
      ),
    );
  }

  async setUserStatus(id: string, status: User['status']): Promise<void> {
    const response = await this.api.patch<{ user: ApiUser }>(`/admin/users/${id}/status`, { status });
    const user = mapUser(response.data.user);
    this._users.update((items) => items.map((item) => (item.id === id ? user : item)));
  }

  async runPlatformMonitoring(limit = 100): Promise<ApiMonitoringSummary> {
    const response = await this.api.post<{ summary: ApiMonitoringSummary }>('/admin/jobs/monitoring', {
      limit,
    });
    await this.loadAdminData();
    return response.data.summary;
  }

  async runPlatformSsl(limit = 100): Promise<ApiSslSummary> {
    const response = await this.api.post<{ summary: ApiSslSummary }>('/admin/jobs/ssl', { limit });
    await this.loadAdminData();
    return response.data.summary;
  }

  async runNotificationJob(): Promise<Record<string, number>> {
    const response = await this.api.post<{ summary: Record<string, number> }>('/admin/jobs/notifications');
    await this.loadAdminData();
    return response.data.summary;
  }

  async listAdminIntelligenceScans(
    params: QueryParams = {},
  ): Promise<{ scans: ApiIntelligenceScan[]; meta?: ApiMeta }> {
    const response = await this.api.get<{ scans: ApiIntelligenceScan[] }>(
      '/admin/intelligence/scans',
      params,
    );
    return { scans: response.data.scans, meta: response.meta };
  }

  async getAdminIntelligenceScan(id: string): Promise<ApiIntelligenceScan> {
    const response = await this.api.get<{ scan: ApiIntelligenceScan }>(
      `/admin/intelligence/scans/${id}`,
    );
    return response.data.scan;
  }

  async getAdminIntelligenceCandidates(
    scanId: string,
    params: QueryParams = {},
  ): Promise<{ candidates: ApiIntelligenceCandidate[]; meta?: ApiMeta }> {
    const response = await this.api.get<{ candidates: ApiIntelligenceCandidate[] }>(
      `/admin/intelligence/scans/${scanId}/candidates`,
      params,
    );
    return { candidates: response.data.candidates, meta: response.meta };
  }

  // ------------------------------------------------------------------ reports

  async loadReport(type: ReportType): Promise<ReportResult> {
    const endpoint = type === 'renewal'
      ? '/reports/renewals'
      : type === 'all'
        ? '/reports/domains'
        : `/reports/${type}`;
    const response = await this.api.get<{
      report: ApiDomainReport | ApiRenewalReport;
    }>(endpoint, { limit: 500 });
    const rows = response.data.report.rows.map((raw) => {
      const row = raw as unknown as Partial<ReportRow> & { id: string; domain: string };
      return {
        id: String(row.id),
        domain: row.domain,
        client: row.client || '',
        clientName: row.clientName || '',
        clientEmail: row.clientEmail || '',
        registrar: row.registrar || '',
        expirationDate: row.expirationDate || null,
        daysRemaining: row.daysRemaining ?? null,
        domainStatus: row.domainStatus || '',
        monitoringStatus: row.monitoringStatus || '',
        renewalStatus: row.renewalStatus || '',
        expiryConfidence: row.expiryConfidence || '',
        lastCheckedAt: row.lastCheckedAt || null,
        sslStatus: row.sslStatus || 'Unknown',
        sslExpirationDate: row.sslExpirationDate || null,
        sslIssuer: row.sslIssuer || '',
        lastSslCheckedAt: row.lastSslCheckedAt || null,
        renewalNotes: row.renewalNotes || '',
        latestRenewalAt: row.latestRenewalAt || null,
        latestRenewalActor: row.latestRenewalActor || '',
      } satisfies ReportRow;
    });
    const result: ReportResult = {
      rows,
      summary: response.data.report.summary || {},
      meta: response.meta,
    };
    this._report.set(result);
    return result;
  }

  async exportReport(type: ReportType): Promise<void> {
    const endpointType = type === 'renewal' ? 'renewals' : type;
    const blob = await this.api.download(`/reports/export/${endpointType}`);
    downloadBlob(`domainguard-${type}-report-${new Date().toISOString().slice(0, 10)}.csv`, blob);
  }

  // --------------------------------------------------------- domain intelligence

  async startIntelligenceScan(
    domain: string,
    options: { maxCandidates?: number; includeTls?: boolean } = {},
  ): Promise<ApiIntelligenceScanResult> {
    const response = await this.api.post<ApiIntelligenceScanResult>('/intelligence/scan', {
      domain,
      ...options,
    });
    return response.data;
  }

  async listIntelligenceScans(params: QueryParams = {}): Promise<{
    scans: ApiIntelligenceScan[];
    meta?: ApiMeta;
  }> {
    const response = await this.api.get<{ scans: ApiIntelligenceScan[] }>('/intelligence/scans', params);
    return { scans: response.data.scans || [], meta: response.meta };
  }

  async getIntelligenceScan(id: string): Promise<ApiIntelligenceScan> {
    const response = await this.api.get<{ scan: ApiIntelligenceScan }>(`/intelligence/scans/${id}`);
    return response.data.scan;
  }

  async getIntelligenceCandidates(
    scanId: string,
    params: QueryParams = {},
  ): Promise<{ candidates: ApiIntelligenceCandidate[]; meta?: ApiMeta }> {
    const response = await this.api.get<{ candidates: ApiIntelligenceCandidate[] }>(
      `/intelligence/scans/${scanId}/candidates`,
      params,
    );
    return { candidates: response.data.candidates || [], meta: response.meta };
  }

  async getIntelligenceCandidate(id: string): Promise<ApiIntelligenceCandidate> {
    const response = await this.api.get<{ candidate: ApiIntelligenceCandidate }>(
      `/intelligence/candidates/${id}`,
    );
    return response.data.candidate;
  }

  async rescanIntelligenceScan(id: string): Promise<ApiIntelligenceScanResult> {
    const response = await this.api.post<ApiIntelligenceScanResult>(
      `/intelligence/scans/${id}/rescan`,
    );
    return response.data;
  }

  // ------------------------------------------------------- public domain tools

  async publicDomainLookup(domain: string): Promise<ApiPublicDomainLookup> {
    const response = await this.api.get<{ lookup: ApiPublicDomainLookup }>(
      '/public/domain-lookup',
      { domain },
    );
    return response.data.lookup;
  }

  async startPublicIntelligenceScan(
    domain: string,
    options: { maxCandidates?: number; includeTls?: boolean } = {},
  ): Promise<ApiIntelligenceScan> {
    const response = await this.api.post<{ scan: ApiIntelligenceScan }>(
      '/public/intelligence/scan',
      { domain, ...options },
    );
    return response.data.scan;
  }

  async getPublicIntelligenceScan(id: string): Promise<ApiPublicScanResponse> {
    const response = await this.api.get<ApiPublicScanResponse>(
      `/public/intelligence/scans/${id}`,
    );
    return response.data;
  }

  // ------------------------------------------------------------------ utils

  private async fetchAll<T>(path: string, key: string, params: QueryParams = {}): Promise<T[]> {
    const items: T[] = [];
    const limit = Number(params['limit'] || 100);
    for (let page = 1; page <= 100; page += 1) {
      const response = await this.api.get<Record<string, T[]>>(path, {
        ...params,
        page,
        limit,
      });
      const chunk = response.data[key];
      if (Array.isArray(chunk)) items.push(...chunk);
      if (!response.meta?.hasNextPage) break;
    }
    return items;
  }

  private messageOf(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    if (error instanceof Error) return error.message;
    return 'Unable to load data from the DomainGuard API.';
  }
}
