// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { API, SessionService } from './session';

export const CSRF_HEADER = 'x-csrf-protection';
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
const SESSION_ROUTES = [`${API}/auth/login`, `${API}/auth/register`, `${API}/auth/logout`];

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  if (!request.url.startsWith(`${API}/`)) {
    return next(request);
  }
  const session = inject(SessionService);
  const router = inject(Router);
  const sent = SAFE_METHODS.includes(request.method)
    ? request
    : request.clone({ setHeaders: { [CSRF_HEADER]: '1' } });

  return next(sent).pipe(
    catchError((error: unknown) => {
      if (
        error instanceof HttpErrorResponse &&
        error.status === 401 &&
        !SESSION_ROUTES.includes(request.url) &&
        session.user() !== null
      ) {
        session.forget();
        void router.navigate(['/login'], { queryParams: { returnUrl: router.url } });
      }
      return throwError(() => error);
    }),
  );
};
