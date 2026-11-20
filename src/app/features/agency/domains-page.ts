import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Domain } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { ToastService } from '../../core/toast.service';
import { StatusBadgeComponent } from '../../shared/status-badge';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Domain Registry</h1><p class="dg-page-sub mono" style="font-size:.82rem">Manage monitored digital assets, expiration intelligence, and renewal context.</p></div>
      <div class="dg-toolbar"><button class="dg-btn primary" (click)="openAdd()">Add Domain</button></div>
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem">
      <div class="dg-toolbar" style="align-items:flex-end">
        <div style="flex:1;min-width:220px"><label class="dg-label">Search</label><input class="dg-input" placeholder="Domain, registrar, client…" [ngModel]="q()" (ngModelChange)="q.set($event)" /></div>
        <div><label class="dg-label">Client</label><select class="dg-select" [ngModel]="fClient()" (ngModelChange)="fClient.set($event)"><option value="all">All clients</option>@for(c of clients();track c.id){<option [value]="c.id">{{c.company}}</option>}</select></div>
        <div><label class="dg-label">Monitoring</label><select class="dg-select" [ngModel]="fMon()" (ngModelChange)="fMon.set($event)"><option value="all">All</option><option>Healthy</option><option>Warning</option><option>Failed</option><option>Pending</option></select></div>
        <div><label class="dg-label">Renewal</label><select class="dg-select" [ngModel]="fRen()" (ngModelChange)="fRen.set($event)"><option value="all">All</option><option>Upcoming</option><option>Client Notified</option><option>Awaiting Approval</option><option>Payment Pending</option><option>Renewed</option></select></div>
        <div><label class="dg-label">Sort</label><select class="dg-select" [ngModel]="sort()" (ngModelChange)="sort.set($event)"><option value="exp-asc">Expiration (soonest)</option><option value="exp-desc">Expiration (latest)</option><option value="name">Name</option></select></div>
      </div>
    </div>
    <div class="dg-table-wrap">
      <table class="dg-table" style="min-width:1000px">
        <thead><tr><th>Domain</th><th>Client</th><th>Registrar</th><th>Expiration</th><th>Source</th><th>Monitoring</th><th>Last Checked</th><th>Renewal</th><th>Actions</th></tr></thead>
        <tbody>
          @for (d of filtered(); track d.id) {
            <tr>
              <td><a class="mono" [routerLink]="['/app/domains', d.id]" style="font-weight:600">{{ d.name }}</a><div><dg-badge [value]="d.domainStatus" /> <dg-badge [value]="d.verificationStatus" /></div></td>
              <td>{{ clientName(d.clientId) }}</td>
              <td>{{ d.registrar }}</td>
              <td>{{ fmt(d.expirationDate) }}</td>
              <td class="muted" style="font-size:.82rem">{{ d.expirationSource }}</td>
              <td><dg-badge [value]="d.monitoringStatus" /></td>
              <td class="muted" style="font-size:.82rem">{{ fmt(d.lastChecked) }}</td>
              <td><dg-badge [value]="d.renewalStatus" /></td>
              <td><div class="dg-toolbar"><a class="dg-btn sm" [routerLink]="['/app/domains', d.id]">View</a><button class="dg-btn sm" (click)="edit(d)">Edit</button>@if (auth.hasRole('agency_owner')) {<button class="dg-btn sm danger" (click)="confirmDelete(d)">Delete</button>}</div></td>
            </tr>
          } @empty { <tr><td colspan="9"><div class="dg-empty">No domains match the current filters.</div></td></tr> }
        </tbody>
      </table>
    </div>
  </div>

  @if (formOpen()) {
    <div class="dg-modal-backdrop" (click)="closeForm()"><div class="dg-modal" style="width:min(760px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0;font-size:1.1rem">{{ editingId() ? 'Edit Domain' : 'Add Domain' }}</h2><button class="dg-btn sm ghost" (click)="closeForm()">×</button></div>
      <form (ngSubmit)="save()"><div class="dg-modal-body dg-grid" style="grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="dg-field" style="grid-column:1/-1"><label class="dg-label">Domain Name</label><input class="dg-input mono" name="name" [(ngModel)]="form.name" required placeholder="example.com" />@if(submitted()&&!form.name){<div class="dg-error">Required.</div>}@else{<div class="dg-error"></div>}</div>
        <div class="dg-field"><label class="dg-label">Associated Client</label><select class="dg-select" name="clientId" [(ngModel)]="form.clientId" required><option value="">Select client</option>@for(c of clients();track c.id){<option [value]="c.id">{{c.company}}</option>}</select>@if(submitted()&&!form.clientId){<div class="dg-error">Required.</div>}@else{<div class="dg-error"></div>}</div>
        <div class="dg-field"><label class="dg-label">Registrar</label><input class="dg-input" name="registrar" [(ngModel)]="form.registrar" /></div>
        <div class="dg-field"><label class="dg-label">Expiration Date</label><input class="dg-input" name="expirationDate" [(ngModel)]="form.expirationDate" type="date" /><div class="muted" style="font-size:.76rem">Leave blank when the registry date is unknown. Manual dates remain unverified until a live RDAP check confirms them.</div></div>
        <div class="dg-field"><label class="dg-label">Renewal Notes</label><textarea class="dg-textarea" name="renewalNotes" [(ngModel)]="form.renewalNotes" rows="2" placeholder="Optional context for the client or renewal team"></textarea><div class="muted" style="font-size:.76rem">Renewal status transitions are managed from Renewal Operations.</div></div>
      </div>
      <div class="dg-modal-footer"><button type="button" class="dg-btn" (click)="closeForm()">Cancel</button><button class="dg-btn primary" type="submit">{{ editingId() ? 'Save Changes' : 'Add Domain' }}</button></div></form>
    </div></div>
  }
  @if (deleting()) {
    <div class="dg-modal-backdrop" (click)="deleting.set(null)"><div class="dg-modal" style="width:min(460px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0">Delete domain?</h2></div><div class="dg-modal-body"><p class="muted" style="margin:0">Remove <strong class="mono">{{ deleting()!.name }}</strong> and its linked monitoring, renewal, and notification records?</p></div>
      <div class="dg-modal-footer"><button class="dg-btn" (click)="deleting.set(null)">Cancel</button><button class="dg-btn danger" (click)="doDelete()">Delete</button></div>
    </div></div>
  }`,
  styles: [`@media(max-width:700px){.dg-modal-body.dg-grid{grid-template-columns:1fr !important}}`]
})
export class DomainsPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  clients = computed(() => this.data.clientsForAgency(this.agencyId()));
  q = signal(''); fClient = signal('all'); fMon = signal('all'); fRen = signal('all'); sort = signal('exp-asc');
  formOpen = signal(false); editingId = signal<string|null>(null); submitted = signal(false); deleting = signal<Domain|null>(null);
  form: any = this.blank();
  filtered = computed(() => {
    let arr = this.data.domainsForAgency(this.agencyId()).filter(d => {
      const c = this.data.clientById(d.clientId);
      if (!matches(this.q(), d.name, d.registrar, c?.company, c?.name)) return false;
      if (this.fClient()!=='all' && d.clientId !== this.fClient()) return false;
      if (this.fMon()!=='all' && d.monitoringStatus !== this.fMon()) return false;
      if (this.fRen()!=='all' && d.renewalStatus !== this.fRen()) return false;
      return true;
    });
    const s = this.sort();
    arr = [...arr].sort((a,b) => s==='name' ? a.name.localeCompare(b.name) : s==='exp-desc' ? (b.expirationDate||'').localeCompare(a.expirationDate||'0000') : (a.expirationDate||'9999').localeCompare(b.expirationDate||'9999'));
    return arr;
  });
  constructor(public auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmt = formatDate;
  clientName(id: string){ return this.data.clientById(id)?.company || '—'; }
  blank(){ return { name:'', clientId:'', registrar:'', expirationDate:'', renewalNotes:'' }; }
  openAdd(){ this.form = this.blank(); this.editingId.set(null); this.submitted.set(false); this.formOpen.set(true); }
  edit(d: Domain){ this.form = { name:d.name, clientId:d.clientId, registrar:d.registrar, expirationDate: d.expirationDate ? d.expirationDate.slice(0,10) : '', renewalNotes:d.renewalNotes }; this.editingId.set(d.id); this.submitted.set(false); this.formOpen.set(true); }
  closeForm(){ this.formOpen.set(false); }
  async save(){
    this.submitted.set(true);
    if(!this.form.name || !this.form.clientId) return;
    const expirationDate = this.form.expirationDate ? new Date(`${this.form.expirationDate}T00:00:00.000Z`).toISOString() : null;
    try {
      if (this.editingId()) {
        await this.data.updateDomain(this.editingId()!, {
          name: this.form.name,
          clientId: this.form.clientId,
          registrar: this.form.registrar || '',
          expirationDate,
          renewalNotes: this.form.renewalNotes || '',
        });
        this.toast.success('Domain updated', 'Domain details were saved to MongoDB.');
      } else {
        await this.data.addDomain({
          name: this.form.name,
          clientId: this.form.clientId,
          registrar: this.form.registrar || '',
          expirationDate,
          renewalNotes: this.form.renewalNotes || '',
        });
        this.toast.success('Domain added', 'The domain is now part of the monitoring workspace. Run a scan to verify its live RDAP expiry.');
      }
      this.formOpen.set(false);
    } catch (error) {
      this.toast.error('Domain not saved', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  confirmDelete(d: Domain){ this.deleting.set(d); }
  async doDelete(){
    if(!this.deleting()) return;
    try {
      await this.data.deleteDomain(this.deleting()!.id);
      this.toast.success('Domain deleted','The domain and linked monitoring records were removed.');
      this.deleting.set(null);
    } catch (error) {
      this.toast.error('Domain not deleted', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
