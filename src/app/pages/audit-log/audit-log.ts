import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { ApiAuditLog } from '../../core/api.types';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDateTime } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

const ACTIONS = [
  'workspace.updated', 'workspace.status_changed',
  'client.created', 'client.updated', 'client.deleted', 'client.share_created', 'client.share_revoked',
  'domain.created', 'domain.updated', 'domain.deleted', 'domain.imported', 'domain.expiry_updated',
  'domain.checked', 'domain.ssl_checked', 'domain.ssl_bulk_checked', 'domain.bulk_checked',
  'renewal.updated', 'team.created', 'team.updated', 'team.deactivated', 'user.status_changed',
  'job.monitoring_run', 'job.ssl_run', 'job.notifications_run', 'notification.test_sent', 'report.exported',
];

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './audit-log.html',
  styleUrl: './audit-log.css',
})
export class AuditLogPageComponent implements OnInit {
  logs = signal<ApiAuditLog[]>([]);
  loading = signal(false);
  page = signal(1);
  limit = 25;
  total = signal(0);
  q = signal('');
  action = signal('');
  entityType = signal('');
  admin = computed(() => this.auth.user()?.role === 'super_admin');
  pageCount = computed(() => Math.max(1, Math.ceil(this.total() / this.limit)));
  actions = ACTIONS;
  fmtDT = formatDateTime;
  constructor(private auth: AuthService, private data: DataService, private toast: ToastService) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(resetPage = false): Promise<void> {
    if (resetPage) this.page.set(1);
    this.loading.set(true);
    try {
      const result = await this.data.loadAuditLogs(
        {
          page: this.page(),
          limit: this.limit,
          q: this.q() || undefined,
          action: this.action() || undefined,
          entityType: this.entityType() || undefined,
        },
        this.admin(),
      );
      this.logs.set(result.logs);
      this.total.set(result.total);
    } catch (error) {
      this.toast.error('Audit log not loaded', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.loading.set(false);
    }
  }

  next(): void {
    if (this.page() * this.limit >= this.total()) return;
    this.page.update((value) => value + 1);
    void this.load();
  }

  previous(): void {
    if (this.page() <= 1) return;
    this.page.update((value) => value - 1);
    void this.load();
  }

  actionClass(action: string): string {
    if (action.includes('deleted') || action.includes('revoked') || action.includes('status_changed')) return 'expired';
    if (action.includes('created') || action.includes('imported') || action.includes('test_sent')) return 'active';
    if (action.includes('updated') || action.includes('checked')) return 'expiring-soon';
    return 'unknown';
  }

  actionLabel(action: string): string {
    const labels: Record<string, string> = {
      'workspace.updated': 'Workspace · Settings updated',
      'workspace.status_changed': 'Workspace · Status changed',
      'client.created': 'Client · Created',
      'client.updated': 'Client · Updated',
      'client.deleted': 'Client · Deleted',
      'client.share_created': 'Client · Share link created',
      'client.share_revoked': 'Client · Share link revoked',
      'domain.created': 'Domain · Created',
      'domain.updated': 'Domain · Updated',
      'domain.deleted': 'Domain · Deleted',
      'domain.imported': 'Domain · Imported',
      'domain.expiry_updated': 'Domain · Expiry updated',
      'domain.checked': 'Domain · RDAP checked',
      'domain.ssl_checked': 'Domain · TLS checked',
      'domain.ssl_bulk_checked': 'Domains · TLS bulk check',
      'domain.bulk_checked': 'Domains · RDAP bulk check',
      'renewal.updated': 'Renewal · Updated',
      'team.created': 'Team · Member added',
      'team.updated': 'Team · Member updated',
      'team.deactivated': 'Team · Member deactivated',
      'user.status_changed': 'User · Status changed',
      'job.monitoring_run': 'Job · Monitoring run',
      'job.ssl_run': 'Job · TLS run',
      'job.notifications_run': 'Job · Alert sweep',
      'notification.test_sent': 'Alert · Test sent',
      'report.exported': 'Report · Exported',
    };
    if (labels[action]) return labels[action];
    return action
      .replace(/[._]/g, ' ')
      .replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  metadataSummary(metadata: Record<string, unknown>): string {
    const entries = Object.entries(metadata || {}).filter(([, value]) => value !== null && value !== undefined && value !== '');
    if (!entries.length) return '—';
    return entries.slice(0, 4).map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : String(value)}`).join(' · ');
  }
}
