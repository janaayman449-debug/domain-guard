import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../core/data.service';
import { formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">System Health</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ADMIN] Live platform service indicators, job state, and cross-workspace monitoring.</p></div>
      <div class="dg-toolbar">
        <button class="dg-btn" (click)="runNotifications()" [disabled]="busy()">{{ busy() ? 'RUNNING…' : 'RUN ALERT SWEEP' }}</button>
        <button class="dg-btn primary" (click)="runMonitoring()" [disabled]="busy()">{{ busy() ? 'RUNNING…' : 'RUN PLATFORM MONITORING' }}</button>
      </div>
    </div>
    <div class="dg-grid" style="grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem;margin-bottom:1rem">
      @for (s of services(); track s.name) {
        <section class="dg-card cyber-panel" style="padding:1rem">
          <div class="mono muted" style="font-size:.72rem;letter-spacing:.08em">{{ s.name }}</div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:.5rem;margin-top:.4rem">
            <strong class="display" style="font-size:.95rem;letter-spacing:.04em">{{ s.status }}</strong>
            <span class="sys-online" style="font-size:.65rem">{{ s.label }}</span>
          </div>
          <div class="muted small" style="margin-top:.45rem">{{ s.detail }}</div>
          <div class="mono" style="margin-top:.55rem;font-size:.68rem;color:var(--neon-2)">{{ s.footer }}</div>
        </section>
      }
    </div>
    <div class="dg-grid" style="grid-template-columns:repeat(4,minmax(0,1fr));margin-bottom:1rem">
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">MONITORED DOMAINS</div><div class="display" style="font-size:1.5rem;color:var(--neon)">{{data.domains().length}}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">HEALTHY</div><div class="display" style="font-size:1.5rem;color:var(--neon)">{{count('Healthy')}}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">WARNINGS</div><div class="display" style="font-size:1.5rem;color:var(--warning)">{{count('Warning')}}</div></div>
      <div class="dg-card" style="padding:.9rem"><div class="muted small mono">FAILURES / PENDING</div><div class="display" style="font-size:1.5rem;color:var(--danger)">{{count('Failed')+count('Pending')}}</div></div>
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><input class="dg-input mono" style="max-width:360px" placeholder="Search domains or workspaces…" [ngModel]="q()" (ngModelChange)="q.set($event)" /></div>
    <div class="dg-table-wrap"><table class="dg-table" style="min-width:980px"><thead><tr><th>Domain</th><th>Workspace</th><th>Monitoring</th><th>Status</th><th>Last Checked</th><th>Source</th></tr></thead><tbody>
      @for (d of filtered(); track d.id) {
        <tr><td class="mono">{{d.name}}</td><td>{{agency(d.agencyId)}}</td><td><dg-badge [value]="d.monitoringStatus" /></td><td><dg-badge [value]="d.domainStatus" /></td><td class="muted small mono">{{fmtDT(d.lastChecked)}}</td><td class="muted small">{{d.expirationSource}}</td></tr>
      } @empty { <tr><td colspan="6"><div class="dg-empty">No monitoring records found.</div></td></tr> }
    </tbody></table></div>
  </div>`,
  styles:[`.small{font-size:.8rem}@media(max-width:1000px){.dg-grid{grid-template-columns:1fr 1fr !important}}`]
})
export class AdminSystemMonitoringPageComponent {
  q=signal(''); busy=signal(false);
  health = computed(() => this.data.adminHealth());
  services = computed(() => {
    const health = this.health();
    const database = health?.database;
    const jobs = health?.jobs;
    return [
      { name: 'APPLICATION STATUS', status: (health?.application.status || 'Unknown').toUpperCase(), label: 'API', detail: `Uptime ${this.uptime(health?.application.uptimeSeconds || 0)}.`, footer: 'EXPRESS RUNTIME' },
      { name: 'DATABASE CONNECTION', status: (database?.status || 'Unknown').toUpperCase(), label: database?.latencyMs != null ? `${database.latencyMs}ms` : '—', detail: database ? `${database.counts.domains} domains · ${database.counts.users} users · ${database.counts.monitoringChecks} checks` : 'Not loaded.', footer: 'MONGODB' },
      { name: 'RDAP SERVICE', status: 'LIVE EXTERNAL', label: 'IANA', detail: health?.rdap.bootstrapUrl || 'Registry bootstrap not loaded.', footer: 'NO INVENTED EXPIRY DATES' },
      { name: 'EMAIL DELIVERY', status: health?.email.configured ? 'CONFIGURED' : 'NOT CONFIGURED', label: 'SMTP', detail: health?.email.note || 'Email configuration not loaded.', footer: 'IN-APP ALERTS ALWAYS PERSIST' },
      { name: 'MONITORING JOB', status: jobs?.monitoring.running ? 'RUNNING' : jobs?.monitoring.lastFinishedAt ? 'IDLE' : 'NOT RUN', label: 'CRON', detail: jobs?.monitoring.lastFinishedAt ? `Last finished ${this.fmtDT(jobs.monitoring.lastFinishedAt)}` : 'No scheduled run recorded in this process.', footer: jobs?.monitoring.lastError ? jobs.monitoring.lastError : 'NODE-CRON' },
      { name: 'NOTIFICATION JOB', status: jobs?.notifications.running ? 'RUNNING' : jobs?.notifications.lastFinishedAt ? 'IDLE' : 'NOT RUN', label: 'CRON', detail: jobs?.notifications.lastFinishedAt ? `Last finished ${this.fmtDT(jobs.notifications.lastFinishedAt)}` : 'No scheduled run recorded in this process.', footer: jobs?.notifications.lastError ? jobs.notifications.lastError : '30/7/EXPIRED SWEEP' },
    ];
  });
  filtered=computed(()=>this.data.domains().filter(d => matches(this.q(), d.name, this.agency(d.agencyId))));
  constructor(public data: DataService, private toast: ToastService) {}
  fmtDT=formatDateTime;
  agency(id:string){ return this.data.agencyById(id)?.name || '—'; }
  count(s:string){ return this.data.domains().filter(d=>d.monitoringStatus===s).length; }
  uptime(seconds:number){ const h=Math.floor(seconds/3600); const m=Math.floor((seconds%3600)/60); return h ? `${h}h ${m}m` : `${m}m`; }
  async runMonitoring(){
    this.busy.set(true);
    try {
      const summary = await this.data.runPlatformMonitoring(100);
      this.toast.success('Platform monitoring complete', `${summary.checked} domain(s) checked · verified ${summary.succeeded} · failed ${summary.failed} · no expiry ${summary.noExpiry}.`);
    } catch (error) {
      this.toast.error('Platform monitoring failed', error instanceof Error ? error.message : 'The job could not be started.');
    } finally { this.busy.set(false); }
  }
  async runNotifications(){
    this.busy.set(true);
    try {
      const summary = await this.data.runNotificationJob();
      const created = Number(summary['created'] ?? summary['notifications'] ?? 0);
      this.toast.success('Alert sweep complete', created ? `${created} notification(s) created.` : 'Sweep completed; no duplicate alerts were created.');
    } catch (error) {
      this.toast.error('Alert sweep failed', error instanceof Error ? error.message : 'The job could not be started.');
    } finally { this.busy.set(false); }
  }
}
