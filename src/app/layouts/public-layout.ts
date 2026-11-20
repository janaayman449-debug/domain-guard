import { Component } from '@angular/core';
import { RouterLink, RouterOutlet } from '@angular/router';
import { AuthService } from '../core/auth.service';

@Component({
  selector: 'dg-public-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink],
  template: `
  <div class="public-shell">
    <header class="topnav">
      <a class="brand" routerLink="/">
        <span class="brand-mark"><span class="brand-core"></span></span>
        <span class="brand-text display">Domain<span class="neon-text">Guard</span></span>
      </a>
      <nav class="links mono" aria-label="Primary">
        <a routerLink="/" fragment="features">Capabilities</a>
        <a routerLink="/" fragment="how">How It Works</a>
        <a routerLink="/" fragment="security">Security</a>
      </nav>
      <div class="actions">
        @if (auth.isLoggedIn()) {
          <a class="dg-btn sm" [routerLink]="auth.homeFor(auth.user()!.role)">OPEN COMMAND CENTER</a>
        } @else {
          <a class="dg-btn sm ghost mono" routerLink="/auth/login">SIGN IN</a>
          <a class="dg-btn sm primary" routerLink="/auth/register">GET STARTED</a>
        }
      </div>
    </header>
    <main class="public-main"><router-outlet /></main>
  </div>`,
  styles: [`
    .public-shell{min-height:100dvh}
    .topnav{
      position:sticky;top:12px;z-index:20;display:flex;align-items:center;justify-content:space-between;gap:1rem;
      width:calc(100% - 24px);max-width:1320px;margin:12px auto 0;padding:.62rem .8rem .62rem 1rem;border:1px solid var(--border);border-radius:18px;
      background:rgba(7,10,22,.68);backdrop-filter:blur(24px);box-shadow:0 18px 50px rgba(0,0,0,.25),inset 0 1px 0 rgba(255,255,255,.045);
    }
    .brand{display:flex;align-items:center;gap:.65rem;color:var(--text)}
    .brand-mark{width:36px;height:36px;border-radius:12px;display:grid;place-items:center;position:relative;background:linear-gradient(145deg,rgba(94,234,212,.22),rgba(124,92,255,.24));border:1px solid rgba(148,163,255,.3);box-shadow:0 0 24px rgba(94,234,212,.1),inset 0 1px 0 rgba(255,255,255,.15)}
    .brand-mark::before{content:'';position:absolute;inset:5px;border:1px solid rgba(255,255,255,.14);border-radius:8px}
    .brand-core{width:8px;height:8px;border-radius:50%;background:var(--neon);box-shadow:0 0 12px var(--neon),0 0 24px rgba(94,234,212,.45);animation:dg-pulse 2.4s infinite}
    .brand-text{font-size:.94rem;letter-spacing:-.02em;text-transform:none}
    .links{display:flex;gap:.25rem;flex-wrap:wrap;font-size:.67rem;letter-spacing:.08em;text-transform:uppercase}
    .links a{color:var(--text-muted);padding:.48rem .7rem;border-radius:999px;border:1px solid transparent;transition:all var(--transition)}
    .links a:hover{color:#fff;background:rgba(148,163,255,.06);border-color:var(--border-dim);text-shadow:none}
    .actions{display:flex;gap:.5rem;align-items:center}
    .public-main{min-height:calc(100dvh - 86px)}
    @media (max-width: 820px){
      .topnav{top:8px;width:calc(100% - 16px);margin-top:8px;padding:.55rem .6rem .55rem .75rem;border-radius:16px}
      .links{display:none}
      .brand-text{font-size:.86rem}
      .actions .dg-btn.ghost{display:none}
    }
    @media (max-width: 420px){
      .brand-text{display:none}
      .actions .dg-btn.primary{padding:.5rem .7rem;font-size:.68rem}
    }
  `]
})
export class PublicLayoutComponent { constructor(public auth: AuthService) {} }
