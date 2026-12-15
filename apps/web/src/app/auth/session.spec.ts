// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { SESSION_STORAGE_KEY, Session, SessionService } from './session';

const user = { id: 'u1', email: 'ana@example.com', displayName: 'Ana' };

function storeSession(session: Partial<Session> | string) {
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

  afterEach(() => vi.useRealTimers());

  it('logs in, loads the profile with the new token and saves the session', async () => {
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
    expect(profileRequest.request.headers.get('Authorization')).toBe('Bearer token-1');
    profileRequest.flush(user);
    await login;

    expect(service.token()).toBe('token-1');
    expect(service.user()).toEqual(user);
    expect(JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY)!).user).toEqual(user);
    http.verify();
  });

  it('restores a saved session that has not expired', () => {
    storeSession({ accessToken: 'saved', expiresAt: Date.now() + 60_000, user });
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(true);
    expect(service.user()?.displayName).toBe('Ana');
  });

  it.each([
    ['an expired session', { accessToken: 'old', expiresAt: Date.now() - 1, user }],
    ['a session without a user', { accessToken: 'x', expiresAt: Date.now() + 60_000 }],
    ['invalid JSON', '{not json'],
  ])('discards %s', (_name, saved) => {
    storeSession(saved);
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('forgets the session once the token expires', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    storeSession({ accessToken: 'saved', expiresAt: 1_060_000, user });
    const service = TestBed.inject(SessionService);
    expect(service.isAuthenticated()).toBe(true);

    vi.setSystemTime(1_060_000);
    expect(service.token()).toBeNull();
    expect(service.user()).toBeNull();
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });

  it('logs out', () => {
    storeSession({ accessToken: 'saved', expiresAt: Date.now() + 60_000, user });
    const service = TestBed.inject(SessionService);
    service.logout();
    expect(service.isAuthenticated()).toBe(false);
    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
  });
});
