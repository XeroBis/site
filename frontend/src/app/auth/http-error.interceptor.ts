import { HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { isDevMode } from '@angular/core';
import { catchError, throwError } from 'rxjs';

export const httpErrorInterceptor: HttpInterceptorFn = (req, next) => {
  return next(req).pipe(
    catchError((error: HttpErrorResponse) => {
      if (error.status >= 500) {
        console.error(`[HTTP ${error.status}] ${req.method} ${req.url}`, error.message);
      } else if (isDevMode() && error.status >= 400) {
        console.error(`[HTTP ${error.status}] ${req.method} ${req.url}`, error.error ?? error.message);
      }
      return throwError(() => error);
    }),
  );
};
