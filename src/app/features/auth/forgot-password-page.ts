import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  standalone: true,
  imports: [RouterLink],
  template: `
  <div class="mono" style="color:var(--warning);font-size:.62rem;letter-spacing:.12em;margin-bottom:.55rem">[ ACCESS RECOVERY ]</div>
  <h1 class="auth-title">Recover access</h1>
  <p class="auth-sub">Password recovery is handled securely by your workspace administrator.</p>
  <div class="dg-card" style="padding:1rem;border-color:rgba(251,191,36,.3)">
    <strong style="color:var(--warning)">Self-service reset is not enabled</strong>
    <p class="muted" style="margin:.45rem 0 0">
      DomainGuard does not provide self-service password reset emails. Contact your workspace Agency Owner or the platform Super Admin
      to update your credentials from an authorized account.
    </p>
  </div>
  <p class="auth-links" style="justify-content:flex-start"><a routerLink="/auth/login">Return to sign in</a></p>`
})
export class ForgotPasswordPageComponent {}
