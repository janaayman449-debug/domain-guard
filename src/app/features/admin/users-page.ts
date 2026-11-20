import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { User } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">Global Users</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ADMIN] View and manage platform users across all roles and agencies.</p></div></div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <input class="dg-input" style="max-width:320px" placeholder="Search users…" [ngModel]="q()" (ngModelChange)="q.set($event)" />
      <select class="dg-select" style="max-width:220px" [ngModel]="role()" (ngModelChange)="role.set($event)"><option value="all">All roles</option><option value="super_admin">Super Admin</option><option value="agency_owner">Agency Owner</option><option value="staff">Staff</option></select>
      <select class="dg-select" style="max-width:180px" [ngModel]="status()" (ngModelChange)="status.set($event)"><option value="all">All statuses</option><option value="Active">Active</option><option value="Inactive">Inactive</option></select>
    </div></div>
    <div class="dg-table-wrap"><table class="dg-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Agency</th><th>Status</th><th>Join Date</th><th>Actions</th></tr></thead><tbody>
      @for (u of filtered(); track u.id) {
        <tr>
          <td style="font-weight:600">{{u.name}}</td><td>{{u.email}}</td><td><dg-badge [value]="roleLabel(u.role)" /></td><td>{{ agency(u) }}</td><td><dg-badge [value]="u.status" /></td><td>{{fmt(u.joinDate)}}</td>
          <td><button class="dg-btn sm" [class.danger]="u.status==='Active'" (click)="toggle(u)" [disabled]="u.id===auth.user()?.id" [title]="u.id===auth.user()?.id ? 'You cannot deactivate your own account' : ''">{{ u.status==='Active' ? 'Deactivate' : 'Activate' }}</button></td>
        </tr>
      }
    </tbody></table></div>
  </div>`
})
export class AdminUsersPageComponent {
  q=signal(''); role=signal('all'); status=signal('all');
  filtered=computed(()=>this.data.users().filter(u => matches(this.q(),u.name,u.email) && (this.role()==='all'||u.role===this.role()) && (this.status()==='all'||u.status===this.status())));
  constructor(public data: DataService, public auth: AuthService, private toast: ToastService) {}
  fmt=formatDate;
  roleLabel(r:string){ return r==='super_admin'?'Super Admin':r==='agency_owner'?'Agency Owner':'Staff'; }
  agency(u:User){ return u.workspaceId ? (this.data.agencyById(u.workspaceId)?.name || '—') : 'Platform'; }
  async toggle(u:User){
    const next=u.status==='Active'?'Inactive':'Active';
    try {
      await this.data.setUserStatus(u.id, next);
      this.toast.success('User updated', `${u.name} is now ${next}.`);
    } catch (error) {
      this.toast.error('User not updated', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
