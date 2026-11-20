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
    <div class="dg-page-header">
      <div><h1 class="dg-page-title">Alerts Center</h1><p class="dg-page-sub mono" style="font-size:.82rem">Persistent MongoDB alerts for expirations, monitoring failures, and system events.</p></div>
      <div class="dg-toolbar">
        <button class="dg-btn" (click)="refresh()">Refresh</button>
        <button class="dg-btn primary" (click)="markAll()">Mark All as Read</button>
      </div>
    </div>
    <div class="dg-card" style="padding:.8rem;margin-bottom:1rem"><div class="dg-toolbar">
      <select class="dg-select" style="max-width:240px" [ngModel]="f()" (ngModelChange)="f.set($event)">
        <option value="all">All notifications</option><option value="unread">Unread</option><option value="30-day">30-day alerts</option><option value="7-day">7-day alerts</option><option value="expired">Expired alerts</option><option value="monitoring-failure">Monitoring failures</option><option value="system">System</option>
      </select>
    </div></div>
    <div class="list">
      @for (n of filtered(); track n.id) {
        <article class="dg-card item" [class.unread]="!n.read">
          <div class="item-main">
            <div class="top"><span [class]="'dg-badge ' + typeClass(n.type)">{{ n.type }}</span>@if(!n.read){<span class="dg-badge active">New</span>}</div>
            <h2>{{ n.title }}</h2>
            <p>{{ n.message }}</p>
            <div class="muted small">{{ fmtDT(n.date) }} @if(n.domainName){ · <span class="mono">{{ n.domainName }}</span>} @if(n.emailStatus){ · EMAIL: {{ n.emailStatus }}}</div>
          </div>
          <div class="item-actions">
            @if (!n.read) { <button class="dg-btn sm" (click)="markRead(n.id)">Mark as Read</button> }
            <button class="dg-btn sm danger" (click)="remove(n.id)">Delete</button>
          </div>
        </article>
      } @empty { <div class="dg-empty">No notifications match the selected filter.</div> }
    </div>
  </div>`,
  styles: [`
    .list{display:flex;flex-direction:column;gap:.75rem}
    .item{padding:1rem;display:flex;justify-content:space-between;gap:1rem;align-items:flex-start}
    .item.unread{border-color:rgba(94,234,212,.26);box-shadow:var(--glow),inset 3px 0 0 rgba(94,234,212,.55)}
    .top{display:flex;gap:.4rem;flex-wrap:wrap;margin-bottom:.3rem}
    h2{margin:0;font-size:1rem} p{margin:.2rem 0;color:var(--text-muted)}
    .item-actions{display:flex;gap:.45rem;flex-wrap:wrap;justify-content:flex-end}
    .small{font-size:.8rem}
    @media(max-width:760px){.item{flex-direction:column}}
  `]
})
export class NotificationsPageComponent {
  f = signal('all');
  items = computed(() => this.data.notificationsFor(this.auth.user()));
  filtered = computed(() => this.items().filter(n => this.f()==='all' ? true : this.f()==='unread' ? !n.read : n.type===this.f()));
  constructor(private auth: AuthService, private data: DataService, private toast: ToastService) {}
  fmtDT = formatDateTime;
  typeClass(t: string){ return t==='expired'?'expired':t.includes('7')||t.includes('30')?'expiring-soon':t==='monitoring-failure'?'unknown':'active'; }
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
