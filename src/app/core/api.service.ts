import { HttpClient, HttpErrorResponse, HttpHeaders, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { ApiEnvelope } from './api.types';
import type { User } from './models';
import { TokenService } from './token.service';

const TOKEN_KEY = 'domainguard_token';
const USER_KEY = 'domainguard_user';
const API_BASE = '/api';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Array<{ field?: string; message?: string }>;
  readonly data?: unknown;

  constructor(
    message: string,
    status = 0,
    code = 'API_ERROR',
    details: Array<{ field?: string; message?: string }> = [],
    data?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.data = data;
  }
}

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly http = inject(HttpClient);
  private readonly tokens = inject(TokenService);

  hasToken(): boolean {
    return Boolean(this.getToken());
  }

  getToken(): string | null {
    return this.tokens.get();
  }

  setToken(token: string, _persist = true): void {
    this.tokens.set(token);
  }

  clearToken(): void {
    this.tokens.clear();
    try {
      localStorage.removeItem(TOKEN_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // Storage unavailable; in-memory token already cleared.
    }
  }

  getStoredUser(): User | null {
    try {
      const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
      return raw ? (JSON.parse(raw) as User) : null;
    } catch {
      return null;
    }
  }

  setStoredUser(user: User | null, persist = true): void {
    localStorage.removeItem(USER_KEY);
    sessionStorage.removeItem(USER_KEY);
    if (!user) return;
    const target = persist ? localStorage : sessionStorage;
    target.setItem(USER_KEY, JSON.stringify(user));
  }

  async get<T>(path: string, params?: QueryParams): Promise<ApiEnvelope<T>> {
    try {
      return await firstValueFrom(
        this.http.get<ApiEnvelope<T>>(`${API_BASE}${path}`, {
          headers: this.headers(),
          params: this.params(params),
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  async post<T>(path: string, body: unknown = {}): Promise<ApiEnvelope<T>> {
    try {
      return await firstValueFrom(
        this.http.post<ApiEnvelope<T>>(`${API_BASE}${path}`, body, {
          headers: this.headers(),
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  async put<T>(path: string, body: unknown = {}): Promise<ApiEnvelope<T>> {
    try {
      return await firstValueFrom(
        this.http.put<ApiEnvelope<T>>(`${API_BASE}${path}`, body, {
          headers: this.headers(),
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  async patch<T>(path: string, body: unknown = {}): Promise<ApiEnvelope<T>> {
    try {
      return await firstValueFrom(
        this.http.patch<ApiEnvelope<T>>(`${API_BASE}${path}`, body, {
          headers: this.headers(),
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  async delete<T>(path: string, params?: QueryParams): Promise<ApiEnvelope<T>> {
    try {
      return await firstValueFrom(
        this.http.delete<ApiEnvelope<T>>(`${API_BASE}${path}`, {
          headers: this.headers(),
          params: this.params(params),
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  async download(path: string, params?: QueryParams): Promise<Blob> {
    try {
      return await firstValueFrom(
        this.http.get(`${API_BASE}${path}`, {
          headers: this.headers(),
          params: this.params(params),
          responseType: 'blob',
          withCredentials: true,
        }),
      );
    } catch (error) {
      throw this.toApiError(error);
    }
  }

  private headers(): HttpHeaders {
    let headers = new HttpHeaders({ Accept: 'application/json' });
    const token = this.getToken();
    if (token) headers = headers.set('Authorization', `Bearer ${token}`);
    return headers;
  }

  private params(query?: QueryParams): HttpParams {
    let params = new HttpParams();
    if (!query) return params;
    for (const [key, value] of Object.entries(query)) {
      if (value === undefined || value === null || value === '') continue;
      params = params.set(key, String(value));
    }
    return params;
  }

  private toApiError(error: unknown): ApiError {
    if (error instanceof ApiError) return error;
    if (error instanceof HttpErrorResponse) {
      const body = error.error as
        | (Partial<ApiEnvelope<unknown>> & { data?: unknown })
        | null;
      const message =
        body?.error?.message ||
        (error.status === 0
          ? 'The DomainGuard API is unreachable. Start it with "npm run dev:api".'
          : error.statusText || 'The request failed.');
      return new ApiError(
        message,
        error.status,
        body?.error?.code || 'API_ERROR',
        body?.error?.details || [],
        body?.data,
      );
    }
    return new ApiError(error instanceof Error ? error.message : 'Unexpected request error');
  }
}
