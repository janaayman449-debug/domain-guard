import { Component, OnInit, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ChartConfiguration } from 'chart.js';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { ReportRow } from '../../core/models';
import { formatDate, formatDateTime } from '../../core/utils';
import { ChartCardComponent } from '../../shared/chart-card';
import { ToastService } from '../../core/toast.service';

type ReportType = 'all' | 'expiring' | 'expired' | 'renewal';

@Component({
  standalone: true,
  imports: [FormsModule, ChartCardComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Analytics &amp; Reports</h1><p class="dg-page-sub mono" style="font-size:.82rem">Database-backed reports generated from current MongoDB records. CSV export is produced by the API.</p></div>
      <div class="dg-toolbar"><button class="dg-btn primary" (click)="exportCsv()" [disabled]="loading() || !rows().length">{{ loading() ? 'Working…' : 'Export CSV' }}</button></div>
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <label class="dg-label" style="margin:0">Report</label>
      <select class="dg-select" style="max-width:320px" [ngModel]="report()" (ngModelChange)="changeReport($event)">
        <option value="all">All Domains Report</option>
        <option value="expiring">Expiring Domains Report</option>
        <option value="expired">Expired Domains Report</option>
        <option value="renewal">Renewal Status Report</option>
      </select>
      <span class="muted small mono">{{ rows().length }} ROW(S)</span>
    </div></div>
    <div class="charts" style="margin-bottom:1rem">
      <dg-chart-card title="Report Distribution" sub="Current workspace status counts" [config]="chart()" />
      <dg-chart-card title="Expiration Timeline Buckets" sub="Workspace domains grouped by expiration horizon" [config]="timelineChart()" />
    </div>
    <div class="dg-table-wrap">
      <table class="dg-table" style="min-width:980px"><thead><tr>
        @for (h of headers(); track h) { <th>{{ h }}</th> }
      </tr></thead><tbody>
        @if (loading()) {
          <tr><td [attr.colspan]="headers().length"><div class="dg-empty">Loading report from the API…</div></td></tr>
        } @else if (errorMessage()) {
          <tr><td [attr.colspan]="headers().length"><div class="dg-empty">{{ errorMessage() }}</div></td></tr>
        } @else {
          @for (row of tableRows(); track row['_id']) {
            <tr>@for (h of headers(); track h) { <td [class.mono]="h==='Domain'">{{ row[h] }}</td> }</tr>
          } @empty { <tr><td [attr.colspan]="headers().length"><div class="dg-empty">No data for this report.</div></td></tr> }
        }
      </tbody></table>
    </div>
  </div>`,
  styles: [` .charts{display:grid;grid-template-columns:1fr 1fr;gap:1rem} .small{font-size:.8rem} @media(max-width:980px){.charts{grid-template-columns:1fr}} `]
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
    : ['Domain','Client','Registrar','Expiration','Days Left','Domain Status','Monitoring','Renewal Status','Confidence','Last Check']);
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
      : ['Active','Expiring Soon','Expired','Unknown'];
    return { type:'bar', data:{ labels, datasets:[{ label:'Domains', data:labels.map(k=>source[k]||0), backgroundColor:'rgba(94,234,212,.34)', borderColor:'rgba(94,234,212,.8)', borderWidth:1, borderRadius:8 }]}, options:{ plugins:{legend:{display:false}} } };
  });
  timelineChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const d = this.domains();
    const now = Date.now();
    const bucket = (min:number,max:number) => d.filter(x=>{ if(!x.expirationDate) return false; const days=(new Date(x.expirationDate).getTime()-now)/86400000; return days>=min && days<max; }).length;
    return { type:'doughnut', data:{ labels:['Expired','0-7 days','8-30 days','31-90 days','90+ / Unknown'], datasets:[{ data:[d.filter(x=>x.domainStatus==='Expired').length,bucket(0,8),bucket(8,31),bucket(31,91),d.filter(x=>{ if(!x.expirationDate) return true; return (new Date(x.expirationDate).getTime()-now)/86400000>=91; }).length], backgroundColor:['rgba(251,113,133,.72)','rgba(251,146,60,.75)','rgba(251,191,36,.7)','rgba(56,189,248,.62)','rgba(167,139,250,.55)'], borderColor:'#0b0f20', borderWidth:3 }]}, options:{ cutout:'60%' } };
  });
}
