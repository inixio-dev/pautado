// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { SessionService } from '../session';
import { Login, loginErrorMessage, safeReturnUrl } from './login';

describe('Login', () => {
  const login = vi.fn<(email: string, password: string) => Promise<void>>();
  let navigate: ReturnType<typeof vi.spyOn>;

  async function render(returnUrl: string | null = null) {
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideRouter([]),
        { provide: SessionService, useValue: { login } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(returnUrl ? { returnUrl } : {}) },
          },
        },
      ],
    });
    navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Login);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const type = (selector: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = async () => {
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    return { element, type, submit };
  }

  beforeEach(() => {
    login.mockReset();
  });

  it('asks for the missing fields instead of calling the API', async () => {
    const { element, submit } = await render();
    await submit();
    expect(login).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Enter your email.');
    expect(element.textContent).toContain('Enter your password.');
  });

  it('rejects a malformed email', async () => {
    const { element, type, submit } = await render();
    type('#email', 'not-an-email');
    type('#password', 'secret');
    await submit();
    expect(login).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Enter a valid email address.');
  });

  it('signs in and goes to the page the user asked for', async () => {
    login.mockResolvedValue();
    const { type, submit } = await render('/projects/1');
    type('#email', ' ana@example.com ');
    type('#password', 'correct horse');
    await submit();
    expect(login).toHaveBeenCalledWith('ana@example.com', 'correct horse');
    expect(navigate).toHaveBeenCalledWith('/projects/1');
  });

  it('shows why signing in failed and clears the password', async () => {
    login.mockRejectedValue(new HttpErrorResponse({ status: 401 }));
    const { element, type, submit } = await render();
    type('#email', 'ana@example.com');
    type('#password', 'wrong');
    await submit();
    expect(element.querySelector('p[role="alert"]')?.textContent).toContain(
      'Wrong email or password.',
    );
    expect(element.querySelector<HTMLInputElement>('#password')!.value).toBe('');
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe('safeReturnUrl', () => {
  it.each([
    [null, '/'],
    ['', '/'],
    ['/projects/1?tab=cues', '/projects/1?tab=cues'],
    ['https://evil.example', '/'],
    ['//evil.example', '/'],
    ['/\\evil.example', '/'],
  ])('%s → %s', (input, expected) => {
    expect(safeReturnUrl(input)).toBe(expected);
  });
});

describe('loginErrorMessage', () => {
  it.each([
    [401, 'Wrong email or password.'],
    [429, 'Too many attempts. Wait a minute and try again.'],
    [0, "Can't reach the server. Check your connection and try again."],
    [503, "Can't reach the server. Check your connection and try again."],
    [400, 'Something went wrong. Try again.'],
  ])('%i', (status, message) => {
    expect(loginErrorMessage(new HttpErrorResponse({ status }))).toBe(message);
  });

  it('handles errors that are not HTTP errors', () => {
    expect(loginErrorMessage(new Error('boom'))).toBe('Something went wrong. Try again.');
  });
});
