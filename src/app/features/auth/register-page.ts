import { Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth.service';

@Component({
  standalone: true,
  imports: [FormsModule, RouterLink],
  template: `
  <div class="mono" style="color:var(--neon);font-size:.62rem;letter-spacing:.12em;margin-bottom:.55rem">[ NEW WORKSPACE ]</div>
  <h1 class="auth-title">Create your command center</h1>
  <p class="auth-sub">Launch a real DomainGuard workspace with its Agency Owner account. You can invite staff after setup.</p>
  <form (ngSubmit)="submit()" class="dg-grid" style="gap:.75rem">
    <div class="dg-field">
      <label class="dg-label">Full name</label>
      <input class="dg-input" name="name" [(ngModel)]="name" required autocomplete="name" />
      @if (submitted() && name.trim().length < 2) { <div class="dg-error">Use at least 2 characters.</div> } @else { <div class="dg-error"></div> }
    </div>
    <div class="dg-field">
      <label class="dg-label">Workspace / agency name</label>
      <input class="dg-input" name="workspaceName" [(ngModel)]="workspaceName" required />
      @if (submitted() && workspaceName.trim().length < 2) { <div class="dg-error">Workspace name is required.</div> } @else { <div class="dg-error"></div> }
    </div>
    <div class="dg-field">
      <label class="dg-label">Email</label>
      <input class="dg-input" name="email" [(ngModel)]="email" type="email" required autocomplete="email" />
      @if (submitted() && !validEmail()) { <div class="dg-error">Enter a valid email address.</div> } @else { <div class="dg-error"></div> }
    </div>
    <div class="dg-field">
      <label class="dg-label">Workspace contact email (optional)</label>
      <input class="dg-input" name="companyEmail" [(ngModel)]="companyEmail" type="email" placeholder="Operations inbox for notification emails" />
    </div>
    <div class="dg-field">
      <label class="dg-label">Password</label>
      <div style="position:relative">
        <input class="dg-input" [type]="showPw()?'text':'password'" name="password" [(ngModel)]="password" required style="padding-right:4.6rem" autocomplete="new-password" />
        <button type="button" class="dg-btn sm ghost" style="position:absolute;right:.35rem;top:.35rem" (click)="showPw.set(!showPw())">{{showPw()?'Hide':'Show'}}</button>
      </div>
      @if (submitted() && !validPassword()) { <div class="dg-error">Use 8+ characters with at least one letter and one number.</div> } @else { <div class="dg-error"></div> }
    </div>
    <button class="dg-btn primary" [disabled]="loading()">{{ loading() ? 'Creating workspace…' : 'Create Workspace' }}</button>
  </form>
  <p class="auth-links" style="justify-content:flex-start"><a routerLink="/auth/login">Back to sign in</a></p>`
})
export class RegisterPageComponent {
  name = '';
  workspaceName = '';
  email = '';
  companyEmail = '';
  password = '';
  showPw = signal(false);
  loading = signal(false);
  submitted = signal(false);

  constructor(private auth: AuthService) {}

  validEmail(): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(this.email);
  }

  validPassword(): boolean {
    return this.password.length >= 8 && /[A-Za-z]/.test(this.password) && /[0-9]/.test(this.password);
  }

  async submit(): Promise<void> {
    this.submitted.set(true);
    if (!this.name.trim() || !this.workspaceName.trim() || !this.validEmail() || !this.validPassword()) return;
    this.loading.set(true);
    try {
      await this.auth.register({
        name: this.name,
        workspaceName: this.workspaceName,
        email: this.email,
        companyEmail: this.companyEmail || undefined,
        password: this.password,
      });
    } finally {
      this.loading.set(false);
    }
  }
}
