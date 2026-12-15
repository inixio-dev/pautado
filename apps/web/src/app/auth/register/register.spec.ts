// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ApiService } from '../../core/api';
import { SessionService } from '../session';
import { Register, registerErrorMessage } from './register';

describe('Register', () => {
  const register = vi.fn();
  const login = vi.fn();

  async function render() {
    TestBed.configureTestingModule({
      imports: [Register],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: { register } },
        { provide: SessionService, useValue: { login } },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    const fixture = TestBed.createComponent(Register);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    const fill = (selector: string, value: string) => {
      const input = element.querySelector<HTMLInputElement>(selector)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    const submit = async () => {
      element.querySelector('form')!.dispatchEvent(new Event('submit'));
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    };
    const setInvite = (token: string) => {
      fixture.componentRef.setInput('invite', token);
      fixture.detectChanges();
    };
    return { element, fill, submit, navigate, setInvite };
  }

  beforeEach(() => {
    register.mockReset();
    login.mockReset();
  });

  it('checks the fields before calling the API', async () => {
    const { element, fill, submit } = await render();
    fill('#register-password', 'short');
    await submit();
    expect(register).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Enter the name your team will see.');
    expect(element.textContent).toContain('Use at least 10 characters.');
  });

  it('creates the account, signs in and opens the projects', async () => {
    register.mockResolvedValue({});
    login.mockResolvedValue(undefined);
    const { fill, submit, navigate } = await render();
    fill('#display-name', ' Bea ');
    fill('#register-email', 'bea@example.com');
    fill('#register-password', 'a long password');
    await submit();
    expect(register).toHaveBeenCalledWith({
      displayName: 'Bea',
      email: 'bea@example.com',
      password: 'a long password',
    });
    expect(login).toHaveBeenCalledWith('bea@example.com', 'a long password');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('joins the project of the invitation', async () => {
    register.mockResolvedValue({ projectId: 'p9' });
    login.mockResolvedValue(undefined);
    const { element, fill, submit, navigate, setInvite } = await render();
    setInvite('tok-123');
    expect(element.textContent).toContain('join the project you were invited to');
    expect(element.querySelector('a[href^="/login"]')?.getAttribute('href')).toBe(
      '/login?returnUrl=%2Finvite%2Ftok-123',
    );
    fill('#display-name', 'Bea');
    fill('#register-email', 'bea@example.com');
    fill('#register-password', 'a long password');
    await submit();
    expect(register).toHaveBeenCalledWith(expect.objectContaining({ inviteToken: 'tok-123' }));
    expect(navigate).toHaveBeenCalledWith('/projects/p9');
  });

  it('explains when the server does not accept new accounts', async () => {
    register.mockRejectedValue(new HttpErrorResponse({ status: 403 }));
    const { element, fill, submit } = await render();
    fill('#display-name', 'Bea');
    fill('#register-email', 'bea@example.com');
    fill('#register-password', 'a long password');
    await submit();
    expect(element.querySelector('p[role="alert"]')?.textContent).toContain(
      'does not accept new accounts',
    );
    expect(login).not.toHaveBeenCalled();
  });

  it.each([
    [429, 'Too many attempts'],
    [409, 'That email is already registered'],
  ])('describes a %i error', (status, message) => {
    expect(
      registerErrorMessage(
        new HttpErrorResponse({ status, error: { message: 'That email is already registered' } }),
      ),
    ).toContain(message);
  });
});
