// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SESSION_STORAGE_KEY, SessionService } from './session';

const user = { id: 'u1', email: 'ana@example.com', displayName: 'Ana' };

function storeSession(session: object | string) {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    typeof session === 'string' ? session : JSON.stringify(session),
  );
}

describe('SessionService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    TestBed.inject(HttpTestingController).verify();
  });

  it('logs in, loads the profile and keeps no token in the browser', async () => {
    const service = TestBed.inject(SessionService);
    const http = TestBed.inject(HttpTestingController);

    const login = service.login('ana@example.com', 'correct horse');
    const tokenRequest = http.expectOne('/api/auth/login');
    expect(tokenRequest.request.body).toEqual({
      email: 'ana@example.com',
      password: 'correct horse',
    });
    tokenRequest.flush({ accessToken: 'token-1', expiresIn: 60 });
    await Promise.resolve();

    const profileRequest = http.expectOne('/api/auth/me');
    expect(profileRequest.request.headers.has('Authorization')).toBe(false);
    profileRequest.flush(user);
    await login;

    expect(service.isAuthenticated()).toBe(true);
    expect(service.user()).toEqual(user);
    const saved = localStorage.getItem(SESSION_STORAGE_KEY)!;
    expect(JSON.parse(saved).user).toEqual(user);
    expect(saved).not.toContain('token-1');
  });

  it('restores a saved session that has not expired', () => {
    storeSession({ expiresAt: Date.now() + 60_000, user });
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.user()?.displayName).toBe('Ana');
  });

  it.each([
    ['an expired session', { expiresAt: Date.now() - 1, user }],
    ['a session without a user', { expiresAt: Date.now() + 60_000 }],
    ['a session from before cookies', { accessToken: 'x', expiresAt: Date.now() + 60_000, user }],
    ['invalid JSON', '{not json'],
  ])('discards %s', (_name, saved) => {
    storeSession(saved);
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('forgets the session once it expires', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    storeSession({ expiresAt: 1_060_000, user });
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(true);

    vi.setSystemTime(1_060_000);
    expect(service.isAuthenticated()).toBe(false);
    expect(service.user()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('refreshes the profile from the server', async () => {
    storeSession({ expiresAt: Date.now() + 60_000, user });
    const service = TestBed.inject(SessionService);
    const refresh = service.refresh();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/auth/me')
      .flush({ ...user, displayName: 'Ana B.' });
    await refresh;
    expect(service.user()?.displayName).toBe('Ana B.');
  });

  it('does not ask the server without a session', async () => {
    await TestBed.inject(SessionService).refresh();
  });

  it('logs out on the server and in the browser', () => {
    storeSession({ expiresAt: Date.now() + 60_000, user });
    const service = TestBed.inject(SessionService);
    service.logout();
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'POST', url: '/api/auth/logout' })
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
