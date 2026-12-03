import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { ToastService } from '../../core/toast.service';
import type {
  ApiIntelligenceCandidate,
  ApiIntelligenceScan,
  ApiMeta,
} from '../../core/api.types';
import { downloadCsv, formatDate, formatDateTime } from '../../core/utils';
import { IntelligenceSearchComponent } from '../../components/intelligence-search/intelligence-search';

type CandidateFilter = 'all' | 'registered' | 'unregistered' | 'high-similarity' | 'high-risk' | 'suspicious';

interface ScanComparison {
  previous: ApiIntelligenceScan;
  candidates: number;
  registered: number;
  highRisk: number;
}

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, IntelligenceSearchComponent],
  templateUrl: './intelligence.html',
  styleUrl: './intelligence.css',
})
export class IntelligencePageComponent implements OnInit, OnDestroy {
  scan = signal<ApiIntelligenceScan | null>(null);
  candidates = signal<ApiIntelligenceCandidate[]>([]);
  candidateMeta = signal<ApiMeta | undefined>(undefined);
  history = signal<ApiIntelligenceScan[]>([]);
  historyLoading = signal(false);
  busy = signal(false);
  candidatesLoading = signal(false);
  error = signal('');
  filter = signal<CandidateFilter>('all');
  q = signal('');
  page = signal(1);
  readonly limit = 25;
  selected = signal<ApiIntelligenceCandidate | null>(null);
  comparison = signal<ScanComparison | null>(null);
  includeTls = signal(true);

  progressPct = computed(() => {
    const current = this.scan();
    if (!current?.progress?.total) return 0;
    return Math.min(100, Math.round((current.progress.completed / current.progress.total) * 100));
  });
  isRunning = computed(() => {
    const status = this.scan()?.status;
    return status === 'queued' || status === 'running';
  });

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollBusy = false;

  constructor(
    private auth: AuthService,
    private data: DataService,
    private route: ActivatedRoute,
    private toast: ToastService,
  ) {}

  ngOnInit(): void {
    this.loadHistory();
    const scanId = this.route.snapshot.queryParamMap.get('scanId');
    if (scanId) {
      this.openScanById(scanId);
      return;
    }
    const domain = this.route.snapshot.queryParamMap.get('domain');
    if (domain) {
      this.startScan(domain);
    }
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async startScan(domain: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.stopPolling();
    this.selected.set(null);
    this.comparison.set(null);
    try {
      const result = await this.data.startIntelligenceScan(domain, {
        includeTls: this.includeTls(),
      });
      this.scan.set(result.scan);
      this.candidates.set([]);
      this.candidateMeta.set(undefined);
      this.page.set(1);
      this.filter.set('all');
      this.q.set('');
      if (result.duplicate) {
        this.toast.info('Scan already running', 'Showing the existing scan instead of starting a duplicate.');
      }
      await this.loadHistory();
      if (this.isRunning()) {
        this.beginPolling(result.scan.id);
      } else {
        await this.loadCandidates();
        await this.loadComparison();
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The scan could not be started.';
      this.error.set(message);
      this.toast.error('Scan not started', message);
    } finally {
      this.busy.set(false);
    }
  }

  async openScanById(scanId: string): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      const scan = await this.data.getIntelligenceScan(scanId);
      await this.openScan(scan);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The scan could not be loaded.';
      this.error.set(message);
    } finally {
      this.busy.set(false);
    }
  }

  async openScan(scan: ApiIntelligenceScan): Promise<void> {
    this.stopPolling();
    this.scan.set(scan);
    this.selected.set(null);
    this.page.set(1);
    this.filter.set('all');
    this.q.set('');
    this.comparison.set(null);
    if (scan.status === 'queued' || scan.status === 'running') {
      this.beginPolling(scan.id);
      return;
    }
    await this.loadCandidates();
    await this.loadComparison();
  }

  async rescan(): Promise<void> {
    const current = this.scan();
    if (!current || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.stopPolling();
    try {
      const result = await this.data.rescanIntelligenceScan(current.id);
      this.scan.set(result.scan);
      this.candidates.set([]);
      this.candidateMeta.set(undefined);
      this.page.set(1);
      this.filter.set('all');
      this.q.set('');
      this.selected.set(null);
      this.comparison.set(null);
      await this.loadHistory();
      if (this.isRunning()) this.beginPolling(result.scan.id);
      else await this.loadCandidates();
      this.toast.success('Scan started', `Re-running intelligence for ${result.scan.domain}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The scan could not be re-run.';
      this.error.set(message);
      this.toast.error('Rescan failed', message);
    } finally {
      this.busy.set(false);
    }
  }

  setFilter(value: CandidateFilter): void {
    this.filter.set(value);
    this.page.set(1);
    this.loadCandidates();
  }

  applySearch(): void {
    this.page.set(1);
    this.loadCandidates();
  }

  nextPage(): void {
    if (!this.candidateMeta()?.hasNextPage) return;
    this.page.update((value) => value + 1);
    this.loadCandidates();
  }

  previousPage(): void {
    if (!this.candidateMeta()?.hasPreviousPage) return;
    this.page.update((value) => Math.max(1, value - 1));
    this.loadCandidates();
  }

  async loadCandidates(): Promise<void> {
    const current = this.scan();
    if (!current) return;
    this.candidatesLoading.set(true);
    try {
      const result = await this.data.getIntelligenceCandidates(current.id, {
        page: this.page(),
        limit: this.limit,
        filter: this.filter() === 'all' ? undefined : this.filter(),
        q: this.q().trim() || undefined,
      });
      this.candidates.set(result.candidates);
      this.candidateMeta.set(result.meta);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Candidates could not be loaded.';
      this.error.set(message);
      this.toast.error('Results not loaded', message);
    } finally {
      this.candidatesLoading.set(false);
    }
  }

  async loadHistory(): Promise<void> {
    this.historyLoading.set(true);
    try {
      const result = await this.data.listIntelligenceScans({ limit: 8 });
      this.history.set(result.scans);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Scan history could not be loaded.';
      this.error.set(message);
    } finally {
      this.historyLoading.set(false);
    }
  }

  async loadComparison(): Promise<void> {
    const current = this.scan();
    if (!current) return;
    try {
      const result = await this.data.listIntelligenceScans({ domain: current.domain, limit: 20 });
      const previous = result.scans
        .filter((item) => item.id !== current.id && item.createdAt < current.createdAt)
        .filter((item) => ['completed', 'partial'].includes(item.status))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      if (!previous) {
        this.comparison.set(null);
        return;
      }
      this.comparison.set({
        previous,
        candidates: current.counts.candidates - previous.counts.candidates,
        registered: current.counts.registered - previous.counts.registered,
        highRisk: current.counts.highRisk - previous.counts.highRisk,
      });
    } catch {
      this.comparison.set(null);
    }
  }

  viewCandidate(candidate: ApiIntelligenceCandidate): void {
    this.selected.set(candidate);
  }

  closeCandidate(): void {
    this.selected.set(null);
  }

  exportCandidates(): void {
    const current = this.scan();
    if (!current || !this.candidates().length) return;
    downloadCsv(
      `domainguard-intelligence-${current.domain}-${new Date().toISOString().slice(0, 10)}.csv`,
      this.candidates().map((candidate) => ({
        domain: candidate.domain,
        unicodeDomain: candidate.unicodeDomain,
        similarity: candidate.similarityScore,
        detection: candidate.detectionReasons.join('; '),
        techniques: candidate.techniques.join(', '),
        registration: candidate.registrationStatus,
        registrar: candidate.registrar,
        creationDate: candidate.creationDate || '',
        expirationDate: candidate.expirationDate || '',
        daysRemaining: candidate.daysRemaining ?? '',
        tlsStatus: candidate.tls.status,
        tlsExpirationDate: candidate.tls.expirationDate || '',
        riskLevel: candidate.risk.level,
        riskScore: candidate.risk.score,
        classification: candidate.risk.classification,
        lastCheckedAt: candidate.lastCheckedAt || '',
      })),
    );
  }

  reasonSummary(candidate: ApiIntelligenceCandidate): string {
    return candidate.detectionReasons[0] || candidate.risk.reasons[0] || 'Candidate variation';
  }

  riskClass(level: string): string {
    return `risk-badge risk-${String(level || 'unknown').toLowerCase()}`;
  }

  regClass(status: string): string {
    return `reg-badge reg-${String(status || 'unknown').toLowerCase().replace(/\s+/g, '-')}`;
  }

  tlsClass(status: string): string {
    if (status === 'Valid') return 'tls-valid';
    if (status === 'Expiring Soon') return 'tls-warning';
    if (status === 'Expired' || status === 'Invalid') return 'tls-danger';
    return 'tls-unknown';
  }

  delta(value: number): string {
    if (value === 0) return 'no change';
    return value > 0 ? `+${value}` : String(value);
  }

  duration(scan: ApiIntelligenceScan | null): string {
    if (!scan?.startedAt) return '—';
    const end = scan.completedAt ? new Date(scan.completedAt).getTime() : Date.now();
    const seconds = Math.max(0, Math.round((end - new Date(scan.startedAt).getTime()) / 1000));
    if (seconds < 60) return `${seconds}s`;
    return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  }

  scanStatusLabel(status: string): string {
    if (status === 'queued') return 'Queued';
    if (status === 'running') return 'Scanning';
    if (status === 'completed') return 'Completed';
    if (status === 'partial') return 'Partial results';
    if (status === 'failed') return 'Failed';
    return status;
  }

  fmt = formatDate;
  fmtDT = formatDateTime;

  private beginPolling(scanId: string): void {
    this.stopPolling();
    this.pollTimer = setInterval(async () => {
      if (this.pollBusy) return;
      this.pollBusy = true;
      try {
        const latest = await this.data.getIntelligenceScan(scanId);
        this.scan.set(latest);
        if (['completed', 'partial', 'failed'].includes(latest.status)) {
          this.stopPolling();
          await this.loadCandidates();
          await this.loadHistory();
          await this.loadComparison();
          if (latest.status === 'completed') {
            this.toast.success('Scan complete', `${latest.counts.candidates} candidate domain(s) were assessed.`);
          } else if (latest.status === 'partial') {
            this.toast.info('Scan completed with partial results', 'Some RDAP lookups failed; no failure was treated as unregistered.');
          } else {
            this.toast.error('Scan failed', latest.error || 'The scan did not complete.');
          }
        }
      } catch (error) {
        this.stopPolling();
        const message = error instanceof Error ? error.message : 'Scan progress could not be loaded.';
        this.error.set(message);
      } finally {
        this.pollBusy = false;
      }
    }, 1500);
  }

  private stopPolling(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    this.pollBusy = false;
  }
}
