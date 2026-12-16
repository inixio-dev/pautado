// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { signal, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { ForgotPassword } from '../auth/forgot-password/forgot-password';
import { ResetPassword } from '../auth/reset-password/reset-password';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { InstanceService } from '../core/instance';
import { ReportPage } from '../report/report-page';
import { AccountPage } from './account-page';

const user = { id: 'u1', email: 'ana@example.com', displayName: 'Ana' };

function setup<T>(component: Type<T>, overrides: { query?: Record<string, string> } = {}) {
  const api = {
    requestPasswordReset: vi.fn(() => Promise.resolve()),
    updateProfile: vi.fn((name: string) => Promise.resolve({ ...user, displayName: name })),
    revokeSessions: vi.fn(() => Promise.resolve()),
    exportPersonalData: vi.fn(() =>
      Promise.resolve({
        blob: new Blob(['{}']),
        filename: 'pautado-personal-data-2026-12-16.json',
      }),
    ),
    deleteAccount: vi.fn(() => Promise.resolve()),
    report: vi.fn(() => Promise.resolve({ id: 'r123' })),
  };
  const session = {
    user: signal<typeof user | null>(user),
    resetPassword: vi.fn(() => Promise.resolve()),
    changePassword: vi.fn(() => Promise.resolve()),
    updateUser: vi.fn(),
    forget: vi.fn(),
  };
  const instance = {
    info: { hasValue: () => true },
    passwordReset: signal(true),
  };
  TestBed.configureTestingModule({
    imports: [component],
    providers: [
      provideRouter([]),
      { provide: ApiService, useValue: api },
      { provide: SessionService, useValue: session },
      { provide: InstanceService, useValue: instance },
      {
        provide: ActivatedRoute,
        useValue: { snapshot: { queryParamMap: convertToParamMap(overrides.query ?? {}) } },
      },
    ],
  });
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  const fixture = TestBed.createComponent(component);
  const element = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  };
  const type = (selector: string, value: string) => {
    const input = element.querySelector<HTMLInputElement | HTMLTextAreaElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async (index = 0) => {
    element.querySelectorAll('form')[index].dispatchEvent(new Event('submit'));
    await settle();
  };
  const click = async (label: string) => {
    [...element.querySelectorAll('button')].find((b) => b.textContent?.includes(label))!.click();
    await settle();
  };
  return { api, session, instance, navigate, fixture, element, settle, type, submit, click };
}

const conflict = (body: object) =>
  new HttpErrorResponse({ status: 409, error: body, statusText: 'Conflict' });

describe('ForgotPassword', () => {
  it('asks for a link in the current language and says it is on its way', async () => {
    const { api, element, settle, type, submit } = setup(ForgotPassword);
    await settle();
    type('#email', ' ana@example.com ');
    await submit();
    expect(api.requestPasswordReset).toHaveBeenCalledWith('ana@example.com', 'en');
    expect(element.textContent).toContain('If an account uses ana@example.com');
  });

  it('explains when the server cannot send emails', async () => {
    const { instance, element, fixture, settle } = setup(ForgotPassword);
    instance.passwordReset.set(false);
    fixture.detectChanges();
    await settle();
    expect(element.textContent).toContain('This server cannot send emails');
    expect(element.querySelector('form')).toBeNull();
  });
});

describe('ResetPassword', () => {
  it('sets the new password with the token from the link', async () => {
    const { session, navigate, fixture, type, submit, settle } = setup(ResetPassword);
    fixture.componentRef.setInput('token', 'T'.repeat(32));
    await settle();
    type('#password', 'a-long-new-password');
    type('#repeat', 'a-long-new-password');
    await submit();
    expect(session.resetPassword).toHaveBeenCalledWith('T'.repeat(32), 'a-long-new-password');
    expect(navigate).toHaveBeenCalledWith('/');
  });

  it('checks the two passwords match and are long enough', async () => {
    const { session, element, type, submit, settle } = setup(ResetPassword);
    await settle();
    type('#password', 'short');
    type('#repeat', 'different');
    await submit();
    expect(session.resetPassword).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Use at least 10 characters.');
    expect(element.textContent).toContain('The passwords do not match.');
  });

  it('says when the link has expired', async () => {
    const { session, element, type, submit, settle } = setup(ResetPassword);
    session.resetPassword.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 404,
        error: { message: 'This password reset link is not valid or has expired' },
      }),
    );
    await settle();
    type('#password', 'a-long-new-password');
    type('#repeat', 'a-long-new-password');
    await submit();
    expect(element.textContent).toContain('This link is not valid or has expired');
  });
});

describe('AccountPage', () => {
  it('saves a new name', async () => {
    const { api, session, type, submit, settle } = setup(AccountPage);
    await settle();
    type('#display-name', 'Ana García');
    await submit(0);
    expect(api.updateProfile).toHaveBeenCalledWith('Ana García');
    expect(session.updateUser).toHaveBeenCalledWith({ ...user, displayName: 'Ana García' });
  });

  it('changes the password', async () => {
    const { session, type, submit, settle } = setup(AccountPage);
    await settle();
    type('#current-password', 'old-password');
    type('#new-password', 'a-long-new-password');
    type('#repeat-password', 'a-long-new-password');
    await submit(1);
    expect(session.changePassword).toHaveBeenCalledWith('old-password', 'a-long-new-password');
  });

  it('signs out everywhere', async () => {
    const { api, session, navigate, click, settle } = setup(AccountPage);
    await settle();
    await click('Sign out everywhere');
    expect(api.revokeSessions).toHaveBeenCalled();
    expect(session.forget).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('downloads a copy of the personal data', async () => {
    const { api, click, settle } = setup(AccountPage);
    const saved = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:data');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    await settle();
    await click('Download my data');
    expect(api.exportPersonalData).toHaveBeenCalled();
    const link = saved.mock.contexts[0] as HTMLAnchorElement;
    expect(link.download).toBe('pautado-personal-data-2026-12-16.json');
    vi.restoreAllMocks();
  });

  it('deletes the account after asking for the password', async () => {
    const { api, session, navigate, type, click, submit, settle } = setup(AccountPage);
    await settle();
    await click('Delete account');
    type('#delete-password', 'my-password');
    await submit(2);
    expect(api.deleteAccount).toHaveBeenCalledWith('my-password');
    expect(session.forget).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/login');
  });

  it('lists the projects that need another owner first', async () => {
    const { api, session, element, type, click, submit, settle } = setup(AccountPage);
    api.deleteAccount.mockRejectedValueOnce(
      conflict({ message: 'Make someone else an owner', projects: [{ id: 'p1', name: 'Series' }] }),
    );
    await settle();
    await click('Delete account');
    type('#delete-password', 'my-password');
    await submit(2);
    expect(session.forget).not.toHaveBeenCalled();
    expect(element.textContent).toContain('You are the only owner of these projects');
    const link = element.querySelector<HTMLAnchorElement>('a[href="/projects/p1/members"]');
    expect(link?.textContent).toContain('Series');
  });
});

describe('ReportPage', () => {
  it('sends a report with the page it came from and gives a reference', async () => {
    const { api, element, type, submit, settle } = setup(ReportPage, {
      query: { url: 'https://pautado.app/projects/p1' },
    });
    await settle();
    expect(element.querySelector<HTMLInputElement>('#location')!.value).toBe(
      'https://pautado.app/projects/p1',
    );
    type('#details', 'This copies our translation word for word.');
    await submit();
    expect(api.report).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Confirm that the report is accurate.');

    element.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await submit();
    expect(api.report).toHaveBeenCalledWith({
      reason: 'copyright',
      location: 'https://pautado.app/projects/p1',
      details: 'This copies our translation word for word.',
      reporterName: 'Ana',
      reporterEmail: 'ana@example.com',
    });
    expect(element.textContent).toContain('Its reference is r123');
  });
});
