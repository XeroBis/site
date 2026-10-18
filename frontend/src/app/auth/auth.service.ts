import { Injectable, PLATFORM_ID, Signal, computed, inject, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient, HttpContext, HttpContextToken } from '@angular/common/http';
import { Observable, catchError, map, of, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { LoginOut } from '../core/models';

/** `?redirect=` back to auth-service's login page for the current URL. */
function loginRedirectUrl(): string {
  const target = window.location.href;
  return `${environment.authServiceUrl}/login?redirect=${encodeURIComponent(target)}`;
}

/** Set on requests where a 401 is an expected "not logged in" outcome (e.g.
 * the app-wide session check that runs on every page, including public
 * ones) so `authInterceptor` doesn't hard-redirect the whole app to login. */
export const SKIP_AUTH_REDIRECT = new HttpContextToken<boolean>(() => false);

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly PSEUDO_KEY = 'auth_pseudo';
  private readonly USER_ID_KEY = 'auth_user_id';
  private readonly IS_ADMIN_KEY = 'auth_is_admin';
  private readonly LANGUAGE_KEY = 'auth_language';
  private readonly BASE = environment.apiUrl;
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  private readonly _pseudo = signal<string | null>(
    this.isBrowser ? localStorage.getItem(this.PSEUDO_KEY) : null
  );
  private readonly _userId = signal<number | null>(
    this.isBrowser && localStorage.getItem(this.USER_ID_KEY) !== null
      ? Number(localStorage.getItem(this.USER_ID_KEY))
      : null
  );
  private readonly _isAdminFlag = signal<boolean>(
    this.isBrowser && localStorage.getItem(this.IS_ADMIN_KEY) === 'true'
  );
  private readonly _language = signal<string | null>(
    this.isBrowser ? localStorage.getItem(this.LANGUAGE_KEY) : null
  );

  readonly pseudo: Signal<string | null> = this._pseudo.asReadonly();
  readonly userId: Signal<number | null> = this._userId.asReadonly();
  readonly language: Signal<string | null> = this._language.asReadonly();
  readonly loggedIn = computed(() => this._pseudo() !== null);
  readonly isAdmin = computed(() => this.loggedIn() && this._isAdminFlag());

  // Owned here so a logout or failed refresh can kill it before another 401 attaches.
  ongoingRefresh$: Observable<unknown> | null = null;

  constructor(private http: HttpClient) {}

  private setSession(user: LoginOut): void {
    this._pseudo.set(user.pseudo ?? '');
    this._userId.set(user.id);
    this._isAdminFlag.set(user.is_admin);
    this._language.set(user.language);
    if (this.isBrowser) {
      localStorage.setItem(this.PSEUDO_KEY, user.pseudo ?? '');
      localStorage.setItem(this.USER_ID_KEY, String(user.id));
      localStorage.setItem(this.IS_ADMIN_KEY, String(user.is_admin));
      if (user.language) {
        localStorage.setItem(this.LANGUAGE_KEY, user.language);
      } else {
        localStorage.removeItem(this.LANGUAGE_KEY);
      }
    }
  }

  clearSession(): void {
    this.ongoingRefresh$ = null;
    this._pseudo.set(null);
    this._userId.set(null);
    this._isAdminFlag.set(false);
    this._language.set(null);
    if (this.isBrowser) {
      localStorage.removeItem(this.PSEUDO_KEY);
      localStorage.removeItem(this.USER_ID_KEY);
      localStorage.removeItem(this.IS_ADMIN_KEY);
      localStorage.removeItem(this.LANGUAGE_KEY);
    }
  }

  /** Writes the chosen language back to auth-service (the canonical store) —
   * this app only mirrors it locally, same as `pseudo`. Only meaningful for
   * logged-in users; anonymous visitors just get a local-only toggle (see
   * AppComponent.toggleLang). */
  updateLanguage(language: string): Observable<unknown> {
    const csrfToken = this.readCookie(environment.csrfCookieName);
    this._language.set(language);
    if (this.isBrowser) {
      localStorage.setItem(this.LANGUAGE_KEY, language);
    }
    return this.http.patch(
      `${environment.authServiceUrl}/api/auth/me/language`,
      { language },
      {
        withCredentials: true,
        headers: csrfToken ? { 'x-csrf-token': csrfToken } : {},
      }
    );
  }

  private readCookie(name: string): string | null {
    if (!this.isBrowser) return null;
    const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
    return match ? decodeURIComponent(match[1]) : null;
  }

  /** Confirms the session is live and (re)populates pseudo/userId/isAdmin from
   * this app's own /users/me — auth-service's login knows nothing about
   * those app-specific fields. Used by the route guards. */
  checkSession(): Observable<boolean> {
    return this.http.get<LoginOut>(`${this.BASE}/users/me`, {
      withCredentials: true,
      context: new HttpContext().set(SKIP_AUTH_REDIRECT, true),
    }).pipe(
      tap((user) => this.setSession(user)),
      map(() => true),
      catchError(() => {
        this.clearSession();
        return of(false);
      }),
    );
  }

  redirectToLogin(): void {
    if (this.isBrowser) window.location.href = loginRedirectUrl();
  }
}
