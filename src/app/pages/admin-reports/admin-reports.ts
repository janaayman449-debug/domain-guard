import { Component, computed } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { DataService } from '../../core/data.service';
import { downloadCsv } from '../../core/utils';
import { ChartCardComponent } from '../../components/chart-card/chart-card';

@Component({
  standalone: true,
  imports: [ChartCardComponent],
  templateUrl: './admin-reports.html',
  styleUrl: './admin-reports.css'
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
