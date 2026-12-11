import { Component, ElementRef, HostListener, ViewChild, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';

interface Cmd { label: string; hint: string; path?: string; action?: () => void; roles?: string[]; }

@Component({
  selector: 'dg-command-palette',
  standalone: true,
  imports: [FormsModule],
  templateUrl: './command-palette.html'
})
export class CommandPaletteComponent {
  @ViewChild('q') input?: ElementRef<HTMLInputElement>;
  @ViewChild('palette') palette?: ElementRef<HTMLElement>;
  open = signal(false);
  query = signal('');
  idx = signal(0);
  private triggerElement: HTMLElement | null = null;

  private all = computed<Cmd[]>(() => {
    const u = this.auth.user();
    const cmds: Cmd[] = [
      { label: 'Go to Landing', hint: '/', path: '/' },
      { label: 'Sign In', hint: '/auth/login', path: '/auth/login' },
    ];
    if (!u) return cmds;
    if (u.role === 'super_admin') {
      cmds.push(
        { label: 'Platform Command Center', hint: '/admin', path: '/admin' },
        { label: 'Agencies', hint: '/admin/agencies', path: '/admin/agencies' },
        { label: 'Global Users', hint: '/admin/users', path: '/admin/users' },
        { label: 'Platform Intelligence', hint: '/admin/intelligence', path: '/admin/intelligence' },
        { label: 'System Health', hint: '/admin/system-monitoring', path: '/admin/system-monitoring' },
        { label: 'Platform Analytics', hint: '/admin/reports', path: '/admin/reports' },
        { label: 'Admin Settings', hint: '/admin/settings', path: '/admin/settings' },
      );
    } else {
      cmds.push(
        { label: 'System Overview', hint: '/app', path: '/app' },
        { label: 'Clients', hint: '/app/clients', path: '/app/clients' },
        { label: 'Domain Registry', hint: '/app/domains', path: '/app/domains' },
        { label: 'Live Monitoring', hint: '/app/monitoring', path: '/app/monitoring' },
        { label: 'Renewal Operations', hint: '/app/renewals', path: '/app/renewals' },
        { label: 'Alerts Center', hint: '/app/notifications', path: '/app/notifications' },
        { label: 'Domain Intelligence', hint: '/app/intelligence', path: '/app/intelligence' },
        { label: 'Analytics & Reports', hint: '/app/reports', path: '/app/reports' },
        { label: 'Audit Log', hint: '/app/audit-log', path: '/app/audit-log' },
      );
      if (u.role === 'agency_owner') cmds.push({ label: 'Team Management', hint: '/app/team', path: '/app/team' });
      cmds.push({ label: 'Settings', hint: '/app/settings', path: '/app/settings' });
    }
    cmds.push({ label: 'Logout', hint: 'session', action: () => this.auth.logout() });
    return cmds;
  });

  filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const list = this.all();
    if (!q) return list;
    return list.filter(c => (c.label + ' ' + c.hint).toLowerCase().includes(q));
  });

  constructor(private router: Router, private auth: AuthService) {}

  @HostListener('window:keydown', ['$event'])
  onGlobal(e: KeyboardEvent) {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (!this.open()) {
        this.triggerElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      }
      this.open.update(v => !v);
      if (this.open()) { this.query.set(''); this.idx.set(0); setTimeout(() => this.input?.nativeElement?.focus(), 0); }
      else { this.restoreFocus(); }
    }
    if (e.key === 'Escape' && this.open()) { e.preventDefault(); this.close(); }
  }

  onKey(e: KeyboardEvent) {
    const list = this.filtered();
    if (e.key === 'ArrowDown') { e.preventDefault(); this.idx.set(Math.min(this.idx() + 1, Math.max(0, list.length - 1))); }
    if (e.key === 'ArrowUp') { e.preventDefault(); this.idx.set(Math.max(this.idx() - 1, 0)); }
    if (e.key === 'Enter') { e.preventDefault(); const c = list[this.idx()]; if (c) this.run(c); }
  }

  onPaletteKeydown(e: KeyboardEvent) {
    if (e.key !== 'Tab') return;
    const host = this.palette?.nativeElement;
    if (!host) return;
    const items = Array.from(
      host.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), a[href]'),
    ).filter((el) => el.offsetParent !== null);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  run(c: Cmd) { this.close(); if (c.action) c.action(); else if (c.path) this.router.navigateByUrl(c.path); }
  close() { this.open.set(false); this.restoreFocus(); }
  private restoreFocus() {
    if (this.triggerElement?.isConnected) this.triggerElement.focus();
    this.triggerElement = null;
  }
}
