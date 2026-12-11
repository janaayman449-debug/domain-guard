import { Injectable, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { ApiAuthResponse, ApiMeResponse, ApiWorkspace } from './api.types';
import { mapUser, mapWorkspace } from './api.mappers';
import { ApiError, ApiService } from './api.service';
import { CsrfService } from './csrf.service';
import { DataService } from './data.service';
import type { Role, User } from './models';
import { TokenService } from './token.service';
import { ToastService } from './toast.service';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly api = inject(ApiService);
  private readonly tokens = inject(TokenService);
  private readonly csrf = inject(CsrfService);
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  private readonly toast = inject(ToastService);

  private readonly _user = signal<User | null>(this.api.getStoredUser());
  private readonly _workspace = signal<ReturnType<typeof mapWorkspace> | null>(null);

  readonly user = this._user.asReadonly();
  readonly workspace = this._workspace.asReadonly();
  readonly isLoggedIn = computed(() => Boolean(this._user()));
  readonly workspaceId = computed(() => this._user()?.workspaceId || null);

  async restoreSession(): Promise<void> {
    const hasSessionHint =
      this.api.hasToken() || this.csrf.hasHint() || Boolean(this.api.getStoredUser());
    if (!hasSessionHint) {
      this.clearLocalSession();
      return;
    }
    try {
      const response = await this.api.get<ApiMeResponse>('/auth/me');
      this.applySession(response.data.user, response.data.workspace);
      await this.data.ensureLoaded(response.data.user.role);
    } catch (error) {
      // A network or server failure must not sign the user out; only an
      // explicit auth rejection invalidates the stored session.
      if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
        this.clearLocalSession();
      }
    }
  }

  async login(email: string, password: string, remember = true): Promise<boolean> {
    try {
      const response = await this.api.post<ApiAuthResponse>('/auth/login', {
        email: String(email).trim(),
        password,
      });
      this.captureSessionTokens(response.data);
      this.applySession(response.data.user, response.data.workspace, remember);
      this.toast.success('Welcome back', `Signed in as ${response.data.user.name}.`);
      await this.data.ensureLoaded(response.data.user.role, true);
      await this.router.navigateByUrl(this.homeFor(response.data.user.role));
      return true;
    } catch (error) {
      this.toast.error('Sign-in failed', this.messageOf(error));
      return false;
    }
  }

  async register(payload: {
    name: string;
    email: string;
    password: string;
    workspaceName: string;
    companyEmail?: string;
  }): Promise<boolean> {
    try {
      const response = await this.api.post<ApiAuthResponse>('/auth/register', payload);
      this.captureSessionTokens(response.data);
      this.applySession(response.data.user, response.data.workspace);
      this.toast.success('Workspace created', `Welcome to DomainGuard, ${response.data.user.name}.`);
      await this.data.ensureLoaded(response.data.user.role, true);
      await this.router.navigateByUrl(this.homeFor(response.data.user.role));
      return true;
    } catch (error) {
      this.toast.error('Registration failed', this.messageOf(error));
      return false;
    }
  }

  async updateProfile(payload: { name?: string; email?: string }): Promise<boolean> {
    try {
      const response = await this.api.put<ApiMeResponse>('/auth/me', payload);
      this.applySession(response.data.user, response.data.workspace);
      this.toast.success('Profile saved', 'Your account details were updated.');
      return true;
    } catch (error) {
      this.toast.error('Profile update failed', this.messageOf(error));
      return false;
    }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<boolean> {
    try {
      await this.api.put<{ message: string }>('/auth/password', { currentPassword, newPassword });
      this.toast.success('Password updated', 'Use the new password the next time you sign in.');
      return true;
    } catch (error) {
      this.toast.error('Password update failed', this.messageOf(error));
      return false;
    }
  }

  logout(): void {
    // Initiate the server-side revocation before clearing local state so the
    // request still carries the CSRF header and cookies; local state is
    // cleared immediately afterwards regardless of the outcome.
    const revocation = this.api
      .post<{ message: string }>('/auth/logout')
      .catch(() => undefined);
    this.tokens.clear();
    this.csrf.clear();
    this.api.setStoredUser(null);
    this._user.set(null);
    this._workspace.set(null);
    this.data.clear();
    this.toast.info('Signed out', 'You have been logged out of DomainGuard.');
    void this.router.navigateByUrl('/');
    void revocation;
  }

  homeFor(role: Role): string {
    return role === 'super_admin' ? '/admin' : '/app';
  }

  roleLabel(role: Role): string {
    return role === 'super_admin' ? 'Super Admin' : role === 'agency_owner' ? 'Agency Owner' : 'Staff Member';
  }

  hasRole(...roles: Role[]): boolean {
    const user = this._user();
    return Boolean(user && roles.includes(user.role));
  }

  private applySession(
    apiUser: ApiAuthResponse['user'],
    apiWorkspace: ApiWorkspace | null,
    persist = true,
  ): void {
    const user = mapUser(apiUser);
    this._user.set(user);
    this._workspace.set(apiWorkspace ? mapWorkspace(apiWorkspace) : null);
    this.api.setStoredUser(user, persist);
  }

  private captureSessionTokens(data: ApiAuthResponse): void {
    this.tokens.set(data.accessToken || data.token);
    if (data.csrfToken) this.csrf.set(data.csrfToken);
  }

  private clearLocalSession(): void {
    this.tokens.clear();
    this.csrf.clear();
    this.api.setStoredUser(null);
    this._user.set(null);
    this._workspace.set(null);
    this.data.clear();
  }

  private messageOf(error: unknown): string {
    if (error instanceof ApiError) return error.message;
    if (error instanceof Error) return error.message;
    return 'The request could not be completed.';
  }
}
