// SPDX-License-Identifier: AGPL-3.0-only
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import { SESSION_STORAGE_KEY } from '../auth/session';
import { ApiService } from '../core/api';
import type { ProjectRole, Translation } from '../core/models';
import { MediaPage, progressPercent } from './media-page';

const translation: Translation = {
  id: 't1',
  projectId: 'p1',
  mediaId: 'm1',
  sourceLang: 'en',
  targetLang: 'es',
  status: 'in_review',
  progress: { total: 3, translated: 2 },
};

describe('progressPercent', () => {
  it('rounds down and copes with empty translations', () => {
    expect(progressPercent(translation)).toBe(66);
    expect(progressPercent({ ...translation, progress: { total: 0, translated: 0 } })).toBe(0);
  });
});

describe('MediaPage', () => {
  let fixture: ComponentFixture<MediaPage>;
  let element: HTMLElement;
  let api: Record<string, ReturnType<typeof vi.fn>>;

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function render(role: ProjectRole) {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        accessToken: 'token',
        expiresAt: Date.now() + 60_000,
        user: { id: 'me', email: 'me@example.com', displayName: 'Me' },
      }),
    );
    api = {
      media: vi
        .fn()
        .mockResolvedValue({ id: 'm1', projectId: 'p1', title: 'Pilot', group: 'Season 1' }),
      project: vi.fn().mockResolvedValue({
        id: 'p1',
        name: 'Demo',
        qcRules: DEFAULT_QC_RULES,
        members: [{ userId: 'me', displayName: 'Me', email: 'me@example.com', role }],
      }),
      translations: vi.fn().mockResolvedValue([translation]),
      createTranslation: vi.fn().mockResolvedValue(translation),
      deleteTranslation: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      imports: [MediaPage],
      providers: [provideRouter([]), { provide: ApiService, useValue: api }],
    });
    fixture = TestBed.createComponent(MediaPage);
    fixture.componentRef.setInput('mediaId', 'm1');
    element = fixture.nativeElement as HTMLElement;
    await settle();
  }

  const button = (root: ParentNode, text: string) =>
    [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  const fill = (selector: string, value: string) => {
    const input = document.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  afterEach(() => {
    localStorage.clear();
    document.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('lists the translations with their status and progress', async () => {
    await render('translator');
    expect(element.textContent).toContain('Season 1');
    expect(element.querySelector('h1')?.textContent).toBe('Pilot');
    expect(element.textContent).toContain('English → Spanish');
    expect(element.textContent).toContain('In review');
    expect(element.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('66');
    expect(button(element, 'New translation')).toBeUndefined();
    expect(button(element, 'Delete')).toBeUndefined();
  });

  it('creates a translation in two different languages', async () => {
    await render('reviewer');
    button(element, 'New translation')!.click();
    await settle();
    fill('#target-lang', 'en');
    button(document, 'Create translation')!.click();
    await settle();
    expect(document.body.textContent).toContain('Choose two different languages.');
    expect(api['createTranslation']).not.toHaveBeenCalled();

    fill('#target-lang', 'Spanish');
    button(document, 'Create translation')!.click();
    await settle();
    expect(document.body.textContent).toContain('Use a tag such as en or es-419.');

    fill('#target-lang', 'pt-BR');
    expect(document.body.textContent).toContain('Brazilian Portuguese');
    button(document, 'Create translation')!.click();
    await settle();
    expect(api['createTranslation']).toHaveBeenCalledWith('m1', {
      sourceLang: 'en',
      targetLang: 'pt-BR',
    });
    expect(api['translations']).toHaveBeenCalledTimes(2);
  });

  it('lets owners delete a translation after confirming', async () => {
    await render('owner');
    button(element, 'Delete')!.click();
    await settle();
    button(document.querySelector('.cdk-overlay-container')!, 'Delete')!.click();
    await settle();
    expect(api['deleteTranslation']).toHaveBeenCalledWith('t1');
  });
});
