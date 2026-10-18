import { ApplicationConfig, provideZoneChangeDetection, isDevMode, provideAppInitializer, inject } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideServiceWorker } from '@angular/service-worker';
import { TranslateLoader, TranslationObject, provideTranslateService } from '@ngx-translate/core';
import { Observable, lastValueFrom, of } from 'rxjs';
import { authInterceptor } from './auth/auth.interceptor';
import { httpErrorInterceptor } from './auth/http-error.interceptor';
import { AuthService } from './auth/auth.service';

import { routes } from './app.routes';
import en from '../assets/i18n/en.json';
import fr from '../assets/i18n/fr.json';

const TRANSLATIONS: Record<string, object> = { en, fr };

class StaticLoader implements TranslateLoader {
  getTranslation(lang: string): Observable<TranslationObject> {
    return of((TRANSLATIONS[lang] ?? TRANSLATIONS['en']) as TranslationObject);
  }
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withInMemoryScrolling({ scrollPositionRestoration: 'top' })),
    provideHttpClient(withInterceptors([httpErrorInterceptor, authInterceptor])),
    provideAppInitializer(() => {
      const authService = inject(AuthService);
      return lastValueFrom(authService.checkSession());
    }),
    provideTranslateService({
      fallbackLang: 'fr',
      loader: { provide: TranslateLoader, useClass: StaticLoader },
    }),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      registrationStrategy: 'registerWhenStable:30000',
    }),
  ],
};
