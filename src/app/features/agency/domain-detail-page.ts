import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDate, formatDateTime, daysUntil } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [RouterLink, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    @if (domain(); as d) {
      <div class="dg-page-header">
        <div><a routerLink="/app/domains" class="muted mono" style="font-size:.8rem">← DOMAIN REGISTRY</a><h1 class="dg-page-title mono" style="margin-top:.2rem">{{ d.name }}</h1><p class="dg-page-sub mono" style="font-size:.82rem">Asset profile, live RDAP history, and renewal context from MongoDB.</p></div>
        <div class="dg-toolbar"><a class="dg-btn sm" routerLink="/app/monitoring">LIVE MONITORING</a><button class="dg-btn primary" (click)="check()" [disabled]="checking()">{{ checking() ? 'SCANNING…' : 'SCAN DOMAIN' }}</button></div>
      </div>
      <div class="grid">
        <section class="dg-card panel">
          <h2>Domain Information</h2>
          <div class="kv">
            <div><span>Associated Client</span><strong>{{ clientName(d.clientId) }}</strong></div>
            <div><span>Registrar</span><strong>{{ d.registrar || '—' }}</strong></div>
            <div><span>Expiration Date</span><strong>{{ fmt(d.expirationDate) }} @if(days(d.expirationDate) !== null){<span class="muted">({{ days(d.expirationDate) }} days)</span>}</strong></div>
            <div><span>Expiration Data Source</span><strong>{{ d.expirationSource }}</strong></div>
            <div><span>Monitoring Status</span><dg-badge [value]="d.monitoringStatus" /></div>
            <div><span>Last Checked</span><strong>{{ fmtDT(d.lastChecked) }}</strong></div>
            <div><span>Domain Status</span><dg-badge [value]="d.domainStatus" /></div>
            <div><span>Verification</span><dg-badge [value]="d.verificationStatus" /></div>
            <div><span>Renewal Status</span><dg-badge [value]="d.renewalStatus" /></div>
            <div><span>Expiry Confidence</span><strong>{{ d.expiryConfidence || 'unknown' }}</strong></div>
            <div style="grid-column:1/-1"><span>Renewal Notes</span><div>{{ d.renewalNotes || '—' }}</div></div>
            <div style="grid-column:1/-1"><span>Latest Monitoring Message</span><div>{{ d.lastCheckMessage || 'No live RDAP check has run yet.' }}</div></div>
          </div>
        </section>
        <section class="dg-card panel">
          <h2>Monitoring History</h2>
          <div class="history">
            @for (h of d.history; track h.id) {
              <div class="h-item">
                <div class="h-top"><dg-badge [value]="h.result" /><span class="muted small">{{ fmtDT(h.date) }}</span></div>
                <div>{{ h.message }}</div>
                <div class="muted small">Source: {{ h.source }} @if(h.expirationDate){ · Expiration: {{ fmt(h.expirationDate) }}}</div>
              </div>
            } @empty { <div class="dg-empty">No monitoring history recorded.</div> }
          </div>
        </section>
      </div>
    } @else {
      <div class="dg-empty">Domain not found. <a routerLink="/app/domains">Return to domains</a>.</div>
    }
  </div>`,
  styles: [`
    .grid{display:grid;grid-template-columns:.95fr 1.05fr;gap:1rem;align-items:start}
    .panel{padding:1rem}.panel h2{margin:0 0 .8rem;font-size:1rem}
    .kv{display:grid;grid-template-columns:1fr 1fr;gap:.75rem}
    .kv span{display:block;color:var(--text-muted);font-size:.78rem;text-transform:uppercase;letter-spacing:.04em;margin-bottom:.15rem}
    .history{display:flex;flex-direction:column;gap:.6rem;max-height:620px;overflow:auto}
    .h-item{padding:.72rem .78rem;border:1px solid var(--border-dim);border-radius:12px;background:rgba(148,163,255,.025)}
    .h-top{display:flex;justify-content:space-between;gap:.5rem;align-items:center;margin-bottom:.25rem}
    .small{font-size:.8rem}
    @media (max-width:980px){.grid,.kv{grid-template-columns:1fr}}
  `]
})
export class DomainDetailPageComponent {
  private route = inject(ActivatedRoute);
  private id = toSignal(this.route.paramMap.pipe(map(p => p.get('id') || '')), { initialValue: '' });
  checking = signal(false);
  domain = computed(() => {
    const d = this.data.domainById(this.id());
    const u = this.auth.user();
    if (!d || (u?.role !== 'super_admin' && d.workspaceId !== u?.workspaceId)) return null;
    return d;
  });
  constructor(private data: DataService, private auth: AuthService, private toast: ToastService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  days(v: string|null){ return daysUntil(v); }
  clientName(id: string){ return this.data.clientById(id)?.company || '—'; }
  async check(){
    const d = this.domain();
    if(!d) return;
    this.checking.set(true);
    try {
      const result = await this.data.checkDomain(d.id);
      this.toast.success('RDAP check complete', result.message);
    } catch (error) {
      this.toast.error('RDAP check failed', error instanceof Error ? error.message : 'The check could not be completed.');
    } finally {
      this.checking.set(false);
    }
  }
}
