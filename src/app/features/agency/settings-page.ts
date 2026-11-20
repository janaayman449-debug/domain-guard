import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDateTime } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule],
  template: `
  <div class="dg-page">
    <div class="dg-page-header"><div><h1 class="dg-page-title">Settings</h1><p class="dg-page-sub">Manage your profile, password, and workspace account.</p></div></div>
    <div class="settings-grid">
      <section class="dg-card panel">
        <h2>Profile Information</h2>
        <form (ngSubmit)="saveProfile()" class="dg-grid" style="gap:.75rem">
          <div class="dg-field"><label class="dg-label">Name</label><input class="dg-input" name="name" [(ngModel)]="profile.name" autocomplete="name" /></div>
          <div class="dg-field"><label class="dg-label">Email</label><input class="dg-input" name="email" [(ngModel)]="profile.email" type="email" autocomplete="email" /></div>
          <button class="dg-btn primary" style="justify-self:start" [disabled]="savingProfile()">{{ savingProfile() ? 'Saving…' : 'Save Profile' }}</button>
        </form>
      </section>
      <section class="dg-card panel">
        <h2>Change Password</h2>
        <form (ngSubmit)="savePassword()" class="dg-grid" style="gap:.75rem">
          <div class="dg-field"><label class="dg-label">Current Password</label><input class="dg-input" name="cur" [(ngModel)]="pw.current" [type]="show()?'text':'password'" autocomplete="current-password" /></div>
          <div class="dg-field"><label class="dg-label">New Password</label><input class="dg-input" name="nw" [(ngModel)]="pw.next" [type]="show()?'text':'password'" autocomplete="new-password" /></div>
          <div class="dg-field"><label class="dg-label">Confirm New Password</label><input class="dg-input" name="confirm" [(ngModel)]="pw.confirm" [type]="show()?'text':'password'" autocomplete="new-password" /></div>
          <label style="display:flex;align-items:center;gap:.5rem;color:var(--text-muted);font-size:.9rem"><input type="checkbox" [checked]="show()" (change)="show.set(!show())" /> Show passwords</label>
          <button class="dg-btn primary" style="justify-self:start" [disabled]="savingPassword()">{{ savingPassword() ? 'Updating…' : 'Update Password' }}</button>
        </form>
        <p class="muted small">Use 8+ characters with at least one letter and one number.</p>
      </section>
      <section class="dg-card panel">
        <h2>Workspace Account</h2>
        <div class="account">
          <div><span>Workspace</span><strong>{{ workspace()?.name || 'Workspace' }}</strong></div>
          <div><span>Plan</span><strong>{{ workspace()?.plan || '—' }}</strong></div>
          <div><span>Status</span><strong>{{ workspace()?.status || '—' }}</strong></div>
          <div><span>Domains</span><strong>{{ data.domains().length }}</strong></div>
          <div><span>Clients</span><strong>{{ data.clients().length }}</strong></div>
          <div><span>Team</span><strong>{{ data.teamMembers().length }}</strong></div>
        </div>
      </section>
      <section class="dg-card panel">
        <h2>Session &amp; Alerts</h2>
        <div class="account" style="margin-top:0;padding-top:0;border-top:0">
          <div><span>Signed in as</span><strong>{{ auth.user()?.name }}</strong></div>
          <div><span>Role</span><strong>{{ auth.roleLabel(auth.user()!.role) }}</strong></div>
          <div><span>Last login</span><strong>{{ fmtDT(auth.user()?.lastLoginAt) }}</strong></div>
        </div>
        <p class="muted small">In-app alerts are always stored in MongoDB. Email delivery is enabled only when the API has valid SMTP configuration; no delivery is simulated.</p>
        <div class="dg-toolbar" style="margin-top:.75rem">
          <button class="dg-btn danger" (click)="auth.logout()">Sign Out</button>
        </div>
      </section>
    </div>
  </div>`,
  styles: [`
    .settings-grid{display:grid;grid-template-columns:1fr 1fr;gap:1rem}
    .panel{padding:1rem}.panel h2{margin:0 0 .8rem;font-size:1rem}
    .account{margin-top:1rem;padding-top:1rem;border-top:1px solid var(--border);display:grid;gap:.5rem}
    .account span{display:block;color:var(--text-muted);font-size:.78rem;text-transform:uppercase}
    .small{font-size:.82rem;margin-top:.5rem}
    @media(max-width:980px){.settings-grid{grid-template-columns:1fr}}
  `]
})
export class SettingsPageComponent {
  profile = { name: '', email: '' };
  pw = { current: '', next: '', confirm: '' };
  show = signal(false);
  savingProfile = signal(false);
  savingPassword = signal(false);
  workspace = computed(() => this.auth.workspace() || this.data.workspace());
  constructor(public auth: AuthService, public data: DataService, private toast: ToastService) {
    const u = this.auth.user();
    if (u) this.profile = { name: u.name, email: u.email };
  }
  fmtDT = formatDateTime;
  async saveProfile(){
    if(this.profile.name.trim().length < 2) { this.toast.error('Profile not saved','Enter at least 2 characters for your name.'); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.profile.email)) { this.toast.error('Profile not saved','Enter a valid email address.'); return; }
    this.savingProfile.set(true);
    try {
      const saved = await this.auth.updateProfile({ name: this.profile.name, email: this.profile.email });
      if (saved) {
        const u = this.auth.user();
        if (u) this.profile = { name: u.name, email: u.email };
      }
    } finally { this.savingProfile.set(false); }
  }
  async savePassword(){
    if(!this.pw.current) { this.toast.error('Password not updated','Enter your current password.'); return; }
    if(this.pw.next.length < 8 || !/[A-Za-z]/.test(this.pw.next) || !/[0-9]/.test(this.pw.next)) {
      this.toast.error('Password not updated','Use 8+ characters with at least one letter and one number.');
      return;
    }
    if(this.pw.next !== this.pw.confirm) { this.toast.error('Password not updated','The new password confirmation does not match.'); return; }
    this.savingPassword.set(true);
    try {
      const saved = await this.auth.changePassword(this.pw.current, this.pw.next);
      if (saved) this.pw = { current:'', next:'', confirm:'' };
    } finally { this.savingPassword.set(false); }
  }
}
