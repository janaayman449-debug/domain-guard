import { Component, OnInit, computed, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { daysUntil, formatDate, formatDateTime } from '../../core/utils';
import { StatCardComponent } from '../../components/stat-card/stat-card';
import { ChartCardComponent } from '../../components/chart-card/chart-card';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { IntelligenceSearchComponent } from '../../components/intelligence-search/intelligence-search';
import type { ApiIntelligenceScan } from '../../core/api.types';

@Component({
  standalone: true,
  imports: [RouterLink, StatCardComponent, ChartCardComponent, StatusBadgeComponent, IntelligenceSearchComponent],
  templateUrl: './overview.html',
  styleUrl: './overview.css'
})
export class OverviewPageComponent implements OnInit {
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
  recentScans = signal<ApiIntelligenceScan[]>([]);

  constructor(private auth: AuthService, private data: DataService, private router: Router) {}

  ngOnInit(): void {
    this.loadRecentScans();
  }

  async loadRecentScans(): Promise<void> {
    try {
      const result = await this.data.listIntelligenceScans({ limit: 3 });
      this.recentScans.set(result.scans);
    } catch {
      this.recentScans.set([]);
    }
  }

  onIntelligenceScan(domain: string): void {
    this.router.navigate(['/app/intelligence'], { queryParams: { domain } });
  }

  openIntelligenceScan(scan: ApiIntelligenceScan): void {
    this.router.navigate(['/app/intelligence'], { queryParams: { scanId: scan.id } });
  }
  fmt = formatDate; fmtDT = formatDateTime;
  days(v: string|null){ const n = daysUntil(v); return n==null?'—': n<0?`${Math.abs(n)}d overdue`: `${n}d left`; }
  clientName(id: string){ return this.data.clientById(id)?.company || this.data.clientById(id)?.name || 'Client'; }
  healthPct(){ const d=this.domains(); if(!d.length) return 0; return Math.round((d.filter(x=>x.domainStatus==='Active').length / d.length) * 100); }

  expirationChart = computed<ChartConfiguration<'doughnut'>>(() => {
    const d = this.domains();
    return { type: 'doughnut', data: { labels: ['Active','Expiring Soon','Expired','Unknown'], datasets: [{ data: [
      d.filter(x=>x.domainStatus==='Active').length, d.filter(x=>x.domainStatus==='Expiring Soon').length, d.filter(x=>x.domainStatus==='Expired').length, d.filter(x=>x.domainStatus==='Unknown').length
    ], backgroundColor: ['rgba(52,211,153,.72)','rgba(251,191,36,.72)','rgba(255,53,77,.75)','rgba(161,161,170,.6)'], borderColor: '#121217', borderWidth: 3 }] }, options: { cutout: '62%' } };
  });
  renewalChart = computed<ChartConfiguration>(() => {
    const d = this.domains();
    const labels = ['Upcoming','Client Notified','Awaiting Approval','Payment Pending','Renewed'];
    return { type: 'bar', data: { labels, datasets: [{ label: 'Domains', data: labels.map(l=>d.filter(x=>x.renewalStatus===l).length), backgroundColor: ['rgba(161,161,170,.5)','rgba(255,107,122,.45)','rgba(251,191,36,.5)','rgba(251,146,60,.5)','rgba(52,211,153,.58)'], borderColor: ['rgba(161,161,170,.8)','rgba(255,107,122,.8)','rgba(251,191,36,.8)','rgba(251,146,60,.8)','rgba(52,211,153,.85)'], borderWidth: 1, borderRadius: 8 }] }, options: { plugins: { legend: { display: false } } } };
  });
}
