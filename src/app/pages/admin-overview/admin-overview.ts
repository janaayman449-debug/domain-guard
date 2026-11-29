import { Component, computed } from '@angular/core';
import { ChartConfiguration } from 'chart.js';
import { DataService } from '../../core/data.service';
import { StatCardComponent } from '../../components/stat-card/stat-card';
import { ChartCardComponent } from '../../components/chart-card/chart-card';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { formatDateTime } from '../../core/utils';

interface ActivityItem { id: string; title: string; message: string; date: string; }

@Component({
  standalone: true,
  imports: [StatCardComponent, ChartCardComponent, StatusBadgeComponent],
  templateUrl: './admin-overview.html',
  styleUrl: './admin-overview.css'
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
