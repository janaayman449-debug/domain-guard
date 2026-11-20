import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDate, formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';
import { Domain } from '../../core/models';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Live Monitoring</h1><p class="dg-page-sub mono" style="font-size:.82rem">LIVE RDAP // Every check queries the authoritative registry and stores the verified result. No expiry dates are invented.</p></div>
      <div class="dg-toolbar"><button class="dg-btn" (click)="refresh()" [disabled]="scanOpen()">REFRESH DATA</button><button class="dg-btn primary" (click)="scanAll()" [disabled]="scanOpen()">SCAN ALL DOMAINS</button></div>
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <input class="dg-input mono" style="max-width:320px" placeholder="Search domains…" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      <select class="dg-select" style="max-width:220px" [ngModel]="f()" (ngModelChange)="f.set($event)"><option value="all">All statuses</option><option value="failed">Failed attempts / issues</option><option value="verified">Verified</option><option value="unverified">Unverified</option></select>
    </div></div>
    <div class="dg-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:1rem">
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">HEALTHY</div><div class="display" style="font-size:1.6rem;color:var(--neon)">{{ count('Healthy') }}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">WARNINGS</div><div class="display" style="font-size:1.6rem;color:var(--warning)">{{ count('Warning') }}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">FAILED / PENDING</div><div class="display" style="font-size:1.6rem;color:var(--danger)">{{ count('Failed') + count('Pending') }}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">UNVERIFIED</div><div class="display" style="font-size:1.6rem;color:#9adbc0">{{ domains().filter(d=>d.verificationStatus==='Unverified').length }}</div></div>
    </div>
    <div class="dg-table-wrap">
      <table class="dg-table" style="min-width:980px"><thead><tr><th>Domain</th><th>Monitoring</th><th>Last Checked</th><th>Expiration</th><th>Verification</th><th>History</th><th>Action</th></tr></thead><tbody>
        @for (d of filtered(); track d.id) {
          <tr>
            <td><a class="mono" [routerLink]="['/app/domains',d.id]" style="font-weight:600">{{ d.name }}</a><div class="muted small">{{ lastMessage(d) }}</div></td>
            <td><dg-badge [value]="d.monitoringStatus" /> <dg-badge [value]="d.domainStatus" /></td>
            <td class="mono small">{{ fmtDT(d.lastChecked) }}</td>
            <td class="mono">{{ fmt(d.expirationDate) }}</td>
            <td><dg-badge [value]="d.verificationStatus" /></td>
            <td><button class="dg-btn sm ghost" (click)="openHistory(d)">VIEW SCAN HISTORY ({{ d.history.length }})</button></td>
            <td><button class="dg-btn sm" (click)="scanOne(d)" [disabled]="scanOpen()">SCAN DOMAIN</button></td>
          </tr>
        } @empty { <tr><td colspan="7"><div class="dg-empty">No monitored domains found.</div></td></tr> }
      </tbody></table>
    </div>
  </div>

  @if (scanOpen()) {
    <div class="dg-modal-backdrop"><div class="dg-modal" style="width:min(720px,100%)">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1rem" class="display">SCAN IN PROGRESS</h2><span class="dg-badge" [class.active]="scanDone()" [class.warning]="!scanDone()">{{ scanDone() ? 'COMPLETE' : 'RUNNING' }}</span></div>
      <div class="dg-modal-body">
        <div class="scan-target mono" style="margin-bottom:.75rem">TARGET: <span class="neon-text">{{ scanTarget() }}</span> <span class="muted">// MODE: LIVE RDAP + MONGODB PERSISTENCE</span></div>
        <div class="progress"><div class="progress-bar"><i [style.width.%]="scanProgress()"></i></div><div class="mono small muted" style="margin-top:.35rem">{{ scanDone() ? '100' : scanProgress() }}% // {{ scanDone() ? 'result committed to monitoring history' : 'querying registry...' }}</div></div>
        <div class="term mono" aria-live="polite">
          @for (l of scanLines(); track l) { <div class="t" [class.warn]="l.includes('[WARN]')" [class.ok]="l.includes('[OK]')||l.includes('[INFO] STATUS: ACTIVE')" [class.err]="l.includes('[ERR]')||l.includes('EXPIRED')">{{ l }}</div> }
          @if (!scanDone()) { <div class="t"><span class="caret"></span></div> }
        </div>
        @if (scanResult()) { <div class="result cyber-panel" style="padding:.75rem;margin-top:.75rem"><div class="mono" style="color:var(--neon);margin-bottom:.2rem">[RESULT]</div><div>{{ scanResult() }}</div></div> }
      </div>
      <div class="dg-modal-footer"><button class="dg-btn primary" (click)="closeScan()" [disabled]="!scanDone()">{{ scanDone() ? 'CLOSE' : 'SCANNING…' }}</button></div>
    </div></div>
  }

  @if (historyFor()) {
    <div class="dg-modal-backdrop" (click)="historyFor.set(null)"><div class="dg-modal" style="width:min(760px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1rem" class="display">SCAN HISTORY — <span class="mono neon-text">{{ historyFor()!.name }}</span></h2><button class="dg-btn sm ghost" (click)="historyFor.set(null)">✕</button></div>
      <div class="dg-modal-body" style="display:flex;flex-direction:column;gap:.6rem">
        @for (h of historyFor()!.history; track h.id) {
          <div class="cyber-panel" style="padding:.7rem">
            <div style="display:flex;justify-content:space-between;gap:.5rem"><dg-badge [value]="h.result" /><span class="muted small mono">{{ fmtDT(h.date) }}</span></div>
            <div style="margin-top:.2rem">{{ h.message }}</div><div class="muted small mono">{{ h.source }}</div>
          </div>
        }
      </div>
    </div></div>
  }`,
  styles: [`
    .small{font-size:.8rem}
    .progress-bar{height:10px;background:rgba(255,255,255,.04);border:1px solid var(--border);position:relative;overflow:hidden}
    .progress-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--neon-2),var(--neon));box-shadow:0 0 16px rgba(94,234,212,.25);transition:width .18s linear}
    .term{margin-top:.8rem;padding:.85rem;background:rgba(3,5,14,.78);border:1px solid var(--border);border-radius:14px;min-height:180px;max-height:240px;overflow:auto;font-size:.76rem;color:#cbd5ff}
    .t{margin:.18rem 0;color:#b9ffd4}.t.warn{color:#ffd08a}.t.ok{color:var(--neon)}.t.err{color:#ff99a3}
    .caret{display:inline-block;width:8px;height:1em;background:var(--neon);vertical-align:-2px;animation:dg-blink 1s steps(1) infinite}
    @media(max-width:900px){.dg-grid{grid-template-columns:1fr 1fr !important}}
  `]
})
export class MonitoringPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  domains = computed(() => this.data.domainsForAgency(this.agencyId()));
  q = signal(''); f = signal('all');
  historyFor = signal<Domain|null>(null);
  scanOpen = signal(false); scanDone = signal(false); scanProgress = signal(0); scanTarget = signal(''); scanLines = signal<string[]>([]); scanResult = signal('');
  private progressTimer: ReturnType<typeof setInterval> | null = null;
  filtered = computed(() => this.domains().filter(d => {
    if (!matches(this.q(), d.name)) return false;
    if (this.f()==='failed' && !(d.monitoringStatus==='Failed' || d.monitoringStatus==='Pending' || d.history.some(h=>h.result==='Failed'))) return false;
    if (this.f()==='verified' && d.verificationStatus!=='Verified') return false;
    if (this.f()==='unverified' && d.verificationStatus!=='Unverified') return false;
    return true;
  }));
  constructor(private auth: AuthService, public data: DataService, private toast: ToastService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  count(s: string){ return this.domains().filter(d=>d.monitoringStatus===s).length; }
  lastMessage(d: Domain){ return d.lastCheckMessage || d.history[0]?.message || 'No checks recorded.'; }
  async refresh(){
    try {
      await this.data.refreshWorkspace();
      this.toast.info('Monitoring refreshed', 'The latest MongoDB monitoring data was loaded.');
    } catch (error) {
      this.toast.error('Refresh failed', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  openHistory(d: Domain){ this.historyFor.set(this.data.domainById(d.id) || d); }

  scanOne(d: Domain) { void this.runSingle(d); }
  scanAll() { const list = this.domains(); if (!list.length) { this.toast.info('No domains', 'Add a domain before running a monitoring scan.'); return; } void this.runAll(list.length); }

  private beginScan(label: string): void {
    if (this.progressTimer) clearInterval(this.progressTimer);
    this.scanOpen.set(true); this.scanDone.set(false); this.scanProgress.set(4); this.scanTarget.set(label); this.scanResult.set('');
    this.scanLines.set([
      '[SYS] INITIALIZING LIVE MONITORING SEQUENCE...',
      `[SCAN] TARGET: ${label}`,
      '[INFO] MODE: IANA RDAP BOOTSTRAP + AUTHORITATIVE REGISTRY',
    ]);
    this.progressTimer = setInterval(() => this.scanProgress.update(p => Math.min(92, p + 3)), 400);
  }

  private finishScan(): void {
    if (this.progressTimer) clearInterval(this.progressTimer);
    this.progressTimer = null;
    this.scanProgress.set(100);
    this.scanDone.set(true);
  }

  private push(line: string): void {
    this.scanLines.update(lines => [...lines, line]);
  }

  private async runSingle(domain: Domain): Promise<void> {
    this.beginScan(domain.name);
    this.push('[SCAN] CONTACTING RDAP SERVICE...');
    try {
      const result = await this.data.checkDomain(domain.id);
      this.push(`[OK] ${domain.name} // OUTCOME: ${result.outcome.toUpperCase()}`);
      this.push(`[INFO] ${result.message}`);
      this.scanResult.set(`${domain.name}: ${result.message}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The RDAP check failed.';
      this.push(`[ERR] ${message}`);
      this.scanResult.set(`${domain.name}: ${message}`);
      this.toast.error('Monitoring check failed', message);
    } finally {
      this.push('[SYS] RESULT PERSISTED IN MONITORING HISTORY');
      this.finishScan();
    }
  }

  private async runAll(count: number): Promise<void> {
    this.beginScan(`ALL DOMAINS (${count})`);
    this.push('[SCAN] QUEUING BULK RDAP CHECKS...');
    try {
      const summary = await this.data.checkAllDomains();
      this.push(`[OK] CHECKED: ${summary.checked}`);
      this.push(`[OK] VERIFIED: ${summary.succeeded}`);
      if (summary.noExpiry) this.push(`[WARN] NO EXPIRY PUBLISHED: ${summary.noExpiry}`);
      if (summary.failed) this.push(`[ERR] FAILED: ${summary.failed}`);
      this.push('[SYS] RESULTS PERSISTED IN MONGODB');
      this.scanResult.set(
        `${summary.checked} domain(s) checked. Verified: ${summary.succeeded}, no expiry published: ${summary.noExpiry}, failed: ${summary.failed}. No dates were invented.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The bulk RDAP check failed.';
      this.push(`[ERR] ${message}`);
      this.scanResult.set(message);
      this.toast.error('Bulk monitoring failed', message);
    } finally {
      this.finishScan();
    }
  }

  closeScan() {
    if (this.progressTimer) clearInterval(this.progressTimer);
    this.progressTimer = null;
    this.scanOpen.set(false);
    if (this.historyFor()) this.historyFor.set(this.data.domainById(this.historyFor()!.id) || null);
  }
}
