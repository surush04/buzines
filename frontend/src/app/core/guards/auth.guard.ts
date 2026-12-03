import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from '../services/auth.service';
import { CompanyContextService } from '../services/company-context.service';

function clearStaleSession(router: Router) {
  localStorage.removeItem('access_token');
  localStorage.removeItem('refresh_token');
  localStorage.removeItem('user');
  router.navigate(['/auth/login']);
}

export const authGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.isAuthenticated() && auth.getToken()) return true;
  clearStaleSession(router);
  return false;
};

export const employeeGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (!auth.isAuthenticated() || !auth.getToken()) {
    clearStaleSession(router);
    return false;
  }
  if (auth.user()?.role === 'EMPLOYEE') return true;
  router.navigate(['/commands']);
  return false;
};

export const adminGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  if (auth.user()?.role === 'EMPLOYEE') {
    router.navigate(['/work']);
    return false;
  }
  return true;
};

export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const companyContext = inject(CompanyContextService);

  if (!auth.isAuthenticated() || !auth.getToken()) return true;
  if (auth.user()?.role === 'EMPLOYEE') return router.createUrlTree(['/work']);

  return companyContext.home().pipe(
    map((path) => router.createUrlTree([path])),
    catchError(() => {
      companyContext.clear();
      clearStaleSession(router);
      return of(false);
    }),
  );
};

/** The panel needs a company; until there is one the owner works in the AI Assistant. */
export const companyGuard: CanActivateFn = () => {
  const companyContext = inject(CompanyContextService);
  const router = inject(Router);
  if (companyContext.companyId() && companyContext.onboardingDone()) return true;
  return companyContext.home().pipe(
    map((path) => (path === '/commands' ? true : router.createUrlTree([path]))),
    catchError(() => {
      companyContext.clear();
      clearStaleSession(router);
      return of(false);
    }),
  );
};
