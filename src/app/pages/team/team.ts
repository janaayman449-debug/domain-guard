import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { TeamMember } from '../../core/models';
import { formatDate } from '../../core/utils';
import { StatusBadgeComponent } from '../../components/status-badge/status-badge';
import { ToastService } from '../../core/toast.service';
import { DialogA11yDirective } from '../../core/dialog-a11y.directive';

interface TeamForm {
  name: string;
  email: string;
  password: string;
  role: 'agency_owner' | 'staff';
  status: 'Active' | 'Inactive';
}

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent, DialogA11yDirective],
  templateUrl: './team.html',
  styleUrl: './team.css'
})
export class TeamPageComponent {
  agencyId = computed(() => this.auth.user()?.workspaceId || '');
  q = signal('');
  filtered = computed(() => this.data.teamForAgency(this.agencyId()).filter(m => (m.name+m.email).toLowerCase().includes(this.q().toLowerCase())));
  formOpen = signal(false); editingId = signal<string|null>(null); submitted = signal(false); saving = signal(false);
  form: TeamForm = { name:'', email:'', password:'', role:'staff', status:'Active' };
  constructor(public auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmt = formatDate;
  validEmail(): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.form.email); }
  validPassword(): boolean { return this.form.password.length >= 8 && /[A-Za-z]/.test(this.form.password) && /[0-9]/.test(this.form.password); }
  openAdd(){ this.form={name:'',email:'',password:'',role:'staff',status:'Active'}; this.editingId.set(null); this.submitted.set(false); this.formOpen.set(true); }
  edit(m: TeamMember){ this.form={name:m.name,email:m.email,password:'',role:m.role==='Agency Owner'?'agency_owner':'staff',status:m.status}; this.editingId.set(m.id); this.submitted.set(false); this.formOpen.set(true); }
  async save(){
    this.submitted.set(true);
    if(this.form.name.trim().length<2 || (!this.editingId() && !this.validEmail())) return;
    if(!this.editingId() && !this.validPassword()) return;
    this.saving.set(true);
    try {
      if(this.editingId()) {
        await this.data.updateTeamMember(this.editingId()!, { name: this.form.name, role: this.form.role, status: this.form.status });
        this.toast.success('Member updated','Team member changes were saved to your workspace.');
      } else {
        await this.data.addTeamMember({ name: this.form.name, email: this.form.email, password: this.form.password, role: this.form.role, status: this.form.status });
        this.toast.success('Member added','Share the temporary password securely. The member must change it after signing in.');
      }
      this.formOpen.set(false);
    } catch (error) {
      this.toast.error('Member not saved', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.saving.set(false);
    }
  }
  async toggle(m: TeamMember){
    const next = m.status==='Active' ? 'Inactive' : 'Active';
    try {
      await this.data.updateTeamMember(m.id, { status: next });
      this.toast.info('Status updated', `${m.name} is now ${next}.`);
    } catch (error) {
      this.toast.error('Status not updated', error instanceof Error ? error.message : 'The request failed.');
    }
  }
}
