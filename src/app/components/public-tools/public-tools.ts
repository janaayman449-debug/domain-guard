import { Component, OnDestroy, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { DataService } from '../../core/data.service';
import type {
  ApiIntelligenceCandidate,
  ApiIntelligenceScan,
  ApiPublicDomainLookup,
} from '../../core/api.types';
import { formatDate, formatDateTime } from '../../core/utils';

const DOMAIN_RE =
  /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])$/;

@Component({
  selector: 'dg-public-tools',
  standalone: true,
  imports: [FormsModule, RouterLink],
  templateUrl: './public-tools.html',
  styleUrl: './public-tools.css',
})
export class PublicToolsComponent implements OnDestroy {
  // Domain search
  searchDomain = signal('');
  searchBusy = signal(false);
  searchError = signal('');
  lookup = signal<ApiPublicDomainLookup | null>(null);

  // Lookalike scanner
  scanDomain = signal('');
  includeTls = signal(true);
  scanBusy = signal(false);
  scanError = signal('');
  scan = signal<ApiIntelligenceScan | null>(null);
  candidates = signal<ApiIntelligenceCandidate[]>([]);
  expanded = signal<string | null>(null);

  isRunning = computed(() => {
    const status = this.scan()?.status;
    return status === 'queued' || status === 'running';
  });
  progressPct = computed(() => {
    const current = this.scan();
    if (!current?.progress?.total) return 0;
    return Math.min(100, Math.round((current.progress.completed / current.progress.total) * 100));
  });

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private pollBusy = false;

  constructor(private data: DataService) {}

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async submitLookup(): Promise<void> {
    if (this.searchBusy()) return;
    const domain = this.normalizeDomain(this.searchDomain());
    if (!domain) {
      this.searchError.set('Enter a valid domain such as example.com. IP addresses are not supported.');
      return;
    }
    this.searchBusy.set(true);
    this.searchError.set('');
    this.lookup.set(null);
    try {
      this.lookup.set(await this.data.publicDomainLookup(domain));
    } catch (error) {
      this.searchError.set(this.messageFor(error, 'The domain lookup failed.'));
    } finally {
      this.searchBusy.set(false);
    }
  }

  async submitScan(): Promise<void> {
    if (this.scanBusy()) return;
    const domain = this.normalizeDomain(this.scanDomain());
    if (!domain) {
      this.scanError.set('Enter a valid domain such as example.com. IP addresses are not supported.');
      return;
    }
    this.stopPolling();
    this.scanBusy.set(true);
    this.scanError.set('');
    this.scan.set(null);
    this.candidates.set([]);
    this.expanded.set(null);
    try {
      const started = await this.data.startPublicIntelligenceScan(domain, {
        includeTls: this.includeTls(),
      });
      this.scan.set(started);
      if (started.status === 'queued' || started.status === 'running') {
        this.beginPolling(started.id);
      } else {
        await this.loadResults(started.id);
      }
    } catch (error) {
      this.scanError.set(this.messageFor(error, 'The lookalike scan could not be started.'));
    } finally {
      this.scanBusy.set(false);
    }
  }

  toggleDetails(domain: string): void {
    this.expanded.set(this.expanded() === domain ? null : domain);
  }

  reasonSummary(candidate: ApiIntelligenceCandidate): string {
    return candidate.detectionReasons[0] || candidate.risk.reasons[0] || 'Candidate variation';
  }

  formatStatus(value: string): string {
    return String(value || '').replace(/-/g, ' ');
  }

  verificationClass(status: string): string {
    if (status === 'Registered') return 'pb pb-ok';
    if (status === 'Unregistered') return 'pb pb-danger';
    if (status === 'Unsupported TLD' || status === 'Rate Limited' || status === 'Lookup Failed') {
      return 'pb pb-warn';
    }
    return 'pb pb-muted';
  }

  regClass(status: string): string {
    if (status === 'Registered') return 'pb pb-ok reg-pill';
    if (status === 'Unregistered') return 'pb pb-danger reg-pill';
    return 'pb pb-muted reg-pill';
  }

  riskClass(level: string): string {
    const value = String(level || 'unknown').toLowerCase();
    return `pb pb-risk pb-risk-${value} risk-pill`;
  }

  tlsClass(status: string): string {
    if (status === 'Valid') return 'pb pb-ok';
    if (status === 'Expiring Soon') return 'pb pb-warn';
    if (status === 'Expired' || status === 'Invalid') return 'pb pb-danger';
    return 'pb pb-muted';
  }

  scanStatusClass(status: string): string {
    if (status === 'completed') return 'pb pb-ok';
    if (status === 'partial') return 'pb pb-warn';
    if (status === 'failed') return 'pb pb-danger';
    return 'pb pb-muted';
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

  private async loadResults(id: string): Promise<void> {
    const result = await this.data.getPublicIntelligenceScan(id);
    this.scan.set(result.scan);
    this.candidates.set(result.candidates || []);
  }

  private beginPolling(scanId: string): void {
    this.stopPolling();
    this.pollTimer = setInterval(async () => {
      if (this.pollBusy) return;
      this.pollBusy = true;
      try {
        const result = await this.data.getPublicIntelligenceScan(scanId);
        this.scan.set(result.scan);
        this.candidates.set(result.candidates || []);
        if (['completed', 'partial', 'failed'].includes(result.scan.status)) {
          this.stopPolling();
        }
      } catch (error) {
        this.stopPolling();
        this.scanError.set(this.messageFor(error, 'Scan progress could not be loaded.'));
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

  private normalizeDomain(value: string): string | null {
    let candidate = String(value || '')
      .trim()
      .toLowerCase()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/\.$/, '');
    if (!candidate) return null;
    try {
      candidate = new URL(`http://${candidate}`).hostname.replace(/\.$/, '');
    } catch {
      return null;
    }
    if (!DOMAIN_RE.test(candidate)) return null;
    if (/^\d+$/.test(candidate.split('.').pop() || '')) return null;
    return candidate;
  }

  private messageFor(error: unknown, fallback: string): string {
    return error instanceof Error && error.message ? error.message : fallback;
  }
}
