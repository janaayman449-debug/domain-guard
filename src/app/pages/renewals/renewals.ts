import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Domain, RenewalStatus } from '../../core/models';
import { daysUntil, formatDate, formatDateTime, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';
import { ToastService } from '../../core/toast.service';

const NEXT_STATUS: Record<RenewalStatus, RenewalStatus[]> = {
  Upcoming: ['Client Notified'],
  'Client Notified': ['Awaiting Approval'],
  'Awaiting Approval': ['Payment Pending'],
  'Payment Pending': ['Renewed'],
  Renewed: [],
};

const STATUS_HINTS: Record<RenewalStatus, string> = {
  Upcoming: 'Expiry is tracked. Notify the client.',
  'Client Notified': 'Client knows. Wait for their approval.',
  'Awaiting Approval': 'Approval pending before payment.',
  'Payment Pending': 'Payment is being collected.',
  Renewed: 'Registrar renewal confirmed with a new expiry.',
};

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent, DialogA11yDirective],
  templateUrl: './renewals.html',
  styleUrl: './renewals.css'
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
  statusHint(s: RenewalStatus){ return STATUS_HINTS[s]; }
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
