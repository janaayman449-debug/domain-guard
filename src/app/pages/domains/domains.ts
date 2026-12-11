import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { Domain } from '../../core/models';
import { downloadBlob, formatDate, matches } from '../../core/utils';
import { ToastService } from '../../core/toast.service';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink, StatusBadgeComponent, DialogA11yDirective],
  templateUrl: './domains.html',
  styleUrl: './domains.css'
})
export class DomainsPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  clients = computed(() => this.data.clientsForAgency(this.agencyId()));
  q = signal(''); fClient = signal('all'); fMon = signal('all'); fRen = signal('all'); fSsl = signal('all'); sort = signal('exp-asc');
  formOpen = signal(false); editingId = signal<string|null>(null); submitted = signal(false); deleting = signal<Domain|null>(null);
  sslScanning = signal(false);
  importOpen = signal(false); importing = signal(false); importCsv = signal(''); importFileName = signal('');
  importSummary = signal<{ total: number; created: number; updated: number; failed: number; createdClients: number } | null>(null);
  importResults = signal<Array<{ row: number; name: string; status: string; message: string }>>([]);
  form: any = this.blank();
  filtered = computed(() => {
    let arr = this.data.domainsForAgency(this.agencyId()).filter(d => {
      const c = this.data.clientById(d.clientId);
      if (!matches(this.q(), d.name, d.registrar, c?.company, c?.name)) return false;
      if (this.fClient()!=='all' && d.clientId !== this.fClient()) return false;
      if (this.fMon()!=='all' && d.monitoringStatus !== this.fMon()) return false;
      if (this.fRen()!=='all' && d.renewalStatus !== this.fRen()) return false;
      if (this.fSsl()!=='all' && d.sslStatus !== this.fSsl()) return false;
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
        this.toast.success('Domain updated', 'Domain details were saved to your workspace.');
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
  openImport(){
    this.importOpen.set(true);
    this.importCsv.set('');
    this.importFileName.set('');
    this.importSummary.set(null);
    this.importResults.set([]);
  }
  async onImportFile(event: Event){
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > 900_000) {
      this.toast.error('File too large', 'Import files are limited to 900 KB.');
      input.value = '';
      return;
    }
    this.importFileName.set(file.name);
    this.importCsv.set(await file.text());
  }
  downloadImportTemplate(){
    const csv = [
      'domain,clientName,clientCompany,clientEmail,registrar,expirationDate,renewalStatus,notes',
      'example.com,Ada Lovelace,Analytical Engines,ada@example.com,Example Registrar,2027-12-31,Upcoming,Renewal owner: Ada',
    ].join('\r\n');
    downloadBlob('domainguard-domain-import-template.csv', new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  }
  async runImport(){
    const csv = this.importCsv().trim();
    if (!csv) {
      this.toast.error('Import not started', 'Choose a CSV file or paste CSV rows first.');
      return;
    }
    this.importing.set(true);
    try {
      const result = await this.data.importDomains(csv);
      this.importSummary.set(result.summary);
      this.importResults.set(result.results);
      const message = `${result.summary.created} created, ${result.summary.updated} updated, ${result.summary.failed} failed.`;
      if (result.summary.failed) this.toast.info('Import completed with errors', message);
      else this.toast.success('Import completed', message);
    } catch (error) {
      this.toast.error('Import failed', error instanceof Error ? error.message : 'The CSV could not be imported.');
    } finally {
      this.importing.set(false);
    }
  }
  async scanAllSsl(){
    if (!this.data.domainsForAgency(this.agencyId()).length) {
      this.toast.info('No domains', 'Add a domain before running TLS checks.');
      return;
    }
    this.sslScanning.set(true);
    try {
      const summary = await this.data.checkAllSsl();
      const issues = summary.expired + summary.invalid + summary.unreachable;
      if (issues) {
        this.toast.info(
          'TLS scan completed with findings',
          `${summary.checked} checked — valid ${summary.valid}, expiring ${summary.expiring}, expired ${summary.expired}, invalid ${summary.invalid}, unreachable ${summary.unreachable}.`,
        );
      } else {
        this.toast.success(
          'TLS scan completed',
          `${summary.checked} checked — valid ${summary.valid}, expiring ${summary.expiring}.`,
        );
      }
    } catch (error) {
      this.toast.error('TLS scan failed', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.sslScanning.set(false);
    }
  }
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
