import { Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';
import { formatDateTime } from '../../core/utils';
import { ToastService } from '../../core/toast.service';

@Component({
  standalone: true,
  imports: [FormsModule],
  templateUrl: './notifications.html',
  styleUrl: './notifications.css'
})
export class NotificationsPageComponent {
  f = signal('all');
  items = computed(() => this.data.notificationsFor(this.auth.user()));
  filtered = computed(() => this.items().filter(n => this.f()==='all' ? true : this.f()==='unread' ? !n.read : n.type===this.f()));
  constructor(private auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmtDT = formatDateTime;
  typeClass(t: string){
    if (t === 'expired' || t === 'ssl-expired' || t === 'ssl-invalid' || t === 'ssl-unreachable') return 'expired';
    if (t === 'monitoring-failure') return 'unknown';
    return t.includes('7') || t.includes('30') ? 'expiring-soon' : 'active';
  }
  typeLabel(t: string){
    return t === 'ssl-30-day' ? 'TLS 30-day'
      : t === 'ssl-7-day' ? 'TLS 7-day'
      : t === 'ssl-expired' ? 'TLS expired'
      : t === 'ssl-invalid' ? 'TLS untrusted'
      : t === 'ssl-unreachable' ? 'TLS unreachable'
      : t;
  }
  channelClass(status?: string){
    if (!status) return 'unknown';
    if (status === 'sent') return 'active';
    if (status === 'failed') return 'expired';
    return 'unknown';
  }
  async markRead(id:string){
    try { await this.data.markNotificationRead(id); }
    catch (error) { this.toast.error('Notification not updated', error instanceof Error ? error.message : 'The request failed.'); }
  }
  async markAll(){
    try {
      const count = await this.data.markAllNotificationsRead();
      this.toast.success('Notifications updated', `${count} notification(s) marked as read.`);
    } catch (error) {
      this.toast.error('Notifications not updated', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  async remove(id:string){
    try {
      await this.data.deleteNotification(id);
      this.toast.info('Notification deleted','The notification was removed from MongoDB.');
    } catch (error) {
      this.toast.error('Notification not deleted', error instanceof Error ? error.message : 'The request failed.');
    }
  }
  async refresh(){
    try { await this.data.refreshNotifications(); }
    catch (error) { this.toast.error('Refresh failed', error instanceof Error ? error.message : 'The request failed.'); }
  }
}
