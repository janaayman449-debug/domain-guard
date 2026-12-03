import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../core/data.service';
import { formatDate, formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  templateUrl: './admin-system-monitoring.html',
  styleUrl: './admin-system-monitoring.css'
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
      { name: 'TLS MONITORING', status: health?.ssl.enabled ? 'ENABLED' : 'DISABLED', label: 'TLS 443', detail: health?.ssl.note || 'TLS configuration not loaded.', footer: health?.ssl.cron ? `CRON ${health.ssl.cron}` : 'REAL HANDSHAKES' },
      { name: 'EMAIL DELIVERY', status: health?.email.configured ? 'CONFIGURED' : 'NOT CONFIGURED', label: 'SMTP', detail: health?.email.note || 'Email configuration not loaded.', footer: 'IN-APP ALERTS ALWAYS PERSIST' },
      { name: 'WHATSAPP DELIVERY', status: health?.whatsapp.configured ? 'CONFIGURED' : 'NOT CONFIGURED', label: health?.whatsapp.provider || 'META', detail: health?.whatsapp.note || 'WhatsApp configuration not loaded.', footer: 'NO DELIVERY IS SIMULATED' },
      { name: 'MONITORING JOB', status: jobs?.monitoring.running ? 'RUNNING' : jobs?.monitoring.lastFinishedAt ? 'IDLE' : 'NOT RUN', label: 'CRON', detail: jobs?.monitoring.lastFinishedAt ? `Last finished ${this.fmtDT(jobs.monitoring.lastFinishedAt)}` : 'No scheduled run recorded in this process.', footer: jobs?.monitoring.lastError ? jobs.monitoring.lastError : 'NODE-CRON' },
      { name: 'TLS JOB', status: jobs?.ssl.running ? 'RUNNING' : jobs?.ssl.lastFinishedAt ? 'IDLE' : 'NOT RUN', label: 'CRON', detail: jobs?.ssl.lastFinishedAt ? `Last finished ${this.fmtDT(jobs.ssl.lastFinishedAt)}` : 'No scheduled TLS run recorded in this process.', footer: jobs?.ssl.lastError ? jobs.ssl.lastError : 'CERTIFICATE SWEEP' },
      { name: 'NOTIFICATION JOB', status: jobs?.notifications.running ? 'RUNNING' : jobs?.notifications.lastFinishedAt ? 'IDLE' : 'NOT RUN', label: 'CRON', detail: jobs?.notifications.lastFinishedAt ? `Last finished ${this.fmtDT(jobs.notifications.lastFinishedAt)}` : 'No scheduled run recorded in this process.', footer: jobs?.notifications.lastError ? jobs.notifications.lastError : '30D/7D/EXPIRED TLS SWEEP' },
    ];
  });
  filtered=computed(()=>this.data.domains().filter(d => matches(this.q(), d.name, this.agency(d.agencyId))));
  constructor(public data: DataService, private toast: ToastService) {}
  fmt=formatDate; fmtDT=formatDateTime;
  agency(id:string){ return this.data.agencyById(id)?.name || '—'; }
  count(s:string){ return this.data.domains().filter(d=>d.monitoringStatus===s).length; }
  tone(status:string){
    if (status === 'NOT CONFIGURED' || status === 'DISABLED') return 'danger';
    if (status === 'NOT RUN') return 'unknown';
    return 'active';
  }
  sslAtRisk(){ return this.data.domains().filter(d=>['Expiring Soon','Expired','Invalid','Unreachable'].includes(d.sslStatus)).length; }
  uptime(seconds:number){ const h=Math.floor(seconds/3600); const m=Math.floor((seconds%3600)/60); return h ? `${h}h ${m}m` : `${m}m`; }
  async runSsl(){
    this.busy.set(true);
    try {
      const summary = await this.data.runPlatformSsl(100);
      this.toast.success('Platform TLS checks complete', `${summary.checked} checked · valid ${summary.valid} · expiring ${summary.expiring} · expired ${summary.expired} · untrusted ${summary.invalid} · unreachable ${summary.unreachable}.`);
    } catch (error) {
      this.toast.error('Platform TLS checks failed', error instanceof Error ? error.message : 'The job could not be started.');
    } finally { this.busy.set(false); }
  }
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
