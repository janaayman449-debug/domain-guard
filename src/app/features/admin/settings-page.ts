import { Component, signal } from '@angular/core';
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
    <div class="dg-page-header"><div><h1 class="dg-page-title">Platform Settings</h1><p class="dg-page-sub mono" style="font-size:.82rem">[ROOT] Super Admin profile and security settings.</p></div></div>
    <div class="dg-grid" style="grid-template-columns:1fr 1fr;gap:1rem">
      <section class="dg-card" style="padding:1rem"><h2 style="margin:0 0 .7rem;font-size:1rem">Profile</h2>
        <div class="dg-field"><label class="dg-label">Name</label><input class="dg-input" [(ngModel)]="name" name="name" /></div>
        <div class="dg-field" style="margin-top:.6rem"><label class="dg-label">Email</label><input class="dg-input" [(ngModel)]="email" name="email" type="email" /></div>
        <button class="dg-btn primary" style="margin-top:.8rem" (click)="save()" [disabled]="saving()">{{ saving() ? 'Saving…' : 'Save Profile' }}</button>
      </section>
      <section class="dg-card" style="padding:1rem"><h2 style="margin:0 0 .7rem;font-size:1rem">Security</h2>
        <div class="dg-field"><label class="dg-label">Current Password</label><input class="dg-input" [(ngModel)]="pw.current" name="cur" [type]="show()?'text':'password'" /></div>
        <div class="dg-field" style="margin-top:.6rem"><label class="dg-label">New Password</label><input class="dg-input" [(ngModel)]="pw.next" name="nw" [type]="show()?'text':'password'" /></div>
        <div class="dg-field" style="margin-top:.6rem"><label class="dg-label">Confirm New Password</label><input class="dg-input" [(ngModel)]="pw.confirm" name="confirm" [type]="show()?'text':'password'" /></div>
        <label style="display:flex;align-items:center;gap:.5rem;color:var(--text-muted);font-size:.9rem;margin-top:.6rem"><input type="checkbox" [checked]="show()" (change)="show.set(!show())" /> Show passwords</label>
        <button class="dg-btn primary" style="margin-top:.8rem" (click)="changePassword()" [disabled]="savingPassword()">{{ savingPassword() ? 'Updating…' : 'Update Password' }}</button>
      </section>
      <section class="dg-card" style="padding:1rem;grid-column:1/-1">
        <h2 style="margin:0 0 .7rem;font-size:1rem">Session</h2>
        <div class="dg-grid" style="grid-template-columns:repeat(4,1fr);gap:.75rem">
          <div><div class="muted small">Signed in as</div><strong>{{ auth.user()?.name }}</strong></div>
          <div><div class="muted small">Role</div><strong>{{ auth.roleLabel(auth.user()!.role) }}</strong></div>
          <div><div class="muted small">Last login</div><strong>{{ fmtDT(auth.user()?.lastLoginAt) }}</strong></div>
          <div><div class="muted small">API</div><strong>{{ data.error() ? 'Connection issue' : 'Connected' }}</strong></div>
        </div>
        <div class="dg-toolbar" style="margin-top:.8rem"><button class="dg-btn danger" (click)="auth.logout()">Sign Out</button></div>
      </section>
    </div>
  </div>`,
  styles:[`@media(max-width:900px){.dg-grid{grid-template-columns:1fr !important}} .small{font-size:.8rem}`]
})
export class AdminSettingsPageComponent {
  name=''; email=''; pw = { current:'', next:'', confirm:'' };
  show = signal(false); saving = signal(false); savingPassword = signal(false);
  constructor(public auth: AuthService, public data: DataService, private toast: ToastService) {
    const u=auth.user(); if(u){this.name=u.name; this.email=u.email;}
  }
  fmtDT = formatDateTime;
  async save(){
    if(this.name.trim().length < 2) { this.toast.error('Profile not saved','Enter at least 2 characters for your name.'); return; }
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email)) { this.toast.error('Profile not saved','Enter a valid email address.'); return; }
    this.saving.set(true);
    try { await this.auth.updateProfile({ name: this.name, email: this.email }); }
    finally { this.saving.set(false); }
  }
  async changePassword(){
    if(!this.pw.current) { this.toast.error('Password not updated','Enter your current password.'); return; }
    if(this.pw.next.length < 8 || !/[A-Za-z]/.test(this.pw.next) || !/[0-9]/.test(this.pw.next)) {
      this.toast.error('Password not updated','Use 8+ characters with at least one letter and one number.'); return;
    }
    if(this.pw.next !== this.pw.confirm) { this.toast.error('Password not updated','The new password confirmation does not match.'); return; }
    this.savingPassword.set(true);
    try {
      const saved = await this.auth.changePassword(this.pw.current, this.pw.next);
      if (saved) this.pw = { current:'', next:'', confirm:'' };
    } finally { this.savingPassword.set(false); }
  }
}
