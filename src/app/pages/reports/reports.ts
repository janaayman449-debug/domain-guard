import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChartConfiguration } from 'chart.js';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { ReportRow } from '../../core/models';
import { formatDate, formatDateTime } from '../../core/utils';
import { ChartCardComponent } from '../../components/chart-card/chart-card';
import { ToastService } from '../../core/toast.service';

type ReportType = 'all' | 'expiring' | 'expired' | 'ssl' | 'renewal';

@Component({
  standalone: true,
  imports: [FormsModule, ChartCardComponent],
  templateUrl: './reports.html',
  styleUrl: './reports.css'
})
export class ReportsPageComponent implements OnInit {
  report = signal<ReportType>('all');
  rows = signal<ReportRow[]>([]);
  summary = signal<Record<string, number>>({});
  loading = signal(false);
  errorMessage = signal('');
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  domains = computed(() => this.data.domainsForAgency(this.agencyId()));
  headers = computed(() => this.report() === 'renewal'
    ? ['Domain','Client','Expiration','Days Left','Renewal Status','Latest Event','Actor','Notes']
    : ['Domain','Client','Registrar','Expiration','Days Left','Domain Status','Monitoring','TLS Status','TLS Expiry','TLS Issuer','Renewal Status','Confidence','Last Check']);
  tableRows = computed<Array<Record<string, string>>>(() => this.rows().map(row => {
    if (this.report() === 'renewal') {
      return {
        _id: row.id,
        'Domain': row.domain,
        'Client': row.client || '—',
        'Expiration': formatDate(row.expirationDate),
        'Days Left': this.daysText(row.daysRemaining),
        'Renewal Status': row.renewalStatus,
        'Latest Event': row.latestRenewalAt ? formatDateTime(row.latestRenewalAt) : '—',
        'Actor': row.latestRenewalActor || '—',
        'Notes': row.renewalNotes || '—',
      } as Record<string, string>;
    }
    return {
      _id: row.id,
      'Domain': row.domain,
      'Client': row.client || '—',
      'Registrar': row.registrar || '—',
      'Expiration': formatDate(row.expirationDate),
      'Days Left': this.daysText(row.daysRemaining),
      'Domain Status': row.domainStatus,
      'Monitoring': row.monitoringStatus,
      'TLS Status': row.sslStatus || 'Unknown',
      'TLS Expiry': formatDate(row.sslExpirationDate || null),
      'TLS Issuer': row.sslIssuer || '—',
      'Renewal Status': row.renewalStatus,
      'Confidence': row.expiryConfidence || '—',
      'Last Check': formatDateTime(row.lastCheckedAt),
    } as Record<string, string>;
  }));
  constructor(private auth: AuthService, private data: DataService, private toast: ToastService) {}
  ngOnInit(){ void this.load(); }
  changeReport(value: string){ this.report.set(value as ReportType); void this.load(); }
  async load(){
    this.loading.set(true);
    this.errorMessage.set('');
    try {
      const result = await this.data.loadReport(this.report());
      this.rows.set(result.rows);
      this.summary.set(result.summary);
    } catch (error) {
      this.rows.set([]);
      this.summary.set({});
      this.errorMessage.set(error instanceof Error ? error.message : 'The report could not be loaded.');
    } finally {
      this.loading.set(false);
    }
  }
  async exportCsv(){
    try { await this.data.exportReport(this.report()); }
    catch (error) { this.toast.error('Export failed', error instanceof Error ? error.message : 'The CSV could not be downloaded.'); }
  }
  daysText(days: number | null): string {
    if (days === null || days === undefined) return 'No expiry';
    if (days < 0) return `${Math.abs(days)} days overdue`;
    if (days === 0) return 'Today';
    return `${days} days`;
  }
  chart = computed<ChartConfiguration>(() => {
    const source = this.summary();
    const labels = this.report() === 'renewal'
      ? ['Upcoming','Client Notified','Awaiting Approval','Payment Pending','Renewed']
      : this.report() === 'ssl'
        ? ['Valid','Expiring Soon','Expired','Invalid','Unreachable','Unknown']
        : ['Active','Expiring Soon','Expired','Unknown'];
    const values = this.report() === 'ssl'
      ? labels.map((status) => this.domains().filter((domain) => domain.sslStatus === status).length)
      : labels.map((key) => source[key] || 0);
    return { type:'bar', data:{ labels, datasets:[{ label:'Domains', data:values, backgroundColor:'rgba(94,234,212,.34)', borderColor:'rgba(94,234,212,.8)', borderWidth:1, borderRadius:8 }]}, options:{ plugins:{legend:{display:false}} } };
  });
  timelineChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const d = this.domains();
    const now = Date.now();
    const bucket = (min:number,max:number) => d.filter(x=>{ if(!x.expirationDate) return false; const days=(new Date(x.expirationDate).getTime()-now)/86400000; return days>=min && days<max; }).length;
    return { type:'doughnut', data:{ labels:['Expired','0-7 days','8-30 days','31-90 days','90+ / Unknown'], datasets:[{ data:[d.filter(x=>x.domainStatus==='Expired').length,bucket(0,8),bucket(8,31),bucket(31,91),d.filter(x=>{ if(!x.expirationDate) return true; return (new Date(x.expirationDate).getTime()-now)/86400000>=91; }).length], backgroundColor:['rgba(251,113,133,.72)','rgba(251,146,60,.75)','rgba(251,191,36,.7)','rgba(56,189,248,.62)','rgba(167,139,250,.55)'], borderColor:'#0b0f20', borderWidth:3 }]}, options:{ cutout:'60%' } };
  });
}
