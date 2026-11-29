import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { User } from '../../core/models';
import { formatDate, matches } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  templateUrl: './admin-users.html',
  styleUrl: './admin-users.css'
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
