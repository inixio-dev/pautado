// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { App } from './app';
import { InstanceService, REPOSITORY_URL } from './core/instance';
import { SESSION_STORAGE_KEY } from './auth/session';
import { THEME_STORAGE_KEY } from './theme';

describe('App', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(THEME_STORAGE_KEY, 'light');
    TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: InstanceService,
          useValue: {
            sourceCodeUrl: signal(REPOSITORY_URL),
            version: signal('0.1.0'),
            passwordReset: signal(false),
          },
        },
      ],
    });
  });

  it('shows the Pautado logo in the header', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const logo = (fixture.nativeElement as HTMLElement).querySelector(
      'header a[aria-label="Pautado"] img',
    );

    expect(logo?.getAttribute('src')).toBe('/assets/pautado-logo-transparent.png');
  });

  it('shows the licence notice with a link to the source code', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const footer = (fixture.nativeElement as HTMLElement).querySelector('footer')!;

    expect(footer.textContent).toContain('AGPL-3.0');
    expect(footer.querySelector('a')?.getAttribute('href')).toBe(REPOSITORY_URL);
    expect(footer.textContent).toContain('(v0.1.0)');
  });

  it('switches the theme from the header button', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const button = (fixture.nativeElement as HTMLElement).querySelector('header button')!;

    expect(button.getAttribute('aria-label')).toBe('Switch to dark theme');
    (button as HTMLButtonElement).click();
    await fixture.whenStable();

    expect(button.getAttribute('aria-label')).toBe('Switch to light theme');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('shows who is signed in and signs out', async () => {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        expiresAt: Date.now() + 60_000,
        user: { id: 'u1', email: 'ana@example.com', displayName: 'Ana' },
      }),
    );
    const fixture = TestBed.createComponent(App);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    await fixture.whenStable();
    const header = (fixture.nativeElement as HTMLElement).querySelector('header')!;
    expect(header.textContent).toContain('Ana');

    const signOut = [...header.querySelectorAll('button')].find((button) =>
      button.textContent?.includes('Sign out'),
    )!;
    signOut.click();
    await fixture.whenStable();

    expect(localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
    expect(header.textContent).not.toContain('Sign out');
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('hides the account controls when nobody is signed in', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    expect((fixture.nativeElement as HTMLElement).textContent).not.toContain('Sign out');
  });
});
