import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
  <div class="mono" style="color:var(--neon);font-size:.62rem;letter-spacing:.12em;margin-bottom:.55rem">[ SECURE ACCESS ]</div>
  <h1 class="auth-title">Welcome back</h1>
  <p class="auth-sub">Sign in to your DomainGuard workspace. Your session is protected with JWT and scoped to this workspace.</p>
  <form (ngSubmit)="submit()" novalidate class="dg-grid" style="gap:.75rem">
    <div class="dg-field">
      <label class="dg-label" for="email">Email</label>
      <input id="email" class="dg-input" name="email" [(ngModel)]="email" type="email" autocomplete="username" required placeholder="you@company.com" />
      @if (submitted() && !email) { <div class="dg-error">Email is required.</div> } @else { <div class="dg-error"></div> }
    </div>
    <div class="dg-field">
      <label class="dg-label" for="password">Password</label>
      <div style="position:relative">
        <input id="password" class="dg-input" name="password" [(ngModel)]="password" [type]="showPw() ? 'text':'password'" autocomplete="current-password" required placeholder="Your password" style="padding-right:4.6rem" />
        <button type="button" class="dg-btn sm ghost" style="position:absolute;right:.35rem;top:.35rem" (click)="showPw.set(!showPw())">{{ showPw() ? 'Hide' : 'Show' }}</button>
      </div>
      @if (submitted() && !password) { <div class="dg-error">Password is required.</div> } @else { <div class="dg-error"></div> }
    </div>
    <label style="display:flex;align-items:center;gap:.5rem;color:var(--text-muted);font-size:.9rem"><input type="checkbox" [(ngModel)]="remember" name="remember" /> Keep this session on this device</label>
    <button class="dg-btn primary" type="submit" [disabled]="loading()">{{ loading() ? 'Authenticating…' : 'Sign In' }}</button>
  </form>
  <div class="auth-links">
    <a routerLink="/auth/forgot-password">Forgot password?</a>
    <a routerLink="/auth/register">Create workspace</a>
  </div>`
})
export class LoginPageComponent {
  email = '';
  password = '';
  remember = true;
  showPw = signal(false);
  loading = signal(false);
  submitted = signal(false);

  constructor(private auth: AuthService) {}

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (!this.email || !this.password) return;
    this.loading.set(true);
    try {
      await this.auth.login(this.email, this.password, this.remember);
    } finally {
      this.loading.set(false);
    }
  }
}
