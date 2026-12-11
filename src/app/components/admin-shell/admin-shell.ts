import { Component, ElementRef, HostListener, OnDestroy, OnInit, ViewChild, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { DataService } from '../../core/data.service';

@Component({
  selector: 'dg-admin-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './admin-shell.html',
  styleUrl: './admin-shell.css'
})
export class AdminShellComponent implements OnInit, OnDestroy {
  @ViewChild('menuBtn') menuButton?: ElementRef<HTMLButtonElement>;
  navOpen = signal(false); collapsed = signal(false); now = signal(this.fmtNow());
  private timer = setInterval(() => this.now.set(this.fmtNow()), 1000);
  constructor(public auth: AuthService, public data: DataService) {}
  ngOnInit() { void this.data.ensureLoaded('super_admin'); }
  ngOnDestroy() { clearInterval(this.timer); }
  @HostListener('window:keydown', ['$event'])
  onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' && this.navOpen()) {
      this.navOpen.set(false);
      this.menuButton?.nativeElement.focus();
    }
  }
  retry() { void this.data.refreshAdmin(); }
  initials() { return (this.auth.user()?.name || 'U').split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(); }
  private fmtNow() { return new Date().toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  openPalette() { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); }
}
