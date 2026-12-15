// SPDX-License-Identifier: AGPL-3.0-only
import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { SessionService } from './session';

export const authGuard: CanActivateFn = (_route, state) =>
  inject(SessionService).isAuthenticated() ||
  inject(Router).createUrlTree(['/login'], {
    queryParams: state.url === '/' ? {} : { returnUrl: state.url },
  });

export const isGuest: CanMatchFn = () => !inject(SessionService).isAuthenticated();

export const guestGuard: CanActivateFn = () =>
  !inject(SessionService).isAuthenticated() || inject(Router).createUrlTree(['/']);
