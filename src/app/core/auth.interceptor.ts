import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, from, switchMap, throwError } from 'rxjs';
import { CsrfService } from './csrf.service';
import { TokenService } from './token.service';

const COOKIE_AUTH_ENDPOINT = /\/auth\/(refresh|logout|csrf-bootstrap)(\?|$)/;
const SKIP_REFRESH_ON_401 = /\/auth\/(login|register|refresh|logout|csrf-bootstrap)(\?|$)/;

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const tokens = inject(TokenService);
  const csrf = inject(CsrfService);
  const router = inject(Router);

  let cloned = req.clone({ withCredentials: true });

  const token = tokens.get();
  if (token && !COOKIE_AUTH_ENDPOINT.test(req.url)) {
    cloned = cloned.clone({ setHeaders: { Authorization: `Bearer ${token}` } });
  }

  if (COOKIE_AUTH_ENDPOINT.test(req.url)) {
    const csrfToken = csrf.get();
    if (csrfToken) {
      cloned = cloned.clone({ setHeaders: { 'X-CSRF-Token': csrfToken } });
    }
  }

  return next(cloned).pipe(
    catchError((error: unknown) => {
      if (
        !(error instanceof HttpErrorResponse) ||
        error.status !== 401 ||
        SKIP_REFRESH_ON_401.test(req.url)
      ) {
        return throwError(() => error);
      }

      return from(tokens.refresh()).pipe(
        switchMap((newToken) =>
          next(
            req.clone({
              withCredentials: true,
              setHeaders: { Authorization: `Bearer ${newToken}` },
            }),
          ),
        ),
        catchError(() => {
          tokens.clear();
          csrf.clear();
          if (router.url.startsWith('/app') || router.url.startsWith('/admin')) {
            void router.navigateByUrl('/auth/login');
          }
          return throwError(() => error);
        }),
      );
    }),
  );
};
