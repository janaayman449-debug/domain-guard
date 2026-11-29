import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDateTime } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './admin-settings.html',
  styleUrl: './admin-settings.css'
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
