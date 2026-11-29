import { Component, computed, effect, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDate, formatDateTime, daysUntil } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [RouterLink, StatusBadgeComponent],
  templateUrl: './domain-detail.html',
  styleUrl: './domain-detail.css'
})
export class DomainDetailPageComponent {
  private route = inject(ActivatedRoute);
  private id = toSignal(this.route.paramMap.pipe(map(p => p.get('id') || '')), { initialValue: '' });
  checking = signal(false);
  sslChecking = signal(false);
  private loadedSslFor = '';
  domain = computed(() => {
    const d = this.data.domainById(this.id());
    const u = this.auth.user();
    if (!d || (u?.role !== 'super_admin' && d.workspaceId !== u?.workspaceId)) return null;
    return d;
  });
  sslChecks = computed(() => this.domain()?.sslHistory || []);
  constructor(private data: DataService, private auth: AuthService, private toast: ToastService) {
    effect(() => {
      const d = this.domain();
      if (d && this.loadedSslFor !== d.id) {
        this.loadedSslFor = d.id;
        void this.loadSslHistory(d.id);
      }
    });
  }
  fmt = formatDate; fmtDT = formatDateTime;
  days(v: string|null){ return daysUntil(v); }
  clientName(id: string){ return this.data.clientById(id)?.company || '—'; }
  async loadSslHistory(id: string): Promise<void> {
    try {
      await this.data.loadSslChecks(id);
    } catch {
      // The domain profile still renders; the user can retry with the TLS scan button.
    }
  }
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
  async checkSsl(){
    const d = this.domain();
    if(!d) return;
    this.sslChecking.set(true);
    try {
      const result = await this.data.checkSsl(d.id);
      await this.loadSslHistory(d.id);
      if (result.status === 'Valid') this.toast.success('TLS certificate valid', result.message);
      else if (result.status === 'Expiring Soon') this.toast.info('TLS certificate expiring soon', result.message);
      else this.toast.error('TLS certificate needs attention', result.message);
    } catch (error) {
      this.toast.error('TLS check failed', error instanceof Error ? error.message : 'The certificate check could not be completed.');
    } finally {
      this.sslChecking.set(false);
    }
  }
}
