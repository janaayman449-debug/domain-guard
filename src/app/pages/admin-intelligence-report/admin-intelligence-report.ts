import { Component, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DataService } from '../../core/data.service';
import type { ApiIntelligenceCandidate, ApiIntelligenceScan, ApiMeta } from '../../core/api.types';
import { formatDate, formatDateTime } from '../../core/utils';

type CandidateFilter =
  | 'all'
  | 'registered'
  | 'unregistered'
  | 'high-similarity'
  | 'high-risk'
  | 'suspicious';

@Component({
  selector: 'dg-admin-intelligence-report',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './admin-intelligence-report.html',
  styleUrl: './admin-intelligence-report.css',
})
export class AdminIntelligenceReportPageComponent implements OnInit {
  scan = signal<ApiIntelligenceScan | null>(null);
  loading = signal(false);
  error = signal('');

  candidates = signal<ApiIntelligenceCandidate[]>([]);
  candidateMeta = signal<ApiMeta | undefined>(undefined);
  candidatesLoading = signal(false);
  filter = signal<CandidateFilter>('all');
  q = signal('');
  page = signal(1);
  readonly limit = 25;
  selected = signal<ApiIntelligenceCandidate | null>(null);

  private scanId = '';

  constructor(private route: ActivatedRoute, public data: DataService) {
    this.scanId = this.route.snapshot.paramMap.get('id') || '';
  }

  ngOnInit(): void {
    void this.load();
  }

  async load(): Promise<void> {
    if (!this.scanId) {
      this.error.set('A scan id is required to open this report.');
      return;
    }
    this.loading.set(true);
    this.error.set('');
    try {
      this.scan.set(await this.data.getAdminIntelligenceScan(this.scanId));
      await this.loadCandidates();
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'The scan report could not be loaded.',
      );
    } finally {
      this.loading.set(false);
    }
  }

  async loadCandidates(): Promise<void> {
    if (!this.scanId) return;
    this.candidatesLoading.set(true);
    try {
      const result = await this.data.getAdminIntelligenceCandidates(this.scanId, {
        page: this.page(),
        limit: this.limit,
        filter: this.filter() === 'all' ? undefined : this.filter(),
        q: this.q().trim() || undefined,
      });
      this.candidates.set(result.candidates);
      this.candidateMeta.set(result.meta);
    } catch (error) {
      this.error.set(
        error instanceof Error ? error.message : 'Candidate results could not be loaded.',
      );
    } finally {
      this.candidatesLoading.set(false);
    }
  }

  setFilter(value: CandidateFilter): Promise<void> {
    this.filter.set(value);
    this.page.set(1);
    return this.loadCandidates();
  }

  applySearch(): Promise<void> {
    this.page.set(1);
    return this.loadCandidates();
  }

  nextPage(): void {
    if (!this.candidateMeta()?.hasNextPage) return;
    this.page.update((value) => value + 1);
    void this.loadCandidates();
  }

  previousPage(): void {
    if (!this.candidateMeta()?.hasPreviousPage) return;
    this.page.update((value) => Math.max(1, value - 1));
    void this.loadCandidates();
  }

  viewCandidate(candidate: ApiIntelligenceCandidate): void {
    this.selected.set(candidate);
  }

  closeCandidate(): void {
    this.selected.set(null);
  }

  reasonSummary(candidate: ApiIntelligenceCandidate): string {
    return candidate.detectionReasons[0] || candidate.risk.reasons[0] || 'Candidate variation';
  }

  workspace(id: string): string {
    return this.data.agencyById(id)?.name || id;
  }

  progressPct(scan: ApiIntelligenceScan): number {
    return scan.progress.total
      ? Math.min(100, Math.round((scan.progress.completed / scan.progress.total) * 100))
      : 0;
  }

  scanStatusLabel(status: string): string {
    if (status === 'queued') return 'Queued';
    if (status === 'running') return 'Scanning';
    if (status === 'completed') return 'Completed';
    if (status === 'partial') return 'Partial results';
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

  tlsClass(status: string): string {
    if (status === 'Valid') return 'tls-valid';
    if (status === 'Expiring Soon') return 'tls-warning';
    if (status === 'Expired' || status === 'Invalid') return 'tls-danger';
    return 'tls-unknown';
  }

  regClass(status: string): string {
    return `reg-badge reg-${String(status || 'unknown').toLowerCase().replace(/\s+/g, '-')}`;
  }

  riskClass(level: string): string {
    return `risk-badge risk-${String(level || 'unknown').toLowerCase()}`;
  }

  fmt = formatDate;
  fmtDT = formatDateTime;
}
