import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DataService } from '../../core/data.service';
import { Agency } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">Agencies</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ADMIN] View, inspect, activate, and suspend real workspace accounts.</p></div></div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <input class="dg-input" style="max-width:320px" placeholder="Search agencies…" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      <select class="dg-select" style="max-width:200px" [ngModel]="f()" (ngModelChange)="f.set($event)"><option value="all">All statuses</option><option value="Active">Active</option><option value="Suspended">Suspended</option></select>
    </div></div>
    <div class="dg-table-wrap"><table class="dg-table"><thead><tr><th>Agency</th><th>Owner</th><th>Plan</th><th>Domains</th><th>Users</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>
      @for (a of filtered(); track a.id) {
        <tr>
          <td><strong>{{a.name}}</strong><div class="muted small">{{a.email}}</div></td><td>{{a.ownerName}}</td><td>{{a.plan}}</td><td>{{a.domainCount}}</td><td>{{a.userCount}}</td>
          <td><dg-badge [value]="a.status" /></td><td>{{fmt(a.createdAt)}}</td>
          <td><div class="dg-toolbar"><button class="dg-btn sm" (click)="view(a)">Details</button><button class="dg-btn sm" [class.danger]="a.status==='Active'" (click)="toggle(a)">{{ a.status==='Active' ? 'Suspend' : 'Activate' }}</button></div></td>
        </tr>
      } @empty { <tr><td colspan="8"><div class="dg-empty">No agencies found.</div></td></tr> }
    </tbody></table></div>
  </div>
  @if (selected()) {
    <div class="dg-modal-backdrop" (click)="selected.set(null)"><div class="dg-modal" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0">{{selected()!.name}}</h2><button class="dg-btn sm ghost" (click)="selected.set(null)">×</button></div>
      <div class="dg-modal-body dg-grid" style="grid-template-columns:1fr 1fr;gap:.75rem">
        <div><div class="muted small">Owner</div><strong>{{selected()!.ownerName}}</strong></div>
        <div><div class="muted small">Email</div><strong>{{selected()!.email}}</strong></div>
        <div><div class="muted small">Plan</div><strong>{{selected()!.plan}}</strong></div>
        <div><div class="muted small">Status</div><dg-badge [value]="selected()!.status" /></div>
        <div><div class="muted small">Domains</div><strong>{{selected()!.domainCount}}</strong></div>
        <div><div class="muted small">Users</div><strong>{{selected()!.userCount}}</strong></div>
      </div>
      <div class="dg-modal-footer"><button class="dg-btn" (click)="selected.set(null)">Close</button><button class="dg-btn" [class.danger]="selected()!.status==='Active'" (click)="toggle(selected()!)">{{ selected()!.status==='Active' ? 'Suspend Agency':'Activate Agency' }}</button></div>
    </div></div>
  }`,
  styles:[`.small{font-size:.8rem}`]
})
export class AdminAgenciesPageComponent {
  q=signal(''); f=signal('all'); selected=signal<Agency|null>(null);
  filtered=computed(()=>this.data.agencies().filter(a => matches(this.q(),a.name,a.ownerName,a.email) && (this.f()==='all'||a.status===this.f())));
  constructor(public data: DataService, private toast: ToastService) {}
  fmt=formatDate;
  view(a:Agency){ this.selected.set(a); }
  async toggle(a:Agency){
    const next = a.status==='Active' ? 'Suspended' : 'Active';
    try {
      await this.data.setAgencyStatus(a.id, next);
      this.toast.success('Agency updated', `${a.name} is now ${next}.`);
      if (this.selected()?.id === a.id) this.selected.set(this.data.agencyById(a.id) || null);
    } catch (error) {
      this.toast.error('Agency not updated', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
