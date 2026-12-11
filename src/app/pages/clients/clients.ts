import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import type { ApiClientShare } from '../../core/api.types';
import { Client } from '../../core/models';
import { formatDate, formatDateTime, matches } from '../../core/utils';
import { ToastService } from '../../core/toast.service';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, DialogA11yDirective],
  templateUrl: './clients.html',
  styleUrl: './clients.css'
})
export class ClientsPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  q = signal(''); hasDomains = signal('all');
  formOpen = signal(false); editingId = signal<string|null>(null); submitted = signal(false);
  viewing = signal<Client|null>(null); deleting = signal<Client|null>(null);
  shares = signal<ApiClientShare[]>([]); shareDays = 30; shareBusy = signal(false);
  form: any = { name:'', company:'', email:'', phone:'', notes:'' };
  filtered = computed(() => this.data.clientsForAgency(this.agencyId()).filter(c => {
    if (!matches(this.q(), c.name, c.company, c.email)) return false;
    const n = this.domainCount(c.id);
    if (this.hasDomains()==='with' && n===0) return false;
    if (this.hasDomains()==='without' && n>0) return false;
    return true;
  }));
  constructor(public auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmt = formatDate; fmtDT = formatDateTime;
  domainCount(id: string) { return this.data.domains().filter(d => d.clientId === id).length; }
  domainsFor(id: string) { return this.data.domains().filter(d => d.clientId === id); }
  openAdd(){ this.form = { name:'', company:'', email:'', phone:'', notes:'' }; this.editingId.set(null); this.submitted.set(false); this.formOpen.set(true); }
  edit(c: Client){ this.form = { name:c.name, company:c.company, email:c.email, phone:c.phone, notes:c.notes }; this.editingId.set(c.id); this.submitted.set(false); this.formOpen.set(true); }
  view(c: Client){
    this.viewing.set(c);
    this.shares.set([]);
    void this.loadShares(c.id);
  }
  async loadShares(clientId: string){
    try {
      this.shares.set(await this.data.loadClientShares(clientId));
    } catch (error) {
      this.toast.error('Share links not loaded', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  async generateShare(){
    const client = this.viewing();
    if (!client) return;
    this.shareBusy.set(true);
    try {
      const share = await this.data.createClientShare(client.id, this.shareDays);
      this.shares.update((items) => [share, ...items]);
      this.toast.success('Share link created', `Read-only access expires ${this.fmtDT(share.expiresAt)}.`);
    } catch (error) {
      this.toast.error('Share link not created', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.shareBusy.set(false);
    }
  }
  async revokeShare(share: ApiClientShare){
    this.shareBusy.set(true);
    try {
      const revoked = await this.data.revokeClientShare(share.id);
      this.shares.update((items) => items.map((item) => item.id === revoked.id ? revoked : item));
      this.toast.info('Share link revoked', 'The public link can no longer be opened.');
    } catch (error) {
      this.toast.error('Share link not revoked', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.shareBusy.set(false);
    }
  }
  async copyShare(share: ApiClientShare){
    try {
      await navigator.clipboard.writeText(share.url);
      this.toast.success('Link copied', 'The read-only client link is on your clipboard.');
    } catch {
      this.toast.info('Copy the link manually', share.url);
    }
  }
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
        this.toast.success('Client updated', 'Changes were saved to your workspace.');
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
