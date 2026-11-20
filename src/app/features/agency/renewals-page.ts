import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Domain, RenewalStatus } from '../../core/models';
import { daysUntil, formatDate, formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

const NEXT_STATUS: Record<RenewalStatus, RenewalStatus[]> = {
  Upcoming: ['Client Notified'],
  'Client Notified': ['Awaiting Approval'],
  'Awaiting Approval': ['Payment Pending'],
  'Payment Pending': ['Renewed'],
  Renewed: [],
};

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Renewal Operations</h1><p class="dg-page-sub mono" style="font-size:.82rem">Enforced workflow transitions, notes, and deadlines from MongoDB.</p></div>
    </div>
    <div class="dg-grid" style="grid-template-columns:repeat(5,minmax(0,1fr));margin-bottom:1rem">
      @for (s of statuses; track s) { <div class="dg-card" style="padding:.8rem"><div class="muted small">{{ s }}</div><div style="font-size:1.35rem;font-weight:800">{{ byStatus(s).length }}</div></div> }
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <input class="dg-input" style="max-width:320px" placeholder="Search domains or clients…" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      <select class="dg-select" style="max-width:240px" [ngModel]="f()" (ngModelChange)="f.set($event)"><option value="all">All renewal statuses</option>@for(s of statuses;track s){<option [value]="s">{{s}}</option>}</select>
      <label style="display:flex;align-items:center;gap:.4rem;color:var(--text-muted);font-size:.9rem"><input type="checkbox" [ngModel]="upcomingOnly()" (ngModelChange)="upcomingOnly.set($event)" /> Upcoming deadlines (30 days)</label>
    </div></div>
    <div class="dg-table-wrap">
      <table class="dg-table" style="min-width:980px"><thead><tr><th>Domain</th><th>Client</th><th>Expiration / Deadline</th><th>Renewal Status</th><th>Notes</th><th>Actions</th></tr></thead><tbody>
        @for (d of filtered(); track d.id) {
          <tr>
            <td class="mono"><a [routerLink]="['/app/domains',d.id]">{{ d.name }}</a></td>
            <td>{{ clientName(d.clientId) }}</td>
            <td>{{ fmt(d.expirationDate) }} <div class="muted small">{{ deadlineText(d.expirationDate) }}</div></td>
            <td><dg-badge [value]="d.renewalStatus" /></td>
            <td class="muted small" style="max-width:240px">{{ d.renewalNotes || '—' }}</td>
            <td><div class="dg-toolbar"><button class="dg-btn sm" (click)="openUpdate(d)" [disabled]="d.renewalStatus==='Renewed'">Advance Status</button><button class="dg-btn sm ghost" (click)="openHistory(d)">History</button></div></td>
          </tr>
        } @empty { <tr><td colspan="6"><div class="dg-empty">No renewal records match the filters.</div></td></tr> }
      </tbody></table>
    </div>
  </div>
  @if (editing()) {
    <div class="dg-modal-backdrop" (click)="editing.set(null)"><div class="dg-modal" style="width:min(560px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1.05rem">Advance Renewal — <span class="mono">{{ editing()!.name }}</span></h2><button class="dg-btn sm ghost" (click)="editing.set(null)">×</button></div>
      <form (ngSubmit)="saveUpdate()"><div class="dg-modal-body dg-grid" style="gap:.75rem">
        <div class="muted small mono">CURRENT: {{ editing()!.renewalStatus }} → NEXT: {{ editStatus }}</div>
        <div class="dg-field"><label class="dg-label">Next Workflow Status</label><select class="dg-select" name="status" [(ngModel)]="editStatus">@for(s of nextStatuses();track s){<option [value]="s">{{s}}</option>}</select></div>
        @if (editStatus === 'Renewed') {
          <div class="dg-field"><label class="dg-label">Confirmed New Expiration Date</label><input class="dg-input" name="newExpiry" [(ngModel)]="editExpiry" type="date" required /><div class="muted small">Required to confirm renewal. The date must be in the future and later than the current expiry.</div></div>
        }
        <div class="dg-field"><label class="dg-label">Renewal Notes</label><textarea class="dg-textarea" name="note" [(ngModel)]="editNote" rows="3" placeholder="Add context, client communication, approval/payment details…"></textarea></div>
      </div><div class="dg-modal-footer"><button type="button" class="dg-btn" (click)="editing.set(null)" [disabled]="saving()">Cancel</button><button class="dg-btn primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save Transition' }}</button></div></form>
    </div></div>
  }
  @if (historyDomain()) {
    <div class="dg-modal-backdrop" (click)="historyDomain.set(null)"><div class="dg-modal" style="width:min(640px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1.05rem">Renewal History — <span class="mono">{{ historyDomain()!.name }}</span></h2><button class="dg-btn sm ghost" (click)="historyDomain.set(null)">×</button></div>
      <div class="dg-modal-body" style="display:flex;flex-direction:column;gap:.6rem">
        @if (historyLoading()) { <div class="dg-empty">Loading renewal history…</div> }
        @for (e of data.renewalEventsForDomain(historyDomain()!.id); track e.id) {
          <div style="padding:.72rem .78rem;border:1px solid var(--border-dim);border-radius:12px;background:rgba(148,163,255,.025)"><div style="display:flex;justify-content:space-between;gap:.5rem"><dg-badge [value]="e.status" /><span class="muted small">{{ fmtDT(e.date) }}</span></div><div style="margin-top:.25rem">{{ e.note || 'Status updated.' }}</div><div class="muted small">By {{ e.actor }}@if (e.fromStatus) { · from {{ e.fromStatus }}}</div></div>
        } @empty { @if (!historyLoading()) { <div class="dg-empty">No renewal history events recorded.</div> } }
      </div>
    </div></div>
  }`,
  styles: [` .small{font-size:.8rem} @media(max-width:1000px){.dg-grid{grid-template-columns:repeat(2,1fr) !important}} `]
})
export class RenewalsPageComponent {
  statuses: RenewalStatus[] = ['Upcoming','Client Notified','Awaiting Approval','Payment Pending','Renewed'];
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  domains = computed(() => this.data.domainsForAgency(this.agencyId()));
  q = signal(''); f = signal('all'); upcomingOnly = signal(false);
  editing = signal<Domain|null>(null); historyDomain = signal<Domain|null>(null);
  editStatus: RenewalStatus = 'Client Notified'; editNote = ''; editExpiry = '';
  saving = signal(false); historyLoading = signal(false);
  nextStatuses = computed(() => {
    const domain = this.editing();
    return domain ? NEXT_STATUS[domain.renewalStatus] : [];
  });
  filtered = computed(() => this.domains().filter(d => {
    const c = this.data.clientById(d.clientId);
    if (!matches(this.q(), d.name, c?.company, c?.name)) return false;
    if (this.f()!=='all' && d.renewalStatus !== this.f()) return false;
    if (this.upcomingOnly()) { const n = daysUntil(d.expirationDate); if (n==null || n < 0 || n > 30) return false; }
    return true;
  }).sort((a,b)=>(a.expirationDate||'9999').localeCompare(b.expirationDate||'9999')));
  constructor(public auth: AuthService, public data: DataService, private toast: ToastService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  byStatus(s: RenewalStatus){ return this.domains().filter(d=>d.renewalStatus===s); }
  clientName(id: string){ return this.data.clientById(id)?.company || '—'; }
  deadlineText(v: string|null){ const n=daysUntil(v); if(n==null) return 'No expiration date'; if(n<0) return `${Math.abs(n)} days overdue`; if(n===0) return 'Expires today'; return `${n} days left`; }
  openUpdate(d: Domain){
    const next = NEXT_STATUS[d.renewalStatus];
    if (!next.length) {
      this.toast.info('Renewal complete', 'This domain has reached the final Renewed state.');
      return;
    }
    this.editing.set(d);
    this.editStatus = next[0];
    this.editNote = d.renewalNotes || '';
    this.editExpiry = '';
  }
  async saveUpdate(){
    const d=this.editing();
    if(!d) return;
    if(this.editStatus === 'Renewed' && !this.editExpiry) {
      this.toast.error('Date required', 'Enter the confirmed new expiration date before marking the domain renewed.');
      return;
    }
    this.saving.set(true);
    try {
      const newExpiry = this.editExpiry ? new Date(`${this.editExpiry}T00:00:00.000Z`).toISOString() : undefined;
      await this.data.updateRenewal(d.id, this.editStatus, this.editNote, newExpiry);
      this.toast.success('Renewal updated', `${d.name} moved to ${this.editStatus}.`);
      this.editing.set(null);
    } catch (error) {
      this.toast.error('Renewal not updated', error instanceof Error ? error.message : 'The transition was rejected.');
    } finally {
      this.saving.set(false);
    }
  }
  async openHistory(d: Domain){
    this.historyDomain.set(d);
    this.historyLoading.set(true);
    try { await this.data.loadRenewalHistory(d.id); }
    catch (error) { this.toast.error('History not loaded', error instanceof Error ? error.message : 'The request failed.'); }
    finally { this.historyLoading.set(false); }
  }
}
