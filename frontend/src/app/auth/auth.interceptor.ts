import { HttpInterceptorFn, HttpRequest, HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { AuthService, SKIP_AUTH_REDIRECT } from './auth.service';
import { catchError, finalize, shareReplay, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';


function readCookie(name: string): string | null {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name.replace(/([.*+?^${}()|[\]\\])/g, '\\$1') + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

function withCredentialsAndCsrf(req: HttpRequest<unknown>): HttpRequest<unknown> {
  const isStateChanging = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());
  let cloned = req.clone({ withCredentials: true });
  if (isStateChanging) {
    const csrf = readCookie(environment.csrfCookieName);
    if (csrf) {
      cloned = cloned.clone({ setHeaders: { 'x-csrf-token': csrf } });
    }
  }
  return cloned;
}

/**
 * A 401 here means vps-edge's `auth_request` rejected the request before it
 * ever reached this app's backend (expired access token) — see
 * pokemon_cards/documentation/decisions.md's "Authentication" entry. Refresh
 * happens against auth-service directly (cross-origin, shared
 * `.alanbignon.com` cookie), not against this app's own API.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const http = inject(HttpClient);
  const authService = inject(AuthService);

  return next(withCredentialsAndCsrf(req)).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status === 401) {
        const skipRedirect = req.context.get(SKIP_AUTH_REDIRECT);
        if (!authService.ongoingRefresh$) {
          const csrfHeader = readCookie(environment.csrfCookieName);
          authService.ongoingRefresh$ = http.post(
            `${environment.authServiceUrl}/api/auth/refresh`,
            {},
            { withCredentials: true, headers: csrfHeader ? { 'x-csrf-token': csrfHeader } : {} },
          ).pipe(
            finalize(() => { authService.ongoingRefresh$ = null; }),
            shareReplay(1),
          );
        }
        return authService.ongoingRefresh$.pipe(
          catchError(() => {
            authService.clearSession();
            if (!skipRedirect) authService.redirectToLogin();
            return throwError(() => error);
          }),
          switchMap(() => next(withCredentialsAndCsrf(req))),
        );
      }
      return throwError(() => error);
    }),
  );
};
