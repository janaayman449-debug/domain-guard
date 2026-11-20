import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';
import { DataService } from '../core/data.service';

@Component({
  selector: 'dg-admin-shell',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
  <div class="shell" [class.nav-open]="navOpen()" [class.collapsed]="collapsed()">
    <aside class="sidebar" aria-label="Super admin navigation">
      <div class="side-head">
        <a class="brand" routerLink="/admin" (click)="navOpen.set(false)">
          <span class="brand-mark"><span class="brand-core"></span></span>
          @if (!collapsed()) {
            <span class="brand-text">
              <span class="brand-title display">Domain<span class="neon-text">Guard</span></span>
              <span class="brand-sub mono">ROOT CONSOLE</span>
            </span>
          }
        </a>
        <button class="dg-btn sm ghost mobile-only" (click)="navOpen.set(false)" aria-label="Close">✕</button>
      </div>

      <div class="sys-pill" [title]="collapsed() ? 'PLATFORM: ONLINE' : ''">
        <span class="dot"></span>@if(!collapsed()){<span>PLATFORM ONLINE</span>}
      </div>

      <nav class="nav">
        @if(!collapsed()){ <div class="nav-label">Platform</div> }
        <a routerLink="/admin" routerLinkActive="active" [routerLinkActiveOptions]="{exact:true}" (click)="navOpen.set(false)" title="Platform Command Center"><i>◫</i>@if(!collapsed()){<span>Command Center</span>}</a>
        <a routerLink="/admin/agencies" routerLinkActive="active" (click)="navOpen.set(false)" title="Agencies"><i>▣</i>@if(!collapsed()){<span>Agencies</span>}</a>
        <a routerLink="/admin/users" routerLinkActive="active" (click)="navOpen.set(false)" title="Global Users"><i>◉</i>@if(!collapsed()){<span>Global Users</span>}</a>

        @if(!collapsed()){ <div class="nav-label">Intelligence</div> }
        <a routerLink="/admin/system-monitoring" routerLinkActive="active" (click)="navOpen.set(false)" title="System Health"><i>◌</i>@if(!collapsed()){<span>System Health</span>}</a>
        <a routerLink="/admin/reports" routerLinkActive="active" (click)="navOpen.set(false)" title="Platform Analytics"><i>▤</i>@if(!collapsed()){<span>Platform Analytics</span>}</a>

        @if(!collapsed()){ <div class="nav-label">Account</div> }
        <a routerLink="/admin/settings" routerLinkActive="active" (click)="navOpen.set(false)" title="Settings"><i>⚙</i>@if(!collapsed()){<span>Settings</span>}</a>
      </nav>

      <div class="side-foot">
        <button class="dg-btn sm ghost desktop-only collapse-btn" (click)="collapsed.set(!collapsed())" [attr.aria-label]="collapsed() ? 'Expand navigation' : 'Collapse navigation'">{{ collapsed() ? '»' : '« Collapse' }}</button>
        @if (!collapsed()) {
          <div class="user-card">
            <div class="avatar">{{ initials() }}</div>
            <div class="user-copy">
              <div class="user-name">{{ auth.user()?.name }}</div>
              <div class="tiny mono">{{ auth.roleLabel(auth.user()!.role) }}</div>
            </div>
            <span class="user-live" title="Online"></span>
          </div>
        }
        <button class="dg-btn sm ghost logout-btn" (click)="auth.logout()" [title]="collapsed() ? 'Logout' : ''">⇥ @if(!collapsed()){<span>Logout</span>}</button>
      </div>
    </aside>

    <div class="main">
      <header class="topbar">
        <button class="dg-btn sm ghost mobile-only menu-btn" (click)="navOpen.set(true)" aria-label="Open navigation">☰</button>
        <div class="topbar-title">
          <div class="sys-online">{{ data.error() ? 'API CONNECTION ISSUE' : 'System Status: Operational' }}</div>
          <div class="workspace display">Platform Control Center</div>
          <div class="topbar-meta mono">Super Admin <span>·</span> {{ auth.user()?.name }} <span>·</span> {{ now() }}</div>
        </div>
        <div class="topbar-actions">
          <button class="dg-btn sm command-btn" (click)="openPalette()" aria-label="Open command palette"><span class="search-key mono">⌘K</span><span class="search-label">Command</span></button>
          <span class="root-badge mono">ROOT ACCESS</span>
          <div class="user-chip" title="{{ auth.user()?.name }}">{{ initials() }}</div>
        </div>
      </header>
      <div class="content scanline-sweep">
        @if (data.error()) {
          <div class="api-alert">
            <span>{{ data.error() }}</span>
            <button class="dg-btn sm" (click)="retry()" [disabled]="data.loading()">{{ data.loading() ? 'RETRYING…' : 'RETRY' }}</button>
          </div>
        }
        <router-outlet />
      </div>
    </div>
    <button class="backdrop mobile-only" (click)="navOpen.set(false)" aria-label="Close navigation"></button>
  </div>`,
  styles: [`
    :host{display:block}
    .shell{
      min-height:100dvh;display:grid;grid-template-columns:var(--sidebar-w) 1fr;gap:14px;padding:14px;
      background:radial-gradient(900px 600px at 82% -10%,rgba(167,139,250,.09),transparent 60%),transparent;
      transition:grid-template-columns .24s ease;position:relative;
    }
    .shell.collapsed{grid-template-columns:var(--sidebar-collapsed) 1fr}
    .sidebar{
      position:sticky;top:14px;height:calc(100dvh - 28px);display:flex;flex-direction:column;overflow:hidden;
      border:1px solid var(--border);border-radius:24px;padding:.9rem .75rem;z-index:30;
      background:linear-gradient(175deg,rgba(22,20,52,.93),rgba(6,9,20,.91));
      box-shadow:0 26px 70px rgba(0,0,0,.46),inset 0 1px 0 rgba(255,255,255,.05);backdrop-filter:blur(24px);
    }
    .sidebar::before{content:'';position:absolute;inset:0;pointer-events:none;background:radial-gradient(290px 200px at 50% 0,rgba(167,139,250,.24),transparent 72%)}
    .sidebar::after{content:'';position:absolute;left:18%;right:18%;top:0;height:1px;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(192,132,252,.8),rgba(94,234,212,.8),transparent)}
    .side-head,.sys-pill,.nav,.side-foot{position:relative;z-index:1}
    .side-head{display:flex;align-items:center;justify-content:space-between;gap:.5rem;padding:.15rem .15rem .9rem}
    .brand{display:flex;align-items:center;gap:.7rem;color:var(--text);min-width:0}
    .brand-mark{
      width:38px;height:38px;border-radius:13px;display:grid;place-items:center;position:relative;flex:0 0 auto;
      background:linear-gradient(145deg,rgba(192,132,252,.26),rgba(56,189,248,.2));
      border:1px solid rgba(192,132,252,.3);box-shadow:0 0 26px rgba(167,139,250,.14),inset 0 1px 0 rgba(255,255,255,.16);
    }
    .brand-mark::before{content:'';position:absolute;inset:5px;border:1px solid rgba(255,255,255,.14);border-radius:9px}
    .brand-core{width:9px;height:9px;border-radius:50%;background:var(--accent-2);box-shadow:0 0 14px var(--accent-2),0 0 28px rgba(192,132,252,.5);animation:dg-pulse 2.4s infinite}
    .brand-text{display:flex;flex-direction:column;line-height:1;min-width:0}
    .brand-title{font-size:1rem;letter-spacing:-.025em;text-transform:none;white-space:nowrap}
    .brand-sub{color:var(--text-dim);font-size:.55rem;letter-spacing:.16em;margin-top:.28rem}
    .sys-pill{
      display:flex;align-items:center;gap:.5rem;padding:.46rem .62rem;margin:0 .15rem .85rem;border-radius:999px;
      border:1px solid rgba(192,132,252,.16);background:rgba(192,132,252,.055);
      font-family:var(--mono);font-size:.6rem;color:#d8b4fe;letter-spacing:.09em;white-space:nowrap;
    }
    .sys-pill .dot{width:6px;height:6px;border-radius:50%;background:var(--accent-2);box-shadow:0 0 10px var(--accent-2);flex:0 0 auto;animation:dg-pulse 2s infinite}
    .nav{display:flex;flex-direction:column;gap:.18rem;overflow:auto;padding-right:.15rem;scrollbar-width:thin}
    .nav-label{font-family:var(--mono);font-size:.56rem;letter-spacing:.16em;text-transform:uppercase;color:var(--text-dim);padding:.75rem .72rem .28rem}
    .nav a{
      display:flex;align-items:center;gap:.72rem;padding:.64rem .72rem;color:var(--text-muted);border:1px solid transparent;border-radius:13px;
      transition:all var(--transition);position:relative;font-size:.86rem;font-weight:600;white-space:nowrap;
    }
    .nav a i{width:20px;text-align:center;font-style:normal;color:var(--text-dim);flex:0 0 auto;font-size:.95rem;transition:color var(--transition),text-shadow var(--transition)}
    .nav a:hover{color:var(--text);background:rgba(148,163,255,.06);border-color:var(--border-dim)}
    .nav a:hover i{color:var(--accent-2)}
    .nav a.active{
      color:#fff;background:linear-gradient(95deg,rgba(167,139,250,.23),rgba(56,189,248,.09));
      border-color:rgba(192,132,252,.22);box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 8px 24px rgba(167,139,250,.12);
    }
    .nav a.active::before{content:'';position:absolute;left:.18rem;top:26%;bottom:26%;width:3px;border-radius:99px;background:linear-gradient(180deg,var(--accent-2),var(--neon));box-shadow:0 0 12px var(--accent-2)}
    .nav a.active i{color:#e9d5ff;text-shadow:0 0 14px rgba(192,132,252,.5)}
    .side-foot{margin-top:auto;padding-top:.85rem;border-top:1px solid var(--border-dim);display:flex;flex-direction:column;gap:.55rem}
    .collapse-btn{font-family:var(--mono);font-size:.68rem;color:var(--text-dim)}
    .user-card{display:flex;align-items:center;gap:.65rem;padding:.62rem;border-radius:15px;border:1px solid var(--border-dim);background:rgba(148,163,255,.045);position:relative}
    .avatar{width:32px;height:32px;border-radius:10px;display:grid;place-items:center;flex:0 0 auto;font-family:var(--mono);font-size:.68rem;font-weight:700;color:#100a1c;background:linear-gradient(145deg,var(--accent-2),#a5b4fc 55%,var(--neon));box-shadow:0 0 20px rgba(192,132,252,.18)}
    .user-copy{min-width:0;line-height:1.25}.user-name{font-weight:700;font-size:.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .tiny{font-size:.62rem;color:var(--text-dim)}
    .user-live{width:7px;height:7px;border-radius:50%;background:#34d399;box-shadow:0 0 10px #34d399;margin-left:auto;flex:0 0 auto}
    .logout-btn{width:100%;justify-content:flex-start}
    .main{
      min-width:0;display:flex;flex-direction:column;border:1px solid var(--border);border-radius:24px;position:relative;
      background:linear-gradient(155deg,rgba(13,13,34,.8),rgba(5,7,17,.88));
      box-shadow:0 28px 80px rgba(0,0,0,.42),inset 0 1px 0 rgba(255,255,255,.035);backdrop-filter:blur(18px);
    }
    .main::before{content:'';position:absolute;inset:0 0 auto;height:320px;border-radius:24px 24px 0 0;pointer-events:none;background:radial-gradient(650px 260px at 86% 0,rgba(167,139,250,.09),transparent 65%),radial-gradient(480px 240px at 20% 0,rgba(56,189,248,.06),transparent 70%)}
    .topbar{position:sticky;top:0;z-index:15;display:flex;align-items:center;gap:.85rem;padding:.95rem 1.35rem;border-bottom:1px solid var(--border);background:rgba(7,8,24,.72);backdrop-filter:blur(24px);border-radius:24px 24px 0 0}
    .topbar-title{min-width:0}
    .sys-online{font-size:.61rem;margin-bottom:.16rem}
    .workspace{font-size:1.08rem;letter-spacing:-.02em;text-transform:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:linear-gradient(95deg,#fff,#e9d5ff 55%,#9df5e7);-webkit-background-clip:text;background-clip:text;color:transparent;-webkit-text-fill-color:transparent}
    .topbar-meta{color:var(--text-dim);font-size:.62rem;margin-top:.13rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.topbar-meta span{opacity:.45;margin:0 .2rem}
    .topbar-actions{margin-left:auto;display:flex;gap:.55rem;align-items:center}
    .command-btn{padding:.48rem .55rem .48rem .7rem;border-radius:999px;color:var(--text-muted);background:rgba(148,163,255,.045);gap:.55rem}
    .search-key{font-size:.64rem;color:var(--accent-2);background:rgba(192,132,252,.09);border:1px solid rgba(192,132,252,.18);padding:.1rem .35rem;border-radius:6px}
    .search-label{font-size:.72rem;font-weight:600}
    .root-badge{font-size:.6rem;letter-spacing:.11em;padding:.34rem .55rem;border-radius:999px;color:#e9d5ff;border:1px solid rgba(192,132,252,.22);background:rgba(192,132,252,.08);white-space:nowrap}
    .user-chip{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;color:#100a1c;font-family:var(--mono);font-size:.68rem;font-weight:700;background:linear-gradient(145deg,var(--accent-2),#a5b4fc 55%,var(--neon));box-shadow:0 0 22px rgba(192,132,252,.13)}
    .content{min-width:0;flex:1;position:relative;z-index:1}
    .api-alert{margin:1rem 1.35rem 0;padding:.8rem 1rem;border:1px solid rgba(251,191,36,.32);background:rgba(251,191,36,.07);border-radius:14px;display:flex;align-items:center;justify-content:space-between;gap:.8rem;color:#fcd34d;font-size:.86rem}
    .mobile-only{display:none}.desktop-only{display:inline-flex}.backdrop{display:none}
    .menu-btn{padding:.5rem .65rem}
    .shell.collapsed .side-head{justify-content:center;padding-bottom:.75rem}
    .shell.collapsed .brand{gap:0}.shell.collapsed .brand-mark{width:36px;height:36px}
    .shell.collapsed .sys-pill{justify-content:center;padding:.5rem;margin-left:.05rem;margin-right:.05rem}
    .shell.collapsed .nav a{justify-content:center;padding:.75rem .55rem}
    .shell.collapsed .nav a i{width:auto}
    .shell.collapsed .side-foot{align-items:stretch}
    .shell.collapsed .logout-btn{justify-content:center;padding:.65rem}
    @media (max-width: 1100px){.search-label{display:none}.command-btn{padding:.48rem .6rem}}
    @media (max-width: 960px){
      .shell,.shell.collapsed{grid-template-columns:1fr;padding:0;gap:0;min-height:100dvh}
      .sidebar{position:fixed;left:12px;top:12px;bottom:12px;height:auto;width:min(304px,calc(100vw - 24px));transform:translateX(calc(-100% - 24px));transition:transform .26s cubic-bezier(.2,.8,.2,1);box-shadow:0 30px 80px rgba(0,0,0,.7)}
      .shell.nav-open .sidebar{transform:translateX(0)}
      .shell.nav-open .backdrop{display:block;position:fixed;inset:0;background:rgba(2,4,12,.68);border:0;z-index:25;backdrop-filter:blur(6px)}
      .mobile-only{display:inline-flex}.desktop-only{display:none}
      .main{border-radius:0;border:0;min-height:100dvh}
      .main::before{display:none}
      .topbar{border-radius:0;padding:.8rem 1rem}
      .workspace{font-size:.98rem}
      .topbar-meta{font-size:.58rem}
      .command-btn{display:none}
      .topbar-actions{gap:.45rem}
    }
    @media (max-width: 560px){
      .user-chip{display:none}
      .root-badge{display:none}
      .topbar-meta{max-width:200px}
    }
  `]
})
export class AdminShellComponent implements OnInit, OnDestroy {
  navOpen = signal(false); collapsed = signal(false); now = signal(this.fmtNow());
  private timer = setInterval(() => this.now.set(this.fmtNow()), 1000);
  constructor(public auth: AuthService, public data: DataService) {}
  ngOnInit() { void this.data.ensureLoaded('super_admin'); }
  ngOnDestroy() { clearInterval(this.timer); }
  retry() { void this.data.refreshAdmin(); }
  initials() { return (this.auth.user()?.name || 'U').split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(); }
  private fmtNow() { return new Date().toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' }); }
  openPalette() { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true })); }
}
