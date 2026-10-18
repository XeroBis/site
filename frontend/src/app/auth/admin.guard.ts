import { inject } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { map } from 'rxjs';
import { AuthService } from './auth.service';

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.checkSession().pipe(
    map((ok) => {
      if (ok && auth.isAdmin()) return true;
      auth.redirectToLogin();
      return false;
    }),
  );
};
