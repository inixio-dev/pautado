// SPDX-License-Identifier: AGPL-3.0-only
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../app.routes';
import { SESSION_STORAGE_KEY } from '../auth/session';
import { InstanceInfo } from '../core/models';
import { Landing } from './landing';
import { SubtitleDemo } from './subtitle-demo';

const instance: InstanceInfo = {
  publicUrl: null,
  operator: null,
  contactEmail: null,
  legalNotice: null,
  dataLocation: null,
  registrationOpen: false,
  passwordReset: false,
  version: '0.1.0',
  sourceCodeUrl: 'https://github.com/inixio-dev/pautado/tree/v0.1.0',
};

const providers = () => [provideRouter(routes), provideHttpClient(), provideHttpClientTesting()];
const text = (element: HTMLElement) => element.textContent!.replace(/\s+/g, ' ');
const button = (element: HTMLElement, name: string) =>
  [...element.querySelectorAll('button')].find((b) => b.textContent?.trim() === name);

describe('Landing', () => {
  afterEach(() => localStorage.clear());

  async function render(info: Partial<InstanceInfo>) {
    TestBed.configureTestingModule({ providers: providers() });
    const fixture = TestBed.createComponent(Landing);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/instance')
      .flush({ ...instance, ...info });
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the logo, the key points and the demo', async () => {
    const element = await render({});
    expect(element.querySelector('h1 img')?.getAttribute('alt')).toBe(
      'Pautado: collaborative subtitle translation for audiovisual translators',
    );
    expect(element.querySelectorAll('h3')).toHaveLength(6);
    expect(element.querySelector('#demo pau-subtitle-demo')).not.toBeNull();
    expect(
      element.querySelector('a[href="https://github.com/inixio-dev/pautado/tree/v0.1.0"]'),
    ).not.toBeNull();
  });

  it('describes the page for search engines in the interface language', async () => {
    await render({});
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
      'Translate subtitles as a team and in real time, with quality checks (CPS, CPL, overlaps) and review. Free software.',
    );
  });

  it('asks guests to sign in when the server only takes invitations', async () => {
    const element = await render({ registrationOpen: false });
    expect(element.querySelector('a[href="/register"]')).toBeNull();
    expect(element.querySelector('a[href="/login"]')).not.toBeNull();
    expect(text(element)).toContain('New accounts on this server come from invitation links');
  });

  it('offers to create an account when registration is open', async () => {
    const element = await render({ registrationOpen: true });
    expect(element.querySelector('a[href="/register"]')?.textContent?.trim()).toBe(
      'Create an account',
    );
    expect(text(element)).not.toContain('invitation links');
  });

  it('is the home page for guests, and signed-in users go to their projects', async () => {
    TestBed.configureTestingModule({ providers: providers() });
    const harness = await RouterTestingHarness.create();
    const landing = await harness.navigateByUrl('/', Landing);
    expect(landing).toBeInstanceOf(Landing);

    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        user: { id: 'u1', email: 'a@example.com', displayName: 'Ana' },
        expiresAt: Date.now() + 60_000,
      }),
    );
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: providers() });
    const signedIn = await RouterTestingHarness.create();
    await signedIn.navigateByUrl('/');
    expect(TestBed.inject(Router).url).toBe('/projects');
  });
});

describe('SubtitleDemo', () => {
  function render() {
    const fixture = TestBed.createComponent(SubtitleDemo);
    fixture.detectChanges();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('checks each subtitle as it is typed', async () => {
    const { fixture, element } = render();
    expect(text(element)).toContain('2 of 3 translated');
    expect(text(element)).toContain('60 characters in a line (max 42)');

    const third = element.querySelector<HTMLTextAreaElement>(
      'textarea[aria-label="Translation of subtitle 3"]',
    )!;
    third.value = '¡Espera! Llévate al menos la linterna, que ahí arriba no se ve nada de nada.';
    third.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(text(element)).toContain('3 of 3 translated');
    expect(text(element)).toContain('76 characters in a line (max 42)');
  });

  it('follows the review workflow and only lets work in progress be edited', async () => {
    const { fixture, element } = render();
    const textarea = () => element.querySelector('textarea')!;
    expect(textarea().readOnly).toBe(false);

    button(element, 'Send to review')!.click();
    await fixture.whenStable();
    expect(text(element)).toContain('In review');
    expect(textarea().readOnly).toBe(true);

    button(element, 'Approve')!.click();
    await fixture.whenStable();
    expect(text(element)).toContain('Approved');
    expect(button(element, 'Reopen review')).toBeDefined();

    button(element, 'Start again')!.click();
    await fixture.whenStable();
    expect(text(element)).toContain('In progress');
    expect(textarea().readOnly).toBe(false);
  });

  it('downloads the translation as an SRT file', () => {
    const { element } = render();
    let saved: Blob | undefined;
    const create = vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => {
      saved = blob as Blob;
      return 'blob:demo';
    });
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => undefined);

    button(element, 'Download .srt')!.click();

    expect(click).toHaveBeenCalledOnce();
    expect(saved?.type).toBe('application/x-subrip');
    [create, revoke, click].forEach((spy) => spy.mockRestore());
  });
});
