import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, computed, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';

@Component({
  selector: 'dg-app-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './app-shell.html',
  styleUrl: './app-shell.css'
})
export class AppShellComponent implements OnInit, OnDestroy {
  @ViewChild('menuBtn') menuButton?: ElementRef<HTMLButtonElement>;
  navOpen = signal(false);
  collapsed = signal(false);
  now = signal(this.fmtNow());
  unreadCount = computed(() => this.data.notifications().filter(n => !n.read).length);
  workspaceName = computed(() => {
    const u = this.auth.user();
    if (!u?.workspaceId) return 'Agency Workspace';
    return this.data.workspace()?.name || this.data.agencyById(u.workspaceId)?.name || 'Agency Workspace';
  });
  private timer = setInterval(() => this.now.set(this.fmtNow()), 1000);
  constructor(public auth: AuthService, public data: DataService) {}
  ngOnInit() {
    const role = this.auth.user()?.role;
    if (role) void this.data.ensureLoaded(role);
  }
  ngOnDestroy() { clearInterval(this.timer); }
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && this.navOpen()) {
      this.navOpen.set(false);
      this.menuButton?.nativeElement.focus();
    }
  }
  retry() { void this.data.refreshWorkspace(); }
  private fmtNow() { return new Date().toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  initials() { return (this.auth.user()?.name || 'U').split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(); }
  openPalette() { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); }
}
