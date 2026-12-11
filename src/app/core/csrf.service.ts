import { Injectable, signal } from '@angular/core';

const CSRF_COOKIE = 'csrfToken';

/**
 * The CSRF cookie is intentionally readable by JavaScript (double-submit
 * pattern): cross-origin attackers cannot read it (same-origin policy) nor
 * set the X-CSRF-Token header. This lets Angular recover the token after a
 * full page reload instead of relying on memory-only state.
 */
@Injectable({ providedIn: 'root' })
export class CsrfService {
  private readonly token = signal<string | null>(null);

  get(): string | null {
    return this.token() ?? this.syncFromCookie();
  }

  set(value: string | null): void {
    this.token.set(value);
  }

  clear(): void {
    this.token.set(null);
  }

  hasHint(): boolean {
    return Boolean(this.syncFromCookie());
  }

  syncFromCookie(): string | null {
    const value = this.readCookie(CSRF_COOKIE);
    if (value) this.token.set(value);
    return value;
  }

  private readCookie(name: string): string | null {
    if (typeof document === 'undefined') return null;
    for (const part of document.cookie.split(';')) {
      const eq = part.indexOf('=');
      if (eq < 1) continue;
      if (part.slice(0, eq).trim() !== name) continue;
      const raw = part.slice(eq + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
    return null;
  }
}
