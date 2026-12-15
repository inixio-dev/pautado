// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import { SESSION_STORAGE_KEY } from '../auth/session';
import { ApiService } from '../core/api';
import type { Invitation, Project } from '../core/models';
import { ProjectContext } from '../projects/project-context';
import { ProjectInvitations, invitationLink, usesLabel } from '../projects/project-invitations';
import { InvitePage } from './invite-page';

const project: Project = {
  id: 'p1',
  name: 'Doctor Who',
  qcRules: DEFAULT_QC_RULES,
  members: [{ userId: 'me', displayName: 'Me', email: 'me@example.com', role: 'owner' }],
};

const invitation: Invitation = {
  id: 'i1',
  projectId: 'p1',
  role: 'reviewer',
  createdBy: { userId: 'me', name: 'Me' },
  expiresAt: '2026-03-05T14:30:00Z',
  maxUses: 5,
  uses: 2,
};

function signIn() {
  localStorage.setItem(
    SESSION_STORAGE_KEY,
    JSON.stringify({
      expiresAt: Date.now() + 60_000,
      user: { id: 'me', email: 'me@example.com', displayName: 'Me' },
    }),
  );
}

async function settle(fixture: ComponentFixture<unknown>) {
  for (let i = 0; i < 2; i++) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }
}

const button = (root: ParentNode, text: string) =>
  [...root.querySelectorAll<HTMLElement>('button, a')].find(
    (element) => element.textContent?.trim() === text,
  );

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('invitation helpers', () => {
  it('builds the link from the page origin', () => {
    expect(invitationLink('https://pautado.example', 'abc')).toBe(
      'https://pautado.example/invite/abc',
    );
  });

  it('describes how much a link was used', () => {
    expect(usesLabel({ uses: 2, maxUses: 5 })).toBe('Used 2 of 5');
    expect(usesLabel({ uses: 3, maxUses: null })).toBe('Used 3 times, no limit');
  });
});

describe('ProjectInvitations', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render() {
    signIn();
    TestBed.configureTestingModule({
      imports: [ProjectInvitations],
      providers: [provideRouter([]), ProjectContext, { provide: ApiService, useValue: api }],
    });
    TestBed.inject(ProjectContext).project.set(project);
    const fixture = TestBed.createComponent(ProjectInvitations);
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  beforeEach(() => {
    api = {
      invitations: vi.fn().mockResolvedValue([invitation]),
      createInvitation: vi
        .fn()
        .mockResolvedValue({ ...invitation, id: 'i2', role: 'translator', token: 'tok-123' }),
      revokeInvitation: vi.fn().mockResolvedValue(undefined),
    };
  });

  it('lists the active links', async () => {
    const { element } = await render();
    expect(api['invitations']).toHaveBeenCalledWith('p1');
    expect(element.textContent).toContain('Reviewer');
    expect(element.textContent).toContain('Used 2 of 5');
    expect(element.textContent).toContain('by Me');
  });

  it('creates a link and shows it once', async () => {
    const { fixture, element } = await render();
    const [, expiry, uses] = element.querySelectorAll('select');
    expiry.value = expiry.options[2].value;
    expiry.dispatchEvent(new Event('change'));
    uses.value = uses.options[3].value;
    uses.dispatchEvent(new Event('change'));
    button(element, 'Create link')!.click();
    await settle(fixture);

    expect(api['createInvitation']).toHaveBeenCalledWith('p1', {
      role: 'translator',
      expiresInDays: 30,
    });
    const link = element.querySelector<HTMLInputElement>('input[readonly]')!;
    expect(link.value).toBe(`${location.origin}/invite/tok-123`);
    expect(element.querySelectorAll('li')).toHaveLength(2);
  });

  it('limits the number of people when asked', async () => {
    const { fixture, element } = await render();
    button(element, 'Create link')!.click();
    await settle(fixture);
    expect(api['createInvitation']).toHaveBeenCalledWith('p1', {
      role: 'translator',
      expiresInDays: 7,
      maxUses: 1,
    });
  });

  it('copies the link', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { fixture, element } = await render();
    button(element, 'Create link')!.click();
    await settle(fixture);
    button(element, 'Copy')!.click();
    await settle(fixture);
    expect(writeText).toHaveBeenCalledWith(`${location.origin}/invite/tok-123`);
  });

  it('revokes a link', async () => {
    const { fixture, element } = await render();
    button(element, 'Revoke')!.click();
    await settle(fixture);
    expect(api['revokeInvitation']).toHaveBeenCalledWith('p1', 'i1');
    expect(element.querySelectorAll('li')).toHaveLength(0);
  });

  it('says why the links could not be loaded', async () => {
    api['invitations'].mockRejectedValue(
      new HttpErrorResponse({
        status: 403,
        error: { message: 'This needs the owner role in the project' },
      }),
    );
    const { element } = await render();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'This needs the Owner role.',
    );
  });
});

describe('InvitePage', () => {
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function render(signedIn: boolean) {
    if (signedIn) {
      signIn();
    }
    TestBed.configureTestingModule({
      imports: [InvitePage],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ApiService, useValue: api },
      ],
    });
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const fixture = TestBed.createComponent(InvitePage);
    fixture.componentRef.setInput('token', 'tok-123');
    await settle(fixture);
    return { fixture, element: fixture.nativeElement as HTMLElement, navigate };
  }

  beforeEach(() => {
    api = {
      invitation: vi.fn().mockResolvedValue({
        projectName: 'Doctor Who',
        role: 'translator',
        invitedBy: 'Ana',
        expiresAt: '2026-03-05T14:30:00Z',
      }),
      acceptInvitation: vi.fn().mockResolvedValue(project),
    };
  });

  it('shows the invitation and lets a signed-in user join', async () => {
    const { fixture, element, navigate } = await render(true);
    expect(api['invitation']).toHaveBeenCalledWith('tok-123');
    expect(element.querySelector('h1')?.textContent).toContain('Join Doctor Who');
    expect(element.textContent).toContain('Ana invited you');
    expect(element.textContent).toContain('Translator');

    button(element, 'Join as Me')!.click();
    await settle(fixture);
    expect(api['acceptInvitation']).toHaveBeenCalledWith('tok-123');
    expect(navigate).toHaveBeenCalledWith(['/projects', 'p1']);
  });

  it('offers guests to sign up or sign in and come back', async () => {
    const { element } = await render(false);
    const signUp = button(element, 'Create an account and join') as HTMLAnchorElement;
    const signInLink = button(element, 'I already have an account') as HTMLAnchorElement;
    expect(signUp.getAttribute('href')).toBe('/register?invite=tok-123');
    expect(signInLink.getAttribute('href')).toBe('/login?returnUrl=%2Finvite%2Ftok-123');
  });

  it('explains when the link no longer works', async () => {
    api['invitation'].mockRejectedValue(new HttpErrorResponse({ status: 404 }));
    const { element } = await render(false);
    expect(element.querySelector('h1')?.textContent).toContain('Invitation not available');
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Ask the project owner');
  });

  it('keeps the page when joining fails', async () => {
    api['acceptInvitation'].mockRejectedValue(new HttpErrorResponse({ status: 404, error: {} }));
    const { fixture, element, navigate } = await render(true);
    button(element, 'Join as Me')!.click();
    await settle(fixture);
    expect(navigate).not.toHaveBeenCalled();
    expect(button(element, 'Join as Me')).toBeDefined();
  });

  it('lets someone sign out to use another account', async () => {
    const { fixture, element } = await render(true);
    button(element, 'Not you? Sign out')!.click();
    await settle(fixture);
    TestBed.inject(HttpTestingController)
      .expectOne({ method: 'POST', url: '/api/auth/logout' })
      .flush(null, { status: 204, statusText: 'No Content' });
    expect(button(element, 'I already have an account')).toBeDefined();
  });
});
