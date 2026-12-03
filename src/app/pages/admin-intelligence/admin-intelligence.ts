import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService } from '../../core/data.service';
import type { ApiIntelligenceScan, ApiMeta } from '../../core/api.types';
import { formatDate, formatDateTime } from '../../core/utils';

type ScanStatus = 'all' | 'queued' | 'running' | 'completed' | 'partial' | 'failed';

@Component({
  selector: 'dg-admin-intelligence',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './admin-intelligence.html',
  styleUrl: './admin-intelligence.css',
})
export class AdminIntelligencePageComponent implements OnInit {
  scans = signal<ApiIntelligenceScan[]>([]);
  meta = signal<ApiMeta | undefined>(undefined);
  loading = signal(false);
  error = signal('');
  q = signal('');
  status = signal<ScanStatus>('all');
  workspaceId = signal('all');
  page = signal(1);
  readonly limit = 20;

  constructor(public data: DataService) {}

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    try {
      const result = await this.data.listAdminIntelligenceScans({
        page: this.page(),
        limit: this.limit,
        status: this.status() === 'all' ? undefined : this.status(),
        q: this.q().trim() || undefined,
        workspaceId: this.workspaceId() === 'all' ? undefined : this.workspaceId(),
      });
      this.scans.set(result.scans);
      this.meta.set(result.meta);
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Platform intelligence scans could not be loaded.',
      );
      this.scans.set([]);
      this.meta.set(undefined);
    } finally {
      this.loading.set(false);
    }
  }

  applyFilters(): Promise<void> {
    this.page.set(1);
    return this.load();
  }

  nextPage(): void {
    if (!this.meta()?.hasNextPage) return;
    this.page.update((value) => value + 1);
    void this.load();
  }

  previousPage(): void {
    if (!this.meta()?.hasPreviousPage) return;
    this.page.update((value) => Math.max(1, value - 1));
    void this.load();
  }

  workspace(id: string): string {
    return this.data.agencyById(id)?.name || 'Unknown workspace';
  }

  scanStatusLabel(status: string): string {
    if (status === 'queued') return 'Queued';
    if (status === 'running') return 'Scanning';
    if (status === 'completed') return 'Completed';
    if (status === 'partial') return 'Partial';
    if (status === 'failed') return 'Failed';
    return status;
  }

  duration(scan: ApiIntelligenceScan): string {
    if (!scan.startedAt) return '—';
    const end = scan.completedAt ? new Date(scan.completedAt).getTime() : Date.now();
    const seconds = Math.max(0, Math.round((end - new Date(scan.startedAt).getTime()) / 1000));
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }

  fmt = formatDate;
  fmtDT = formatDateTime;
}
