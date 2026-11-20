import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Client } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Client Registry</h1><p class="dg-page-sub mono" style="font-size:.82rem">Manage client organizations and their monitored domain portfolios.</p></div>
      <div class="dg-toolbar"><button class="dg-btn primary" (click)="openAdd()">Add Client</button></div>
    </div>
    <div class="dg-card" style="padding:.8rem; margin-bottom:1rem">
      <div class="dg-toolbar">
        <input class="dg-input" style="max-width:320px" placeholder="Search clients, company, email…" [ngModel]="q()" (ngModelChange)="q.set($event)" />
        <select class="dg-select" style="max-width:220px" [ngModel]="hasDomains()" (ngModelChange)="hasDomains.set($event)">
          <option value="all">All clients</option><option value="with">With domains</option><option value="without">Without domains</option>
        </select>
      </div>
    </div>
    <div class="dg-table-wrap">
      <table class="dg-table">
        <thead><tr><th>Client</th><th>Company</th><th>Contact</th><th>Domains</th><th>Created</th><th>Actions</th></tr></thead>
        <tbody>
          @for (c of filtered(); track c.id) {
            <tr>
              <td><div style="font-weight:600">{{ c.name }}</div><div class="muted" style="font-size:.82rem">{{ c.notes || '—' }}</div></td>
              <td>{{ c.company }}</td>
              <td><div>{{ c.email }}</div><div class="muted" style="font-size:.82rem">{{ c.phone }}</div></td>
              <td><span class="dg-badge active">{{ domainCount(c.id) }}</span></td>
              <td>{{ fmt(c.createdAt) }}</td>
              <td><div class="dg-toolbar"><button class="dg-btn sm" (click)="view(c)">View</button><button class="dg-btn sm" (click)="edit(c)">Edit</button><button class="dg-btn sm danger" (click)="confirmDelete(c)">Delete</button></div></td>
            </tr>
          } @empty { <tr><td colspan="6"><div class="dg-empty">No clients match the current filters.</div></td></tr> }
        </tbody>
      </table>
    </div>
  </div>

  @if (formOpen()) {
    <div class="dg-modal-backdrop" (click)="closeForm()">
      <div class="dg-modal" (click)="$event.stopPropagation()">
        <div class="dg-modal-header"><h2 style="margin:0;font-size:1.1rem">{{ editingId() ? 'Edit Client' : 'Add Client' }}</h2><button class="dg-btn sm ghost" (click)="closeForm()">×</button></div>
        <form (ngSubmit)="save()">
          <div class="dg-modal-body dg-grid" style="grid-template-columns:1fr 1fr; gap:.75rem">
            <div class="dg-field"><label class="dg-label">Client Name</label><input class="dg-input" name="name" [(ngModel)]="form.name" required />@if(submitted()&&!form.name){<div class="dg-error">Required.</div>}@else{<div class="dg-error"></div>}</div>
            <div class="dg-field"><label class="dg-label">Company Name</label><input class="dg-input" name="company" [(ngModel)]="form.company" required />@if(submitted()&&!form.company){<div class="dg-error">Required.</div>}@else{<div class="dg-error"></div>}</div>
            <div class="dg-field"><label class="dg-label">Email</label><input class="dg-input" name="email" [(ngModel)]="form.email" type="email" required />@if(submitted()&&!form.email){<div class="dg-error">Required.</div>}@else{<div class="dg-error"></div>}</div>
            <div class="dg-field"><label class="dg-label">Phone Number</label><input class="dg-input" name="phone" [(ngModel)]="form.phone" /></div>
            <div class="dg-field" style="grid-column:1/-1"><label class="dg-label">Additional Notes</label><textarea class="dg-textarea" name="notes" [(ngModel)]="form.notes" rows="3"></textarea></div>
          </div>
          <div class="dg-modal-footer"><button type="button" class="dg-btn" (click)="closeForm()">Cancel</button><button class="dg-btn primary" type="submit">{{ editingId() ? 'Save Changes' : 'Create Client' }}</button></div>
        </form>
      </div>
    </div>
  }
  @if (viewing()) {
    <div class="dg-modal-backdrop" (click)="viewing.set(null)">
      <div class="dg-modal" (click)="$event.stopPropagation()">
        <div class="dg-modal-header"><h2 style="margin:0;font-size:1.1rem">{{ viewing()!.company }}</h2><button class="dg-btn sm ghost" (click)="viewing.set(null)">×</button></div>
        <div class="dg-modal-body">
          <div class="dg-grid" style="grid-template-columns:1fr 1fr;gap:.75rem;margin-bottom:1rem">
            <div><div class="muted small">Client</div><strong>{{ viewing()!.name }}</strong></div>
            <div><div class="muted small">Email</div><strong>{{ viewing()!.email }}</strong></div>
            <div><div class="muted small">Phone</div><strong>{{ viewing()!.phone || '—' }}</strong></div>
            <div><div class="muted small">Created</div><strong>{{ fmt(viewing()!.createdAt) }}</strong></div>
            <div style="grid-column:1/-1"><div class="muted small">Notes</div><div>{{ viewing()!.notes || '—' }}</div></div>
          </div>
          <h3 style="margin:0 0 .5rem;font-size:1rem">Associated Domains</h3>
          <div class="dg-table-wrap">
            <table class="dg-table" style="min-width:0"><thead><tr><th>Domain</th><th>Status</th><th>Expiration</th></tr></thead><tbody>
              @for (d of domainsFor(viewing()!.id); track d.id) {
                <tr><td class="mono"><a [routerLink]="['/app/domains', d.id]" (click)="viewing.set(null)">{{ d.name }}</a></td><td><span [class]="'dg-badge ' + d.domainStatus.toLowerCase().replace(' ','-')">{{ d.domainStatus }}</span></td><td>{{ fmt(d.expirationDate) }}</td></tr>
              } @empty { <tr><td colspan="3"><div class="dg-empty">No domains for this client.</div></td></tr> }
            </tbody></table>
          </div>
        </div>
      </div>
    </div>
  }
  @if (deleting()) {
    <div class="dg-modal-backdrop" (click)="deleting.set(null)"><div class="dg-modal" style="width:min(460px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1.05rem">Delete client?</h2></div>
      <div class="dg-modal-body"><p style="margin:0;color:var(--text-muted)">This will permanently remove <strong>{{ deleting()!.company }}</strong> and its associated domains, monitoring history, renewal records, and alerts.</p></div>
      <div class="dg-modal-footer"><button class="dg-btn" (click)="deleting.set(null)">Cancel</button><button class="dg-btn danger" (click)="doDelete()">Delete</button></div>
    </div></div>
  }
  `,
  styles: [`@media (max-width:700px){ .dg-modal-body.dg-grid{grid-template-columns:1fr !important} }`]
})
export class ClientsPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  q = signal(''); hasDomains = signal('all');
  formOpen = signal(false); editingId = signal<string|null>(null); submitted = signal(false);
  viewing = signal<Client|null>(null); deleting = signal<Client|null>(null);
  form: any = { name:'', company:'', email:'', phone:'', notes:'' };
  filtered = computed(() => this.data.clientsForAgency(this.agencyId()).filter(c => {
    if (!matches(this.q(), c.name, c.company, c.email)) return false;
    const n = this.domainCount(c.id);
    if (this.hasDomains()==='with' && n===0) return false;
    if (this.hasDomains()==='without' && n>0) return false;
    return true;
  }));
  constructor(private auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmt = formatDate;
  domainCount(id: string) { return this.data.domains().filter(d => d.clientId === id).length; }
  domainsFor(id: string) { return this.data.domains().filter(d => d.clientId === id); }
  openAdd(){ this.form = { name:'', company:'', email:'', phone:'', notes:'' }; this.editingId.set(null); this.submitted.set(false); this.formOpen.set(true); }
  edit(c: Client){ this.form = { name:c.name, company:c.company, email:c.email, phone:c.phone, notes:c.notes }; this.editingId.set(c.id); this.submitted.set(false); this.formOpen.set(true); }
  view(c: Client){ this.viewing.set(c); }
  closeForm(){ this.formOpen.set(false); }
  async save(){
    this.submitted.set(true);
    if(!this.form.name || !this.form.company || !this.form.email) return;
    try {
      if (this.editingId()) {
        await this.data.updateClient(this.editingId()!, {
          name: this.form.name,
          company: this.form.company,
          email: this.form.email,
          phone: this.form.phone || '',
          notes: this.form.notes || '',
        });
        this.toast.success('Client updated', 'Changes were saved to MongoDB.');
      } else {
        await this.data.addClient({
          name: this.form.name,
          company: this.form.company,
          email: this.form.email,
          phone: this.form.phone || '',
          notes: this.form.notes || '',
        });
        this.toast.success('Client added', 'The client is now available for domain assignments.');
      }
      this.formOpen.set(false);
    } catch (error) {
      this.toast.error('Client not saved', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  confirmDelete(c: Client){ this.deleting.set(c); }
  async doDelete(){
    if(!this.deleting()) return;
    try {
      await this.data.deleteClient(this.deleting()!.id);
      this.toast.success('Client deleted','The client and linked records were removed.');
      this.deleting.set(null);
    } catch (error) {
      this.toast.error('Client not deleted', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
