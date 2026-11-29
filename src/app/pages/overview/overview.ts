import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { daysUntil, formatDate, formatDateTime } from '../../core/utils';
import { StatCardComponent } from '../../components/stat-card/stat-card';
import { ChartCardComponent } from '../../components/chart-card/chart-card';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';

@Component({
  standalone: true,
  imports: [RouterLink, StatCardComponent, ChartCardComponent, StatusBadgeComponent],
  templateUrl: './overview.html',
  styleUrl: './overview.css'
})
export class OverviewPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  domains = computed(() => this.data.domainsForAgency(this.agencyId()));
  clients = computed(() => this.data.clientsForAgency(this.agencyId()));
  expiringSoon = computed(() => this.domains().filter(d => d.domainStatus === 'Expiring Soon'));
  expired = computed(() => this.domains().filter(d => d.domainStatus === 'Expired'));
  unknown = computed(() => this.domains().filter(d => d.domainStatus === 'Unknown'));
  sslAtRisk = computed(() => this.domains().filter(d => ['Expiring Soon','Expired','Invalid','Unreachable'].includes(d.sslStatus)));
  sslExpired = computed(() => this.domains().filter(d => d.sslStatus === 'Expired'));
  sslExpiring = computed(() => this.domains().filter(d => d.sslStatus === 'Expiring Soon'));
  sslValid = computed(() => this.domains().filter(d => d.sslStatus === 'Valid'));
  unread = computed(() => this.data.notificationsFor(this.auth.user()).filter(n => !n.read).length);
  upcoming = computed(() => this.domains().filter(d => d.expirationDate).sort((a,b)=>(a.expirationDate||'').localeCompare(b.expirationDate||'')).slice(0,5));
  recentNotifications = computed(() => this.data.notificationsFor(this.auth.user()).slice(0,5));
  recentActivity = computed(() => this.domains().flatMap(d => d.history.map(h => ({ ...h, domain: d.name }))).sort((a,b)=>b.date.localeCompare(a.date)).slice(0,6));

  constructor(private auth: AuthService, private data: DataService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  days(v: string|null){ const n = daysUntil(v); return n==null?'—': n<0?`${Math.abs(n)}d overdue`: `${n}d left`; }
  clientName(id: string){ return this.data.clientById(id)?.company || this.data.clientById(id)?.name || 'Client'; }
  healthPct(){ const d=this.domains(); if(!d.length) return 0; return Math.round((d.filter(x=>x.domainStatus==='Active').length / d.length) * 100); }

  expirationChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const d = this.domains();
    return { type: 'doughnut', data: { labels: ['Active','Expiring Soon','Expired','Unknown'], datasets: [{ data: [
      d.filter(x=>x.domainStatus==='Active').length, d.filter(x=>x.domainStatus==='Expiring Soon').length, d.filter(x=>x.domainStatus==='Expired').length, d.filter(x=>x.domainStatus==='Unknown').length
    ], backgroundColor: ['rgba(52,211,153,.72)','rgba(251,191,36,.72)','rgba(251,113,133,.72)','rgba(167,139,250,.65)'], borderColor: '#0b0f20', borderWidth: 3 }] }, options: { cutout: '62%' } };
  });
  renewalChart = computed<ChartConfiguration>(() => {
    const d = this.domains();
    const labels = ['Upcoming','Client Notified','Awaiting Approval','Payment Pending','Renewed'];
    return { type: 'bar', data: { labels, datasets: [{ label: 'Domains', data: labels.map(l=>d.filter(x=>x.renewalStatus===l).length), backgroundColor: ['rgba(167,139,250,.5)','rgba(56,189,248,.5)','rgba(251,191,36,.5)','rgba(251,113,133,.5)','rgba(52,211,153,.58)'], borderColor: ['rgba(167,139,250,.8)','rgba(56,189,248,.8)','rgba(251,191,36,.8)','rgba(251,113,133,.8)','rgba(52,211,153,.85)'], borderWidth: 1, borderRadius: 8 }] }, options: { plugins: { legend: { display: false } } } };
  });
}
