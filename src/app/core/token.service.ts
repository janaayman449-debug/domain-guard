import { HttpErrorResponse, HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ApiEnvelope } from './api.types';
import { CsrfService } from './csrf.service';

const LEGACY_TOKEN_KEY = 'domainguard_token';
const REFRESH_LOCK_KEY = 'dg.refreshLock';
const API_BASE = '/api';
const MAX_REFRESH_ATTEMPTS = 3;

interface RefreshLockPayload {
  tab: string;
  ts: number;
}

interface WebLocksLike {
  request<T>(
    name: string,
    options: { mode?: string; signal?: AbortSignal },
    callback: () => Promise<T>,
  ): Promise<T>;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Owns the short-lived access token in memory only. The long-lived credential
 * is an opaque refresh token in an HttpOnly cookie; this service coordinates
 * rotation across tabs with the Web Locks API (or a best-effort localStorage
 * mutex) without ever sharing token material between tabs.
 */
@Injectable({ providedIn: 'root' })
export class TokenService {
  private readonly http = inject(HttpClient);
  private readonly csrf = inject(CsrfService);

  private readonly accessToken = signal<string | null>(null);
  private readonly tabId =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID()
      : `tab-${Math.random().toString(36).slice(2)}`;
  private refreshInFlight: Promise<string> | null = null;

  constructor() {
    this.adoptLegacyToken();
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', (event) => {
        if ((event as PageTransitionEvent).persisted) {
          // Restored from bfcache: in-memory auth state may be stale.
          this.accessToken.set(null);
        }
      });
    }
  }

  get(): string | null {
    return this.accessToken();
  }

  set(token: string | null): void {
    this.accessToken.set(token);
  }

  clear(): void {
    this.accessToken.set(null);
  }

  async refresh(): Promise<string> {
    if (this.refreshInFlight) return this.refreshInFlight;
    const task = this.withCrossTabLock(() => this.refreshWithRetries());
    this.refreshInFlight = task.finally(() => {
      if (this.refreshInFlight === task) this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private adoptLegacyToken(): void {
    try {
      const legacy =
        localStorage.getItem(LEGACY_TOKEN_KEY) || sessionStorage.getItem(LEGACY_TOKEN_KEY);
      if (legacy) this.accessToken.set(legacy);
      localStorage.removeItem(LEGACY_TOKEN_KEY);
      sessionStorage.removeItem(LEGACY_TOKEN_KEY);
    } catch {
      // Storage unavailable (private mode / tests): memory-only operation.
    }
  }

  private async refreshWithRetries(): Promise<string> {
    let lastError: unknown;
    for (let attempt = 0; attempt < MAX_REFRESH_ATTEMPTS; attempt += 1) {
      try {
        if (!this.csrf.get()) {
          await this.bootstrapCsrf();
        }
        return await this.doRefresh();
      } catch (error) {
        lastError = error;
        const status = error instanceof HttpErrorResponse ? error.status : 0;
        if (status !== 409 || attempt === MAX_REFRESH_ATTEMPTS - 1) throw error;
        await delay(300);
      }
    }
    throw lastError;
  }

  private async doRefresh(): Promise<string> {
    const response = await firstValueFrom(
      this.http.post<ApiEnvelope<{ accessToken: string; csrfToken: string }>>(
        `${API_BASE}/auth/refresh`,
        {},
        { withCredentials: true },
      ),
    );
    this.set(response.data.accessToken);
    if (response.data.csrfToken) this.csrf.set(response.data.csrfToken);
    return response.data.accessToken;
  }

  private async bootstrapCsrf(): Promise<string> {
    const response = await firstValueFrom(
      this.http.post<ApiEnvelope<{ csrfToken: string }>>(
        `${API_BASE}/auth/csrf-bootstrap`,
        {},
        { withCredentials: true },
      ),
    );
    this.csrf.set(response.data.csrfToken);
    return response.data.csrfToken;
  }

  private async withCrossTabLock<T>(fn: () => Promise<T>): Promise<T> {
    const locks = (typeof navigator !== 'undefined'
      ? (navigator as Navigator & { locks?: WebLocksLike }).locks
      : undefined) as WebLocksLike | undefined;
    if (!locks) return this.withLocalStorageLock(fn);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      return await locks.request('dg-auth-refresh', { mode: 'exclusive', signal: controller.signal }, fn);
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') {
        // Lock acquisition timed out (e.g. frozen bfcache tab): proceed
        // uncoordinated; the server's rotation grace absorbs the race.
        return fn();
      }
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  private async withLocalStorageLock<T>(fn: () => Promise<T>): Promise<T> {
    const deadline = Date.now() + 10000;
    for (;;) {
      const lock = this.readLock();
      const stale = !lock || typeof lock.ts !== 'number' || Date.now() - lock.ts > 6000;
      if (stale) {
        this.writeLock({ tab: this.tabId, ts: Date.now() });
        await delay(120);
        if (this.readLock()?.tab === this.tabId) break;
        continue;
      }
      if (Date.now() > deadline) break;
      await delay(100);
    }
    try {
      return await fn();
    } finally {
      if (this.readLock()?.tab === this.tabId) this.removeLock();
    }
  }

  private readLock(): RefreshLockPayload | null {
    try {
      const raw = localStorage.getItem(REFRESH_LOCK_KEY);
      return raw ? (JSON.parse(raw) as RefreshLockPayload) : null;
    } catch {
      return null;
    }
  }

  private writeLock(payload: RefreshLockPayload): void {
    try {
      localStorage.setItem(REFRESH_LOCK_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage failures; the server grace window is the backstop.
    }
  }

  private removeLock(): void {
    try {
      localStorage.removeItem(REFRESH_LOCK_KEY);
    } catch {
      // Ignore storage failures.
    }
  }
}
