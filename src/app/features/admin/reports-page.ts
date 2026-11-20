import { Component, computed } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { DataService } from '../../core/data.service';
import { downloadCsv } from '../../core/utils';
import { ChartCardComponent } from '../../shared/chart-card';

@Component({
  standalone: true,
  imports: [ChartCardComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">Platform Analytics</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ADMIN] Cross-workspace reporting calculated from current MongoDB domain and user records.</p></div>
      <div class="dg-toolbar"><button class="dg-btn primary" (click)="export()" [disabled]="!rows().length">Export CSV</button></div>
    </div>
    <div class="charts" style="margin-bottom:1rem">
      <dg-chart-card title="Domains by Workspace" sub="Portfolio distribution across workspaces" [config]="byAgency()" />
      <dg-chart-card title="Risk Distribution" sub="Domain states platform-wide" [config]="risk()" />
    </div>
    <div class="dg-table-wrap"><table class="dg-table"><thead><tr><th>Workspace</th><th>Status</th><th>Plan</th><th>Domains</th><th>Active</th><th>Expiring</th><th>Expired</th><th>Unknown</th><th>Users</th></tr></thead><tbody>
      @for (r of rows(); track r.Workspace) { <tr><td>{{r.Workspace}}</td><td>{{r.Status}}</td><td>{{r.Plan}}</td><td>{{r.Domains}}</td><td>{{r.Active}}</td><td>{{r.Expiring}}</td><td>{{r.Expired}}</td><td>{{r.Unknown}}</td><td>{{r.Users}}</td></tr> }
      @empty { <tr><td colspan="9"><div class="dg-empty">No platform report data available.</div></td></tr> }
    </tbody></table></div>
  </div>`,
  styles:[`.charts{display:grid;grid-template-columns:1fr 1fr;gap:1rem}@media(max-width:980px){.charts{grid-template-columns:1fr}}`]
})
export class AdminReportsPageComponent {
  rows = computed(() => (this.data.adminReport()?.rows || []).map(row => ({
    Workspace: row.workspace,
    Status: row.status,
    Plan: row.plan,
    Domains: row.domains,
    Active: row.active,
    Expiring: row.expiring,
    Expired: row.expired,
    Unknown: row.unknown,
    Users: row.users,
  })));
  constructor(public data: DataService) {}
  export(){ downloadCsv('domainguard-platform-report.csv', this.rows()); }
  byAgency = computed<ChartConfiguration>(() => ({ type:'bar', data:{ labels:this.rows().map(r=>r.Workspace), datasets:[{ label:'Domains', data:this.rows().map(r=>r.Domains), backgroundColor:'rgba(94,234,212,.34)', borderColor:'rgba(94,234,212,.8)', borderWidth:1, borderRadius:8 }]}, options:{plugins:{legend:{display:false}}} }));
  risk = computed<ChartConfiguration<'doughnut'>>(() => {
    const counts = this.data.adminOverview()?.domainsByStatus || {};
    const labels = ['Active','Expiring Soon','Expired','Unknown'];
    return { type:'doughnut', data:{ labels, datasets:[{ data:labels.map(label=>counts[label]||0), backgroundColor:['rgba(52,211,153,.72)','rgba(251,191,36,.72)','rgba(251,113,133,.72)','rgba(167,139,250,.65)'], borderColor:'#0b0f20', borderWidth:3 }]}, options:{cutout:'62%'} };
  });
}
