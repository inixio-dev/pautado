// SPDX-License-Identifier: AGPL-3.0-only
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { authGuard, guestGuard } from './guards';
import { SESSION_STORAGE_KEY } from './session';

function signIn() {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      accessToken: 'token-1',
      expiresAt: Date.now() + 60_000,
      user: { id: 'u1', email: 'ana@example.com', displayName: 'Ana' },
    }),
  );
}

describe('auth', () => {
  let http: HttpClient;
  let backend: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
  });

  function start() {
    http = TestBed.inject(HttpClient);
    backend = TestBed.inject(HttpTestingController);
  }

  afterEach(() => backend?.verify());

  describe('interceptor', () => {
    it('sends the token to the API', () => {
      signIn();
      start();
      void firstValueFrom(http.get('/api/projects'));
      const request = backend.expectOne('/api/projects');
      expect(request.request.headers.get('Authorization')).toBe('Bearer token-1');
      request.flush([]);
    });

    it('does not send the token anywhere else', () => {
      signIn();
      start();
      void firstValueFrom(http.get('https://example.com/api/projects'));
      const request = backend.expectOne('https://example.com/api/projects');
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush([]);
    });

    it('keeps an Authorization header that was set on purpose', () => {
      signIn();
      start();
      void firstValueFrom(http.get('/api/auth/me', { headers: { Authorization: 'Bearer other' } }));
      const request = backend.expectOne('/api/auth/me');
      expect(request.request.headers.get('Authorization')).toBe('Bearer other');
      request.flush({});
    });

    it('sends nothing without a session', () => {
      start();
      void firstValueFrom(http.get('/api/health'));
      const request = backend.expectOne('/api/health');
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({});
    });

    it('logs out and goes to the sign-in page when the API rejects the token', async () => {
      signIn();
      start();
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      const result = firstValueFrom(http.get('/api/projects'));
      backend.expectOne('/api/projects').flush(null, { status: 401, statusText: 'Unauthorized' });

      await expect(result).rejects.toMatchObject({ status: 401 });
      expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/' } });
    });

    it('leaves the session alone on other errors', async () => {
      signIn();
      start();
      const result = firstValueFrom(http.get('/api/projects/x'));
      backend.expectOne('/api/projects/x').flush(null, { status: 404, statusText: 'Not Found' });
      await expect(result).rejects.toMatchObject({ status: 404 });
      expect(localStorage.getItem(SESSION_STORAGE_KEY)).not.toBeNull();
    });
  });

  describe('guards', () => {
    const run = (guard: typeof authGuard, url: string) =>
      TestBed.runInInjectionContext(() => guard({} as never, { url } as never));
    const serialize = (result: unknown) =>
      result instanceof UrlTree ? TestBed.inject(Router).serializeUrl(result) : result;

    it('lets signed-in users in and keeps guests out of the sign-in page', () => {
      signIn();
      expect(run(authGuard, '/projects/1')).toBe(true);
      expect(serialize(run(guestGuard, '/login'))).toBe('/');
    });

    it('sends guests to the sign-in page and remembers where they were going', () => {
      expect(serialize(run(authGuard, '/projects/1'))).toBe('/login?returnUrl=%2Fprojects%2F1');
      expect(serialize(run(authGuard, '/'))).toBe('/login');
      expect(run(guestGuard, '/login')).toBe(true);
    });
  });
});
