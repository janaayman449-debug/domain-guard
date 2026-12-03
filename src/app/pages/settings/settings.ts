import { Component, computed, linkedSignal, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDateTime } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

interface AlertSettings {
  whatsappNumber: string;
  emailNotificationsEnabled: boolean;
  whatsappNotificationsEnabled: boolean;
}

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './settings.html',
  styleUrl: './settings.css'
})
export class SettingsPageComponent {
  profile = { name: '', email: '' };
  pw = { current: '', next: '', confirm: '' };
  show = signal(false);
  savingProfile = signal(false);
  savingPassword = signal(false);
  savingAlerts = signal(false);
  sendingTest = signal(false);
  workspace = computed(() => this.data.workspace() || this.auth.workspace());
  alerts = linkedSignal(() => {
    const ws = this.workspace();
    return {
      whatsappNumber: ws?.whatsappNumber || '',
      emailNotificationsEnabled: ws?.emailNotificationsEnabled !== false,
      whatsappNotificationsEnabled: ws?.whatsappNotificationsEnabled !== false,
    };
  });
  canManageAlerts = computed(() => this.auth.hasRole('agency_owner'));
  constructor(public auth: AuthService, public data: DataService, private toast: ToastService) {
    const u = this.auth.user();
    if (u) this.profile = { name: u.name, email: u.email };
  }
  patchAlerts(patch: Partial<AlertSettings>): void {
    this.alerts.update((current) => ({ ...current, ...patch }));
  }
  fmtDT = formatDateTime;
  async saveAlerts(){
    const current = this.alerts();
    const number = current.whatsappNumber.trim();
    if (number && !/^\+?[1-9]\d{7,14}$/.test(number.replace(/[\s().-]/g, ''))) {
      this.toast.error('Alert settings not saved', 'Use an international WhatsApp number, for example +201234567890.');
      return;
    }
    this.savingAlerts.set(true);
    try {
      await this.data.updateWorkspaceSettings({
        whatsappNumber: number,
        emailNotificationsEnabled: current.emailNotificationsEnabled,
        whatsappNotificationsEnabled: current.whatsappNotificationsEnabled,
      });
      this.toast.success('Alert settings saved', 'Notification channel preferences were saved to the workspace.');
    } catch (error) {
      this.toast.error('Alert settings not saved', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.savingAlerts.set(false);
    }
  }
  async sendTestAlert(){
    if (!this.canManageAlerts()) return;
    this.sendingTest.set(true);
    try {
      const result = await this.data.sendTestNotification();
      const email = this.deliveryLabel(result.emailStatus);
      const whatsapp = this.deliveryLabel(result.whatsappStatus);
      const summary = `Email: ${email} · WhatsApp: ${whatsapp}.`;
      if (result.emailStatus === 'failed' || result.whatsappStatus === 'failed') {
        const detail = [result.emailError, result.whatsappError].filter(Boolean).join(' ');
        this.toast.error('Test alert delivery failed', `${summary}${detail ? ` ${detail}` : ''}`);
      } else if (result.emailStatus === 'sent' && result.whatsappStatus === 'sent') {
        this.toast.success('Test alert delivered', `${summary} The alert is also saved in the Alerts Center.`);
      } else if (result.emailStatus === 'sent' || result.whatsappStatus === 'sent') {
        this.toast.info('Test alert partially delivered', `${summary} The alert is saved in the Alerts Center.`);
      } else {
        this.toast.info('Test alert saved in-app', `${summary} Ask your platform administrator to enable email or WhatsApp delivery.`);
      }
    } catch (error) {
      this.toast.error('Test alert failed', error instanceof Error ? error.message : 'The request failed.');
    } finally {
      this.sendingTest.set(false);
    }
  }
  private deliveryLabel(status: string): string {
    return status === 'not_configured' ? 'not configured' : status;
  }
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
