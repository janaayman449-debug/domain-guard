import { Component, computed } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ChartConfiguration } from 'chart.js';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { daysUntil, formatDate, formatDateTime } from '../../core/utils';
import { StatCardComponent } from '../../shared/stat-card';
import { ChartCardComponent } from '../../shared/chart-card';
import { StatusBadgeComponent } from '../../shared/status-badge';

@Component({
  standalone: true,
  imports: [RouterLink, StatCardComponent, ChartCardComponent, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">System Overview</h1><p class="dg-page-sub mono" style="font-size:.82rem">AGENCY COMMAND CENTER // portfolio health, renewal risk, and monitoring signals.</p></div>
      <div class="dg-toolbar"><a class="dg-btn sm" routerLink="/app/domains">DOMAIN REGISTRY</a><a class="dg-btn sm primary" routerLink="/app/monitoring">RUN MONITORING</a></div>
    </div>

    <div class="command-top">
      <section class="dg-card cyber-panel feature-panel scanline-sweep">
        <div class="feature-head mono"><span class="sys-online" style="font-size:.68rem">Live Feed</span><span>DOMAIN NETWORK OVERVIEW</span></div>
        <div class="feature-body">
          <div class="net-stats">
            <div class="net-main"><div class="net-val display neon-text">{{ domains().length }}</div><div class="mono muted">ASSETS TRACKED</div></div>
            <div class="net-risk">
              <div class="risk-row"><span class="mono">EXPIRING</span><strong style="color:var(--warning)">{{ expiringSoon().length }}</strong></div>
              <div class="risk-row"><span class="mono">EXPIRED</span><strong style="color:var(--danger)">{{ expired().length }}</strong></div>
              <div class="risk-row"><span class="mono">UNKNOWN</span><strong style="color:var(--neon-2)">{{ unknown().length }}</strong></div>
              <div class="risk-row"><span class="mono">ALERTS</span><strong class="neon-text">{{ unread() }}</strong></div>
            </div>
          </div>
          <div class="net-bar mono"><span>PORTFOLIO HEALTH</span><div class="track"><i [style.width.%]="healthPct()"></i></div><span class="neon-text">{{ healthPct() }}%</span></div>
        </div>
      </section>
      <div class="stats-side stagger">
        <dg-stat-card label="Total Domains" [value]="domains().length" icon="⬡" />
        <dg-stat-card label="Total Clients" [value]="clients().length" icon="◉" />
        <dg-stat-card label="Expiring Soon" [value]="expiringSoon().length" icon="◔" accent="var(--warning)" />
        <dg-stat-card label="Expired Domains" [value]="expired().length" icon="◍" accent="var(--danger)" />
        <dg-stat-card label="Unknown Expiration" [value]="unknown().length" icon="?" accent="var(--neon-2)" />
        <dg-stat-card label="Unread Alerts" [value]="unread()" icon="◌" />
      </div>
    </div>

    <div class="charts">
      <dg-chart-card title="Domain Expiration Overview" sub="Portfolio distribution by expiration state" [config]="expirationChart()" />
      <dg-chart-card title="Renewal Status Distribution" sub="Workflow states across monitored assets" [config]="renewalChart()" />
    </div>
    <div class="panels">
      <section class="dg-card panel cyber-panel">
        <div class="panel-head"><h2 class="mono">RECENT MONITORING ACTIVITY</h2><a routerLink="/app/monitoring">Live Monitoring</a></div>
        <div class="list">
          @for (a of recentActivity(); track a.id) {
            <div class="row"><div><div class="mono strong">{{ a.domain }}</div><div class="muted small">{{ a.message }}</div></div><div class="right"><dg-badge [value]="a.result" /><div class="muted small mono">{{ fmtDT(a.date) }}</div></div></div>
          } @empty { <div class="dg-empty">No monitoring activity yet.</div> }
        </div>
      </section>
      <section class="dg-card panel cyber-panel">
        <div class="panel-head"><h2 class="mono">UPCOMING EXPIRATIONS</h2><a routerLink="/app/renewals">Renewal Ops</a></div>
        <div class="list">
          @for (d of upcoming(); track d.id) {
            <a class="row link" [routerLink]="['/app/domains', d.id]"><div><div class="mono strong">{{ d.name }}</div><div class="muted small">{{ clientName(d.clientId) }} · {{ fmt(d.expirationDate) }}</div></div><div class="right"><dg-badge [value]="d.domainStatus" /><div class="muted small mono">{{ days(d.expirationDate) }}</div></div></a>
          } @empty { <div class="dg-empty">No upcoming expirations in the next window.</div> }
        </div>
      </section>
      <section class="dg-card panel cyber-panel">
        <div class="panel-head"><h2 class="mono">RECENT ALERTS</h2><a routerLink="/app/notifications">Alerts Center</a></div>
        <div class="list">
          @for (n of recentNotifications(); track n.id) {
            <div class="row"><div><div class="strong">{{ n.title }}</div><div class="muted small">{{ n.message }}</div></div><div class="right"><span class="dg-badge" [class.active]="!n.read" [class.unknown]="n.read">{{ n.read ? 'Read':'New' }}</span><div class="muted small mono">{{ fmtDT(n.date) }}</div></div></div>
          } @empty { <div class="dg-empty">No alerts.</div> }
        </div>
      </section>
      <section class="dg-card panel cyber-panel">
        <div class="panel-head"><h2 class="mono">DOMAIN HEALTH</h2><a routerLink="/app/domains">All Assets</a></div>
        <div class="health">
          @for (d of domains().slice(0,6); track d.id) {
            <div class="health-row"><div class="mono">{{ d.name }}</div><div class="health-meta"><dg-badge [value]="d.monitoringStatus" /><dg-badge [value]="d.verificationStatus" /></div></div>
          } @empty { <div class="dg-empty">Add domains to see health signals.</div> }
        </div>
      </section>
    </div>
  </div>`,
  styles: [`
    .command-top{display:grid;grid-template-columns:1.15fr 1fr;gap:1rem;margin-bottom:1rem;align-items:start}
    .feature-panel{padding:0;min-height:100%}
    .feature-head{display:flex;justify-content:space-between;gap:.75rem;align-items:center;padding:.75rem 1rem;border-bottom:1px solid var(--border);color:var(--text-muted);font-size:.72rem;letter-spacing:.08em}
    .feature-body{padding:1rem}
    .net-stats{display:flex;gap:1rem;align-items:flex-start;flex-wrap:wrap}
    .net-main{padding:.5rem 0}.net-val{font-size:clamp(2.4rem,4vw,3.4rem);line-height:1}
    .net-risk{flex:1;min-width:220px;display:grid;gap:.45rem}
    .risk-row{display:flex;justify-content:space-between;align-items:center;padding:.48rem .62rem;border:1px solid var(--border-dim);border-radius:10px;background:rgba(148,163,255,.025);font-size:.78rem}
    .net-bar{display:grid;grid-template-columns:auto 1fr auto;gap:.6rem;align-items:center;margin-top:1rem;font-size:.7rem;color:var(--text-muted)}
    .track{height:8px;border:1px solid var(--border);border-radius:999px;overflow:hidden;background:rgba(148,163,255,.04)}.track i{display:block;height:100%;background:linear-gradient(90deg,var(--accent),var(--neon-2),var(--neon));box-shadow:0 0 16px rgba(94,234,212,.25);transition:width .6s ease}
    .stats-side{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:.8rem}
    .charts{display:grid;grid-template-columns:1fr 1fr;gap:1rem;margin-bottom:1rem}
    .panels{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
    .panel{padding:1rem}.panel-head{display:flex;justify-content:space-between;gap:.75rem;align-items:center;margin-bottom:.7rem}.panel-head h2{margin:0;font-size:.78rem;letter-spacing:.08em;color:var(--text-muted)}
    .list,.health{display:flex;flex-direction:column;gap:.55rem}
    .row{display:flex;justify-content:space-between;gap:.75rem;padding:.68rem .75rem;border:1px solid var(--border-dim);border-radius:12px;background:rgba(7,10,22,.35);transition:border-color .15s ease,background .15s ease}
    .row.link:hover{border-color:var(--border);background:rgba(94,234,212,.04)}
    .strong{font-weight:600}.small{font-size:.78rem}.right{display:flex;flex-direction:column;align-items:flex-end;gap:.25rem;text-align:right}
    .health-row{display:flex;justify-content:space-between;gap:.75rem;align-items:center;padding:.58rem .72rem;border:1px solid var(--border-dim);border-radius:10px;background:rgba(148,163,255,.025)}
    .health-meta{display:flex;gap:.35rem;flex-wrap:wrap;justify-content:flex-end}
    @media (max-width:1200px){.command-top{grid-template-columns:1fr}}
    @media (max-width:980px){.charts,.panels{grid-template-columns:1fr}}
    @media (max-width:640px){.stats-side{grid-template-columns:1fr}}
  `]
})
export class OverviewPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  domains = computed(() => this.data.domainsForAgency(this.agencyId()));
  clients = computed(() => this.data.clientsForAgency(this.agencyId()));
  expiringSoon = computed(() => this.domains().filter(d => d.domainStatus === 'Expiring Soon'));
  expired = computed(() => this.domains().filter(d => d.domainStatus === 'Expired'));
  unknown = computed(() => this.domains().filter(d => d.domainStatus === 'Unknown'));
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
