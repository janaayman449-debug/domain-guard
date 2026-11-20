import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { TeamMember } from '../../core/models';
import { formatDate } from '../../core/utils';
import { StatusBadgeComponent } from '../../shared/status-badge';
import { ToastService } from '../../core/toast.service';

interface TeamForm {
  name: string;
  email: string;
  password: string;
  role: 'agency_owner' | 'staff';
  status: 'Active' | 'Inactive';
}

@Component({
  standalone: true,
  imports: [FormsModule, StatusBadgeComponent],
  template: `
  <div class="dg-page">
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Team Members</h1><p class="dg-page-sub">Manage workspace access, roles, and account status through the API.</p></div>
      @if (auth.hasRole('agency_owner')) { <div class="dg-toolbar"><button class="dg-btn primary" (click)="openAdd()">Add Member</button></div> }
    </div>
    @if (!auth.hasRole('agency_owner')) {
      <div class="dg-card" style="padding:.8rem;margin-bottom:1rem;color:var(--text-muted)">Read-only view. Only an Agency Owner can add or change team access.</div>
    }
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><input class="dg-input" style="max-width:320px" placeholder="Search team members…" [ngModel]="q()" (ngModelChange)="q.set($event)" /></div>
    <div class="dg-table-wrap"><table class="dg-table"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Account Status</th><th>Join Date</th>@if (auth.hasRole('agency_owner')) {<th>Actions</th>}</tr></thead><tbody>
      @for (m of filtered(); track m.id) {
        <tr>
          <td style="font-weight:600">{{ m.name }}@if (m.mustChangePassword) {<span class="dg-badge expiring-soon" style="margin-left:.4rem">Password change pending</span>}</td><td>{{ m.email }}</td><td><dg-badge [value]="m.role" /></td><td><dg-badge [value]="m.status" /></td><td>{{ fmt(m.joinDate) }}</td>
          @if (auth.hasRole('agency_owner')) {
            <td><div class="dg-toolbar"><button class="dg-btn sm" (click)="edit(m)">Edit</button><button class="dg-btn sm" (click)="toggle(m)" [disabled]="m.id===auth.user()?.id" [title]="m.id===auth.user()?.id ? 'You cannot deactivate your own account' : ''">{{ m.status==='Active'?'Deactivate':'Activate' }}</button></div></td>
          }
        </tr>
      } @empty { <tr><td [attr.colspan]="auth.hasRole('agency_owner') ? 6 : 5"><div class="dg-empty">No team members found.</div></td></tr> }
    </tbody></table></div>
  </div>
  @if (formOpen()) {
    <div class="dg-modal-backdrop" (click)="formOpen.set(false)"><div class="dg-modal" style="width:min(560px,100%)" (click)="$event.stopPropagation()">
      <div class="dg-modal-header"><h2 style="margin:0">{{ editingId() ? 'Edit Member' : 'Add Member' }}</h2><button class="dg-btn sm ghost" (click)="formOpen.set(false)">×</button></div>
      <form (ngSubmit)="save()"><div class="dg-modal-body dg-grid" style="grid-template-columns:1fr 1fr;gap:.75rem">
        <div class="dg-field"><label class="dg-label">Name</label><input class="dg-input" name="name" [(ngModel)]="form.name" required />@if(submitted()&&form.name.trim().length<2){<div class="dg-error">Use at least 2 characters.</div>}@else{<div class="dg-error"></div>}</div>
        <div class="dg-field"><label class="dg-label">Email</label><input class="dg-input" name="email" [(ngModel)]="form.email" [disabled]="!!editingId()" required />@if(submitted()&&!validEmail()){<div class="dg-error">Enter a valid email address.</div>}@else{<div class="dg-error"></div>}</div>
        @if (!editingId()) {
          <div class="dg-field" style="grid-column:1/-1"><label class="dg-label">Temporary Password</label><input class="dg-input" name="password" [(ngModel)]="form.password" type="text" required /><div class="muted small">The member must change this password after signing in.</div>@if(submitted()&&!validPassword()){<div class="dg-error">Use 8+ characters with a letter and a number.</div>}@else{<div class="dg-error"></div>}</div>
        }
        <div class="dg-field"><label class="dg-label">Role</label><select class="dg-select" name="role" [(ngModel)]="form.role"><option value="agency_owner">Agency Owner</option><option value="staff">Staff Member</option></select></div>
        <div class="dg-field"><label class="dg-label">Account Status</label><select class="dg-select" name="status" [(ngModel)]="form.status"><option value="Active">Active</option><option value="Inactive">Inactive</option></select></div>
      </div><div class="dg-modal-footer"><button type="button" class="dg-btn" (click)="formOpen.set(false)" [disabled]="saving()">Cancel</button><button class="dg-btn primary" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save' }}</button></div></form>
    </div></div>
  }`,
  styles:[`@media(max-width:700px){.dg-modal-body.dg-grid{grid-template-columns:1fr !important}} .small{font-size:.8rem}`]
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
        this.toast.success('Member updated','Team member changes were saved to MongoDB.');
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
