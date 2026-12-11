import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDate, formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';
import { ToastService } from '../../core/toast.service';
import { Domain } from '../../core/models';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent, DialogA11yDirective],
  templateUrl: './monitoring.html',
  styleUrl: './monitoring.css'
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
    if (this.f()==='ssl-risk' && !['Expiring Soon','Expired','Invalid','Unreachable'].includes(d.sslStatus)) return false;
    return true;
  }));
  constructor(private auth: AuthService, public data: DataService, private toast: ToastService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  count(s: string){ return this.domains().filter(d=>d.monitoringStatus===s).length; }
  sslAtRisk(){ return this.domains().filter(d=>['Expiring Soon','Expired','Invalid','Unreachable'].includes(d.sslStatus)).length; }
  lastMessage(d: Domain){ return d.lastCheckMessage || d.history[0]?.message || 'No checks recorded.'; }
  async refresh(){
    try {
      await this.data.refreshWorkspace();
      this.toast.info('Monitoring refreshed', 'The latest workspace monitoring data was loaded.');
    } catch (error) {
      this.toast.error('Refresh failed', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  openHistory(d: Domain){ this.historyFor.set(this.data.domainById(d.id) || d); }

  scanOne(d: Domain) { void this.runSingle(d); }
  scanSslOne(d: Domain) { void this.runSslSingle(d); }
  scanAll() { const list = this.domains(); if (!list.length) { this.toast.info('No domains', 'Add a domain before running a monitoring scan.'); return; } void this.runAll(list.length); }
  scanAllSsl() { const list = this.domains(); if (!list.length) { this.toast.info('No domains', 'Add a domain before running TLS checks.'); return; } void this.runAllSsl(list.length); }

  private beginScan(label: string, mode = 'RDAP'): void {
    if (this.progressTimer) clearInterval(this.progressTimer);
    this.scanOpen.set(true); this.scanDone.set(false); this.scanProgress.set(4); this.scanTarget.set(label); this.scanResult.set('');
    this.scanLines.set([
      '[SYS] INITIALIZING LIVE MONITORING SEQUENCE...',
      `[SCAN] TARGET: ${label}`,
      `[INFO] MODE: ${mode}`,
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
    this.beginScan(domain.name, 'IANA RDAP BOOTSTRAP + AUTHORITATIVE REGISTRY');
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
    this.beginScan(`ALL DOMAINS (${count})`, 'IANA RDAP BOOTSTRAP + AUTHORITATIVE REGISTRY');
    this.push('[SCAN] QUEUING BULK RDAP CHECKS...');
    try {
      const summary = await this.data.checkAllDomains();
      this.push(`[OK] CHECKED: ${summary.checked}`);
      this.push(`[OK] VERIFIED: ${summary.succeeded}`);
      if (summary.noExpiry) this.push(`[WARN] NO EXPIRY PUBLISHED: ${summary.noExpiry}`);
      if (summary.failed) this.push(`[ERR] FAILED: ${summary.failed}`);
      this.push('[SYS] RESULTS PERSISTED TO WORKSPACE HISTORY');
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

  private async runSslSingle(domain: Domain): Promise<void> {
    this.beginScan(domain.name, 'REAL TLS HANDSHAKE ON PORT 443');
    this.push('[TLS] CONNECTING TO 443...');
    try {
      const result = await this.data.checkSsl(domain.id);
      this.push(`[OK] ${domain.name} // CERTIFICATE: ${result.status.toUpperCase()}`);
      this.push(`[INFO] ${result.message}`);
      this.scanResult.set(`${domain.name}: ${result.message}`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The TLS check failed.';
      this.push(`[ERR] ${message}`);
      this.scanResult.set(`${domain.name}: ${message}`);
      this.toast.error('TLS check failed', message);
    } finally {
      this.push('[SYS] RESULT PERSISTED IN TLS CHECK HISTORY');
      this.finishScan();
    }
  }

  private async runAllSsl(count: number): Promise<void> {
    this.beginScan(`ALL DOMAINS (${count})`, 'REAL TLS HANDSHAKES + CERTIFICATE VALIDATION');
    this.push('[TLS] QUEUING BULK CERTIFICATE CHECKS...');
    try {
      const summary = await this.data.checkAllSsl();
      this.push(`[OK] CHECKED: ${summary.checked}`);
      this.push(`[OK] VALID: ${summary.valid} // EXPIRING: ${summary.expiring}`);
      if (summary.expired) this.push(`[ERR] EXPIRED: ${summary.expired}`);
      if (summary.invalid) this.push(`[ERR] NOT TRUSTED: ${summary.invalid}`);
      if (summary.unreachable) this.push(`[WARN] UNREACHABLE: ${summary.unreachable}`);
      this.push('[SYS] RESULTS PERSISTED TO WORKSPACE HISTORY');
      this.scanResult.set(
        `${summary.checked} certificate(s) checked. Valid: ${summary.valid}, expiring: ${summary.expiring}, expired: ${summary.expired}, invalid: ${summary.invalid}, unreachable: ${summary.unreachable}.`,
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'The bulk TLS check failed.';
      this.push(`[ERR] ${message}`);
      this.scanResult.set(message);
      this.toast.error('Bulk TLS check failed', message);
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
