import { Component, computed } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { DataService } from '../../core/data.service';
import { StatCardComponent } from '../../shared/stat-card';
import { ChartCardComponent } from '../../shared/chart-card';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { formatDateTime } from '../../core/utils';

interface ActivityItem { id: string; title: string; message: string; date: string; }

@Component({
  standalone: true,
  imports: [StatCardComponent, ChartCardComponent, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">Platform Command Center</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ROOT] Cross-workspace visibility, platform health, and real administrative activity from MongoDB.</p></div></div>
    <div class="stats">
      <dg-stat-card label="Total Workspaces" [value]="stats()?.workspaces ?? 0" icon="▣" />
      <dg-stat-card label="Active Workspaces" [value]="stats()?.activeWorkspaces ?? 0" icon="◈" />
      <dg-stat-card label="Suspended" [value]="stats()?.suspendedWorkspaces ?? 0" icon="◍" accent="var(--danger)" />
      <dg-stat-card label="Total Users" [value]="stats()?.users ?? 0" icon="◉" />
      <dg-stat-card label="Total Domains" [value]="stats()?.domains ?? 0" icon="⬡" />
      <dg-stat-card label="Checks / 24h" [value]="stats()?.checks24h ?? 0" icon="◌" />
    </div>
    <div class="charts">
      <dg-chart-card title="Workspace Status" sub="Active vs suspended workspaces" [config]="agencyChart()" />
      <dg-chart-card title="Platform Domain Risk" sub="Domain states across all workspaces" [config]="riskChart()" />
    </div>
    <div class="dg-grid" style="grid-template-columns:1fr 1fr;gap:1rem">
      <section class="dg-card" style="padding:1rem"><h2 style="margin:0 0 .7rem;font-size:1rem">Workspaces</h2>
        <div class="list">@for(a of agencies(); track a.id){<div class="row"><div><strong>{{a.name}}</strong><div class="muted small">{{a.ownerName || 'No owner name'}} · {{a.plan}} · {{a.domainCount}} domains</div></div><dg-badge [value]="a.status" /></div>} @empty {<div class="dg-empty">No workspaces found.</div>}</div>
      </section>
      <section class="dg-card" style="padding:1rem"><h2 style="margin:0 0 .7rem;font-size:1rem">Recent Platform Activity</h2>
        <div class="list">@for(e of events().slice(0,7); track e.id){<div class="row"><div><strong>{{e.title}}</strong><div class="muted small">{{e.message}}</div></div><div class="muted small">{{fmtDT(e.date)}}</div></div>} @empty {<div class="dg-empty">No recent activity.</div>}</div>
      </section>
    </div>
  </div>`,
  styles: [`.stats{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:.8rem;margin-bottom:1rem}.charts{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem}.list{display:flex;flex-direction:column;gap:.55rem}.row{display:flex;justify-content:space-between;gap:.75rem;padding:.72rem .78rem;border:1px solid var(--border-dim);border-radius:12px;background:rgba(148,163,255,.025);transition:border-color .2s ease,background .2s ease}.row:hover{border-color:var(--border);background:rgba(148,163,255,.045)}.small{font-size:.8rem}@media(max-width:1200px){.stats{grid-template-columns:repeat(3,1fr)}}@media(max-width:980px){.charts,.dg-grid{grid-template-columns:1fr !important}}@media(max-width:640px){.stats{grid-template-columns:repeat(2,1fr)}}`]
})
export class AdminOverviewPageComponent {
  agencies = computed(() => this.data.agencies());
  stats = computed(() => this.data.adminOverview()?.stats);
  active = computed(() => this.agencies().filter(a=>a.status==='Active'));
  suspended = computed(() => this.agencies().filter(a=>a.status==='Suspended'));
  events = computed<ActivityItem[]>(() => {
    const overview = this.data.adminOverview();
    if (!overview) return [];
    const workspaces = overview.recentWorkspaces.map((workspace) => ({
      id: `workspace-${workspace.id}`,
      title: `Workspace created: ${workspace.name}`,
      message: `${workspace.ownerName || 'No owner'} · ${workspace.plan || 'Starter'} · ${workspace.status}`,
      date: workspace.createdAt,
    }));
    const users = overview.recentUsers.map((user) => ({
      id: `user-${user.id}`,
      title: `User added: ${user.name}`,
      message: `${user.role}${user.workspace ? ` · ${user.workspace}` : ' · Platform'}`,
      date: user.createdAt,
    }));
    return [...workspaces, ...users].sort((a, b) => b.date.localeCompare(a.date));
  });
  constructor(public data: DataService) {}
  fmtDT = formatDateTime;
  agencyChart = computed<ChartConfiguration<'doughnut'>>(() => ({ type:'doughnut', data:{ labels:['Active','Suspended'], datasets:[{ data:[this.active().length,this.suspended().length], backgroundColor:['rgba(52,211,153,.72)','rgba(251,113,133,.72)'], borderColor:'#0b0f20', borderWidth:3 }]}, options:{cutout:'62%'} }));
  riskChart = computed<ChartConfiguration>(() => {
    const counts = this.data.adminOverview()?.domainsByStatus || {};
    const labels = ['Active','Expiring Soon','Expired','Unknown'];
    return { type:'bar', data:{ labels, datasets:[{ label:'Domains', data:labels.map(label=>counts[label]||0), backgroundColor:['rgba(52,211,153,.52)','rgba(251,191,36,.55)','rgba(251,113,133,.55)','rgba(167,139,250,.55)'], borderColor:['rgba(52,211,153,.8)','rgba(251,191,36,.8)','rgba(251,113,133,.8)','rgba(167,139,250,.8)'], borderWidth:1, borderRadius:8 }]}, options:{plugins:{legend:{display:false}}} };
  });
}
