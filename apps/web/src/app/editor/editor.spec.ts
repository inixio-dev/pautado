// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import { SESSION_STORAGE_KEY } from '../auth/session';
import { ApiService } from '../core/api';
import type { Cue, Project, ProjectRole, Translation } from '../core/models';
import { RealtimeService, type TranslationEvents } from '../core/realtime';
import { COLLABORATOR_COLORS, collaboratorStyle, colorIndex } from '../core/collaborators';
import { cue } from './testing';
import { Editor } from './editor';

const translation: Translation = {
  id: 't1',
  projectId: 'p1',
  mediaId: 'm1',
  sourceLang: 'en',
  targetLang: 'es',
  status: 'in_progress',
  progress: { total: 2, translated: 0 },
};

function project(role: ProjectRole): Project {
  return {
    id: 'p1',
    name: 'Demo',
    qcRules: DEFAULT_QC_RULES,
    members: [{ userId: 'me', displayName: 'Me', email: 'me@example.com', role }],
  };
}

const conflict = (latest: Cue) =>
  new HttpErrorResponse({ status: 409, error: { message: 'Conflict', cue: latest } });
const lockedBy = (userId: string, name: string) => ({
  userId,
  name,
  expiresAt: new Date(Date.now() + 60_000).toISOString(),
});

describe('Editor', () => {
  let fixture: ComponentFixture<Editor>;
  let element: HTMLElement;
  let events: TranslationEvents;
  let stopWatching: ReturnType<typeof vi.fn>;
  let api: { [K in keyof ApiService]?: ReturnType<typeof vi.fn> };

  const cues = () => [
    cue('a', 1000, 3000, { source: 'Hello there.' }),
    cue('b', 3500, 6000, { source: 'Where are we going?' }),
  ];

  async function settle() {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  async function render(role: ProjectRole = 'translator', initialCues: Cue[] = cues()) {
    localStorage.setItem(
      SESSION_STORAGE_KEY,
      JSON.stringify({
        expiresAt: Date.now() + 60_000,
        user: { id: 'me', email: 'me@example.com', displayName: 'Me' },
      }),
    );
    api = {
      translation: vi.fn().mockResolvedValue(translation),
      project: vi.fn().mockResolvedValue(project(role)),
      media: vi.fn().mockResolvedValue({ id: 'm1', projectId: 'p1', title: 'Episode 1' }),
      cues: vi.fn().mockResolvedValue(initialCues),
      lockCue: vi.fn(async (id: string) => ({
        ...initialCues.find((c) => c.id === id)!,
        lock: lockedBy('me', 'Me'),
      })),
      releaseCueOnExit: vi.fn(),
      unlockCue: vi.fn(async (id: string) => ({
        ...initialCues.find((c) => c.id === id)!,
        lock: null,
      })),
      updateCue: vi.fn(
        async (
          id: string,
          input: { version: number; text: string; start?: number; end?: number },
        ) => {
          const current = initialCues.find((c) => c.id === id)!;
          return {
            ...current,
            text: input.text ?? current.text,
            start: input.start ?? current.start,
            end: input.end ?? current.end,
            version: input.version + 1,
            lastEditedBy: { userId: 'me', name: 'Me' },
          };
        },
      ),
      setStatus: vi.fn(async (_id: string, status: string) => ({ ...translation, status })),
      importCues: vi
        .fn()
        .mockResolvedValue({ imported: 2, format: 'srt', encoding: 'utf-8', warnings: [] }),
    };
    stopWatching = vi.fn();
    TestBed.configureTestingModule({
      imports: [Editor],
      providers: [
        provideRouter([]),
        { provide: ApiService, useValue: api },
        {
          provide: RealtimeService,
          useValue: {
            watchTranslation: (_id: string, handlers: TranslationEvents) => {
              events = handlers;
              return stopWatching;
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Editor);
    fixture.componentRef.setInput('translationId', 't1');
    element = fixture.nativeElement as HTMLElement;
    await settle();
  }

  const button = (name: string | RegExp) =>
    [...element.querySelectorAll('button')].find((b) =>
      typeof name === 'string'
        ? b.textContent?.trim() === name ||
          b.textContent?.trim().startsWith(`${name}:`) ||
          b.getAttribute('aria-label') === name
        : name.test(b.textContent ?? ''),
    );
  const textarea = () => element.querySelector('textarea');
  const key = async (init: KeyboardEventInit) => {
    textarea()!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
    await settle();
  };
  const type = async (value: string) => {
    textarea()!.value = value;
    textarea()!.dispatchEvent(new Event('input'));
    await settle();
  };

  afterEach(() => localStorage.clear());

  it('loads the translation, its project and its subtitles', async () => {
    await render();
    expect(api.translation).toHaveBeenCalledWith('t1');
    expect(element.querySelector('h1')?.textContent).toContain('English → Spanish');
    expect(element.textContent).toContain('Hello there.');
    expect(element.textContent).toContain('0/2 translated');
    expect(element.textContent).toContain('Episode 1');
    expect(button('Send to review')).toBeDefined();
    expect(button('Import file')).toBeUndefined();
  });

  it('shows an error when the translation cannot be loaded', async () => {
    await render();
    api.translation!.mockRejectedValue(
      new HttpErrorResponse({ status: 404, error: { message: 'Translation not found' } }),
    );
    fixture.componentRef.setInput('translationId', 't2');
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain(
      'This translation does not exist or you are not a member of its project.',
    );
  });

  function deferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) => (resolve = done));
    return { promise, resolve };
  }

  it('shows the translation opened last when an earlier one loads late', async () => {
    await render();
    const slow = deferred<Cue[]>();
    api.translation!.mockImplementation(async (id: string) => ({ ...translation, id }));
    api.cues!.mockImplementation((id: string) =>
      id === 't2' ? slow.promise : Promise.resolve([cue('c', 0, 1000, { source: 'Third one' })]),
    );
    fixture.componentRef.setInput('translationId', 't2');
    await settle();
    fixture.componentRef.setInput('translationId', 't3');
    await settle();
    slow.resolve([cue('x', 0, 1000, { source: 'Late arrival' })]);
    await settle();
    expect(element.textContent).toContain('Third one');
    expect(element.textContent).not.toContain('Late arrival');
  });

  it('keeps changes that arrive while the subtitles load', async () => {
    await render();
    const loading = deferred<Cue[]>();
    api.cues!.mockReturnValue(loading.promise);
    fixture.componentRef.setInput('translationId', 't2');
    await settle();
    events.cueChanged(cue('a', 1000, 3000, { text: 'Changed live', version: 2 }));
    events.cueDeleted('b');
    loading.resolve(cues());
    await settle();
    expect(element.textContent).toContain('Changed live');
    expect(element.textContent).not.toContain('Where are we going?');
  });

  it('locks a subtitle, saves it and moves on to the next one', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    expect(api.lockCue).toHaveBeenCalledWith('a');
    expect(document.activeElement).toBe(textarea());

    await type('Hola.');
    await key({ key: 'Enter', ctrlKey: true });

    expect(api.updateCue).toHaveBeenCalledWith('a', { version: 1, text: 'Hola.', release: true });
    expect(api.lockCue).toHaveBeenLastCalledWith('b');
    expect(element.textContent).toContain('Hola.');
    expect(element.textContent).toContain('1/2 translated');
    expect(textarea()?.getAttribute('aria-label')).toBe('Translation of subtitle 2');
  });

  it('releases the lock when the page closes and takes it back on return', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    expect(api.lockCue).toHaveBeenCalledTimes(1);

    window.dispatchEvent(new Event('pagehide'));
    expect(api.releaseCueOnExit).toHaveBeenCalledWith('a');

    const back = new Event('pageshow');
    Object.defineProperty(back, 'persisted', { value: true });
    window.dispatchEvent(back);
    await settle();
    expect(api.lockCue).toHaveBeenCalledTimes(2);
    expect(textarea()).not.toBeNull();
  });

  it('leaves nothing to release when nothing is being edited', async () => {
    await render();
    window.dispatchEvent(new Event('pagehide'));
    expect(api.releaseCueOnExit).not.toHaveBeenCalled();
  });

  const field = (label: string) =>
    element.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  const retype = async (label: string, value: string) => {
    field(label)!.value = value;
    field(label)!.dispatchEvent(new Event('input'));
    await settle();
  };

  it('changes when a subtitle starts and ends', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    expect(field('Start of subtitle 1')!.value).toBe('00:00:01,000');
    expect(field('End of subtitle 1')!.value).toBe('00:00:03,000');

    await retype('Start of subtitle 1', '00:00:01,200');
    await retype('End of subtitle 1', '00:00:03,400');
    expect(element.textContent).toContain('2.20 s');
    await type('Hola.');
    await key({ key: 's', ctrlKey: true });

    expect(api.updateCue).toHaveBeenCalledWith('a', {
      version: 1,
      text: 'Hola.',
      start: 1200,
      end: 3400,
      release: true,
    });
    expect(element.textContent).toContain('00:00:01,200');
  });

  it('explains a timing it cannot save', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();

    await retype('End of subtitle 1', '00:00:00,500');
    await key({ key: 's', ctrlKey: true });
    expect(api.updateCue).not.toHaveBeenCalled();
    expect(element.textContent).toContain('The subtitle must end after it starts.');
    expect(field('End of subtitle 1')!.getAttribute('aria-invalid')).toBe('true');

    await retype('End of subtitle 1', '3 seconds');
    await key({ key: 's', ctrlKey: true });
    expect(api.updateCue).not.toHaveBeenCalled();
    expect(element.textContent).toContain('Write times as hours:minutes:seconds,milliseconds');
  });

  it('saves a retimed subtitle even when its text is unchanged', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await retype('Start of subtitle 1', '00:00:00,900');
    button('Edit translation of subtitle 2')!.click();
    await settle();
    expect(api.updateCue).toHaveBeenCalledWith('a', {
      version: 1,
      text: '',
      start: 900,
      end: 3000,
      release: true,
    });
    expect(api.unlockCue).not.toHaveBeenCalled();
  });

  it('searches the subtitles and says how many it found', async () => {
    await render();
    const search = element.querySelector<HTMLInputElement>(
      'input[aria-label="Search the subtitles"]',
    )!;
    search.value = 'where';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(element.textContent).toContain('1 found');
    // The list shows the matches; the timeline keeps showing the whole file.
    const list = element.querySelector('ol')!;
    expect(list.textContent).toContain('Where are we going?');
    expect(list.textContent).not.toContain('Hello there.');

    search.value = 'zebra';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(element.textContent).toContain('No subtitle matches “zebra” with this filter.');

    search.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(search.value).toBe('');
    expect(element.textContent).toContain('Hello there.');
    expect(element.textContent).not.toContain('found');
  });

  it('keeps the subtitle being edited while searching', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    const search = element.querySelector<HTMLInputElement>(
      'input[aria-label="Search the subtitles"]',
    )!;
    search.value = 'where';
    search.dispatchEvent(new Event('input'));
    await settle();
    expect(textarea()).not.toBeNull();
    expect(element.textContent).toContain('Where are we going?');
    expect(element.textContent).toContain('1 found');
  });

  it('saves with Ctrl+S and stays put', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await type('Hola.');
    await key({ key: 's', metaKey: true });
    expect(api.updateCue).toHaveBeenCalledTimes(1);
    expect(api.lockCue).toHaveBeenCalledTimes(1);
    expect(textarea()).toBeNull();
  });

  it('releases the lock on Escape without saving', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await type('Draft');
    await key({ key: 'Escape' });
    expect(api.unlockCue).toHaveBeenCalledWith('a');
    expect(api.updateCue).not.toHaveBeenCalled();
    expect(textarea()).toBeNull();
  });

  it('saves the current draft before opening another subtitle', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await type('Hola.');
    button('Edit translation of subtitle 2')!.click();
    await settle();
    expect(api.updateCue).toHaveBeenCalledWith('a', expect.objectContaining({ text: 'Hola.' }));
    expect(textarea()?.getAttribute('aria-label')).toBe('Translation of subtitle 2');
  });

  it('shows who is editing when the lock is taken', async () => {
    await render();
    api.lockCue!.mockRejectedValueOnce(conflict({ ...cues()[0], lock: lockedBy('ana', 'Ana') }));
    button('Edit translation of subtitle 1')!.click();
    await settle();
    expect(textarea()).toBeNull();
    expect(element.textContent).toContain('Ana is editing');
    expect(button('Edit translation of subtitle 1')).toBeUndefined();
    expect(button('Release')).toBeUndefined();
  });

  describe('collaborators', () => {
    const row = (id: string) => element.querySelector<HTMLElement>(`[data-cue-row="${id}"]`);
    const circles = () =>
      [...element.querySelectorAll('[aria-label="Here now"] [role="img"]')].map((circle) => [
        circle.getAttribute('aria-label'),
        circle.textContent?.trim(),
      ]);

    it('shows a subtitle someone else holds in their colour', async () => {
      await render('translator', [
        cue('a', 0, 2000, { lock: lockedBy('ana', 'Ana') }),
        cue('b', 3000, 4000, { lock: lockedBy('leo', 'Leo') }),
      ]);
      const ana = collaboratorStyle('ana')['--collab-solid-light'];
      expect(row('a')?.classList).toContain('collab');
      expect(row('a')?.style.getPropertyValue('--collab-solid-light')).toBe(ana);
      expect(row('a')?.style.boxShadow).toContain('var(--collab)');
      expect(row('b')?.style.getPropertyValue('--collab-solid-light')).toBe(
        collaboratorStyle('leo')['--collab-solid-light'],
      );
      // The name stays: the colour is never the only sign.
      expect(row('a')?.textContent).toContain('Ana is editing');
      const block = element.querySelector<HTMLElement>('[data-cue-id="a"]');
      expect(block?.style.getPropertyValue('--collab-solid-light')).toBe(ana);
    });

    it('never shows two members of the project in the same colour', async () => {
      const ids = Array.from(
        { length: 400 },
        (_, i) => `6b23d9d33bfa19c593f5${String(i).padStart(4, '0')}`,
      );
      const [older, newer] = ids.filter((id) => colorIndex(id) === 7);
      await render('translator', [
        cue('a', 0, 2000, { lock: lockedBy(older, 'Ana') }),
        cue('b', 3000, 4000, { lock: lockedBy(newer, 'Leo') }),
      ]);
      api.project!.mockResolvedValue({
        ...project('translator'),
        members: [
          ...project('translator').members,
          { userId: older, displayName: 'Ana', email: 'ana@example.com', role: 'translator' },
          { userId: newer, displayName: 'Leo', email: 'leo@example.com', role: 'translator' },
        ],
      });
      fixture.componentRef.setInput('translationId', 't2');
      await settle();
      const colour = (id: string) => row(id)?.style.getPropertyValue('--collab-solid-light');
      expect(colour('a')).toBe(COLLABORATOR_COLORS[7].light.solid);
      expect(colour('b')).not.toBe(colour('a'));
      const block = element.querySelector<HTMLElement>('[data-cue-id="b"]');
      expect(block?.style.getPropertyValue('--collab-solid-light')).toBe(colour('b'));
    });

    it('shows who else is here, live, without the current user', async () => {
      await render();
      expect(element.querySelector('[aria-label="Here now"]')).toBeNull();
      events.presenceChanged([
        { userId: 'me', name: 'Me' },
        { userId: 'leo', name: 'Leo' },
        { userId: 'tina', name: 'Tina Translator' },
      ]);
      await settle();
      expect(circles()).toEqual([
        ['Leo, connected', 'L'],
        ['Tina Translator, connected', 'TT'],
      ]);
      events.presenceChanged([
        { userId: 'me', name: 'Me' },
        { userId: 'tina', name: 'Tina Translator' },
      ]);
      await settle();
      expect(circles()).toEqual([['Tina Translator, connected', 'TT']]);
    });

    it('shows nobody while it cannot hear about them', async () => {
      await render();
      events.presenceChanged([{ userId: 'leo', name: 'Leo' }]);
      await settle();
      events.connectionChanged(false);
      await settle();
      expect(circles()).toEqual([]);
    });
  });

  it('lets reviewers release a lock held by someone else', async () => {
    await render('reviewer', [cue('a', 0, 2000, { lock: lockedBy('ana', 'Ana') })]);
    button('Release')!.click();
    await settle();
    expect(api.unlockCue).toHaveBeenCalledWith('a');
    expect(element.textContent).not.toContain('Ana is editing');
  });

  it('takes a lost lock back and saves without asking again', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await type('Hola.');
    api.updateCue!.mockRejectedValueOnce(conflict(cues()[0]));
    button('Save')!.click();
    await settle();
    expect(api.lockCue).toHaveBeenCalledTimes(2);
    expect(api.updateCue).toHaveBeenCalledTimes(2);
    expect(textarea()).toBeNull();
    expect(element.textContent).toContain('Hola.');
  });

  it('keeps the draft when someone else saved first', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    await type('Hola.');
    api.updateCue!.mockRejectedValueOnce(
      conflict({ ...cues()[0], version: 2, text: 'Buenas.', lock: lockedBy('me', 'Me') }),
    );
    button('Save')!.click();
    await settle();
    expect(textarea()?.value).toBe('Hola.');
    expect(element.querySelector('textarea ~ [role="alert"]')?.textContent).toContain('Buenas.');

    button('Save')!.click();
    await settle();
    expect(api.updateCue).toHaveBeenLastCalledWith('a', {
      version: 2,
      text: 'Hola.',
      release: true,
    });
  });

  it('warns when someone else takes over the subtitle being edited', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    api.updateCue!.mockRejectedValueOnce(conflict({ ...cues()[0], lock: lockedBy('ana', 'Ana') }));
    button('Save')!.click();
    await settle();
    expect(element.textContent).toContain('Ana is editing this subtitle. Copy your text');
  });

  it('applies changes made by others as they happen', async () => {
    await render();
    events.cueChanged({ ...cues()[1], text: 'Adónde vamos', version: 2 });
    events.cueChanged({ ...cues()[0], lock: lockedBy('ana', 'Ana') });
    await settle();
    expect(element.textContent).toContain('Adónde vamos');
    expect(element.textContent).toContain('Ana is editing');

    events.cueDeleted('b');
    await settle();
    expect(element.textContent).not.toContain('Where are we going?');

    events.connectionChanged(false);
    await settle();
    expect(element.textContent).toContain('Offline');
  });

  it('tells the editor when a reviewer releases their lock', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    events.cueChanged(cues()[0]);
    await settle();
    expect(element.textContent).toContain('Your lock was released');
  });

  it('stops editing when the translation goes to review', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    events.statusChanged('in_review');
    await settle();
    expect(textarea()).toBeNull();
    expect(element.textContent).toContain('Only reviewers and owners can edit it now');
    expect(button('Edit translation of subtitle 1')).toBeUndefined();
  });

  it('reloads the subtitles after someone imports a file', async () => {
    await render();
    api.cues!.mockResolvedValueOnce([cue('z', 0, 1000, { source: 'Brand new' })]);
    events.cuesReplaced();
    await settle();
    expect(element.textContent).toContain('Brand new');
  });

  it('changes the status', async () => {
    await render();
    button('Send to review')!.click();
    await settle();
    expect(api.setStatus).toHaveBeenCalledWith('t1', 'in_review');
    expect(element.textContent).toContain('In review');
  });

  it('filters the list', async () => {
    await render('translator', [cue('a', 0, 1000, { text: 'Hola' }), cue('b', 2000, 3000)]);
    button(/Untranslated/)!.click();
    await settle();
    expect(element.querySelectorAll('ol > li')).toHaveLength(1);
    expect(element.textContent).toContain('Source b');
  });

  it('imports straight away into an empty translation', async () => {
    await render('reviewer', []);
    expect(element.textContent).toContain('Import the original SRT or WebVTT file');
    const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
    const file = new File(['1'], 'episode.srt');
    Object.defineProperty(input, 'files', { value: [file] });
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(api.importCues).toHaveBeenCalledWith('t1', file);
    expect(api.cues).toHaveBeenCalledTimes(2);
  });

  it('asks before replacing existing subtitles', async () => {
    await render('reviewer');
    const input = element.querySelector<HTMLInputElement>('input[type=file]')!;
    Object.defineProperty(input, 'files', { value: [new File(['1'], 'new.srt')] });
    input.dispatchEvent(new Event('change'));
    await settle();
    expect(api.importCues).not.toHaveBeenCalled();
    expect(document.body.textContent).toContain('Replace all subtitles?');

    const replace = [...document.querySelectorAll('button')].find(
      (b) => b.textContent?.trim() === 'Replace',
    )!;
    replace.click();
    await settle();
    expect(api.importCues).toHaveBeenCalled();
  });

  describe('timeline', () => {
    const block = (position: number) =>
      [...element.querySelectorAll<HTMLButtonElement>('[data-cue-id]')].find((b) =>
        b.textContent?.trim().startsWith(`Subtitle ${position},`),
      );
    const row = (id: string) => element.querySelector<HTMLElement>(`[data-cue-row="${id}"]`);

    it('draws every subtitle as a block that describes it', async () => {
      await render('translator', [
        cue('a', 1000, 3000, { source: 'Hello there.', text: 'Hola.' }),
        cue('b', 2500, 6000, { source: 'Where are we going?' }),
      ]);
      expect(block(1)?.querySelector('.sr-only')?.textContent).toBe(
        'Subtitle 1, 00:00:01,000 to 00:00:03,000. Hola.',
      );
      // The overlapping one goes to a lane of its own and says what is wrong.
      expect(block(2)?.style.top).not.toBe(block(1)?.style.top);
      expect(block(2)?.textContent).toContain('Not translated yet. Original: Where are we going?');
      expect(block(2)?.textContent).toContain('Overlaps the previous subtitle by 500 ms');
      expect(block(2)?.textContent).toContain('!!');
    });

    it('selects the row of the block that is clicked, showing it when a filter hides it', async () => {
      await render('translator', [cue('a', 1000, 3000, { text: 'Hola.' }), cue('b', 3500, 6000)]);
      button(/Untranslated/)!.click();
      await settle();
      expect(row('a')).toBeNull();
      block(1)!.click();
      await settle();
      expect(row('a')?.getAttribute('aria-current')).toBe('true');
      expect(block(1)?.getAttribute('aria-current')).toBe('true');
      expect(button(/^\s*All/)?.getAttribute('aria-pressed')).toBe('true');
    });

    it('highlights the block of the subtitle being edited', async () => {
      await render();
      button('Edit translation of subtitle 2')!.click();
      await settle();
      expect(block(2)?.getAttribute('aria-current')).toBe('true');
      expect(block(2)?.getAttribute('tabindex')).toBe('0');
      expect(block(1)?.getAttribute('tabindex')).toBe('-1');
    });

    it('moves between subtitles with the arrow keys', async () => {
      await render();
      block(1)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      await settle();
      expect(row('b')?.getAttribute('aria-current')).toBe('true');
      block(2)!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
      await settle();
      expect(row('a')?.getAttribute('aria-current')).toBe('true');
    });

    it('marks a subtitle someone else holds with their name', async () => {
      await render('translator', [cue('a', 1000, 3000, { lock: lockedBy('leo', 'Leo') })]);
      expect(block(1)?.textContent).toContain('Leo is editing');
      expect(block(1)?.textContent).toContain('Leo ·');
    });

    describe('changing timings', () => {
      const handle = (edge: 'start' | 'end') =>
        element.querySelector<HTMLElement>(`[role="slider"][data-handle="${edge}"]`);
      const key = (target: Element, init: KeyboardEventInit) =>
        target.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init }));
      const commit = async () => {
        element
          .querySelector('[aria-labelledby="timeline-title"]')!
          .dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
        await settle();
      };
      const pointer = (target: Element, type: string, clientX: number) => {
        const event = new MouseEvent(type, { bubbles: true, button: 0, clientX });
        Object.defineProperty(event, 'pointerId', { value: 1 });
        target.dispatchEvent(event);
      };
      async function selectBlock(position: number) {
        block(position)!.click();
        await settle();
      }

      it('offers edge handles only on the selected subtitle someone can change', async () => {
        await render('translator', [
          cue('a', 1000, 3000),
          cue('b', 3500, 6000, { lock: lockedBy('ana', 'Ana') }),
        ]);
        expect(handle('start')).toBeNull();
        await selectBlock(1);
        expect(handle('start')?.getAttribute('aria-label')).toBe('Move the start of subtitle 1');
        expect(handle('end')?.getAttribute('aria-valuetext')).toBe('00:00:03,000');
        await selectBlock(2);
        expect(handle('start')).toBeNull();
      });

      it('nudges an edge with the arrow keys and saves it like the time fields', async () => {
        await render();
        await selectBlock(1);
        key(handle('end')!, { key: 'ArrowRight' });
        key(handle('end')!, { key: 'ArrowRight' });
        await settle();
        expect(handle('end')?.getAttribute('aria-valuetext')).toBe('00:00:03,080');
        expect(api.updateCue).not.toHaveBeenCalled();
        await commit();
        expect(api.lockCue).toHaveBeenCalledWith('a');
        expect(api.updateCue).toHaveBeenCalledWith('a', {
          version: 1,
          start: 1000,
          end: 3080,
          release: true,
        });
        expect(row('a')?.textContent).toContain('00:00:03,080');
      });

      it('moves the whole subtitle with Alt and the arrows, further with Shift', async () => {
        await render();
        await selectBlock(2);
        key(block(2)!, { key: 'ArrowLeft', altKey: true, shiftKey: true });
        await commit();
        expect(api.updateCue).toHaveBeenCalledWith('b', {
          version: 1,
          start: 2500,
          end: 5000,
          release: true,
        });
      });

      it('puts the new timing in the fields of the subtitle being edited, unsaved', async () => {
        await render();
        button('Edit translation of subtitle 1')!.click();
        await settle();
        key(handle('start')!, { key: 'ArrowLeft', shiftKey: true });
        await commit();
        expect(
          element.querySelector<HTMLInputElement>('input[aria-label="Start of subtitle 1"]')?.value,
        ).toBe('00:00:00,000');
        expect(api.updateCue).not.toHaveBeenCalled();
      });

      it('drags an edge, stopping at the minimum gap after the neighbour', async () => {
        // The whole 8 s file fills the 800 px track: 1 px is 10 ms.
        await render();
        await selectBlock(2);
        const start = handle('start')!;
        pointer(start, 'pointerdown', 400);
        pointer(start, 'pointermove', 360);
        await settle();
        // 3.1 s is 17 ms from the 83 ms gap after subtitle 1, which ends at 3 s.
        expect(handle('start')?.getAttribute('aria-valuetext')).toBe('00:00:03,083');
        pointer(start, 'pointerup', 360);
        await settle();
        expect(api.updateCue).toHaveBeenCalledWith('b', {
          version: 1,
          start: 3083,
          end: 6000,
          release: true,
        });
      });

      it('drags the selected block without selecting anything else', async () => {
        await render();
        await selectBlock(2);
        const target = block(2)!;
        pointer(target, 'pointerdown', 500);
        pointer(target, 'pointermove', 520);
        pointer(target, 'pointerup', 520);
        target.click();
        await settle();
        expect(api.updateCue).toHaveBeenCalledWith('b', {
          version: 1,
          start: 3700,
          end: 6200,
          release: true,
        });
      });

      it('leaves the subtitle where it was when someone else took it', async () => {
        await render();
        await selectBlock(1);
        api.lockCue!.mockRejectedValueOnce(
          conflict({ ...cues()[0], lock: lockedBy('ana', 'Ana') }),
        );
        key(handle('end')!, { key: 'ArrowRight' });
        await commit();
        expect(api.updateCue).not.toHaveBeenCalled();
        expect(block(1)?.textContent).toContain('00:00:03,000');
        expect(block(1)?.textContent).toContain('Ana is editing');
      });

      it('changes nothing in a translation the user cannot edit', async () => {
        await render('translator');
        api.translation!.mockResolvedValue({ ...translation, status: 'approved' });
        fixture.componentRef.setInput('translationId', 't2');
        await settle();
        await selectBlock(1);
        expect(handle('end')).toBeNull();
        key(block(1)!, { key: 'ArrowRight', altKey: true });
        await commit();
        expect(api.lockCue).not.toHaveBeenCalled();
      });
    });

    it('zooms in and out', async () => {
      await render();
      expect(element.textContent).toContain('Whole file');
      button('Zoom in')!.click();
      await settle();
      expect(element.textContent).toContain('5 s');
      expect(button('Zoom in')?.disabled).toBe(true);
      expect(button('Zoom out')?.disabled).toBe(false);
      button('Zoom out')!.click();
      await settle();
      // 10 seconds already fit this file, so zooming out shows all of it.
      expect(element.textContent).toContain('Whole file');
      expect(button('Zoom out')?.disabled).toBe(true);
    });
  });

  describe('local video', () => {
    let created: ReturnType<typeof vi.fn>;
    let revoked: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      created = vi.fn().mockReturnValue('blob:video');
      revoked = vi.fn();
      // jsdom has no object URLs.
      Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoked });
    });

    const video = () => element.querySelector('video');
    const caption = () =>
      element.querySelector('[data-testid="video-caption"]')?.textContent?.trim();
    const row = (id: string) => element.querySelector<HTMLElement>(`[data-cue-row="${id}"]`);
    async function open(file = new File(['x'], 'pilot.mp4', { type: 'video/mp4' })) {
      const input = element.querySelector<HTMLInputElement>('input[accept="video/*"]')!;
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      input.dispatchEvent(new Event('change'));
      await settle();
      const player = video();
      if (player) {
        // jsdom does not play media: let the tests move playback by hand.
        Object.defineProperty(player, 'currentTime', { value: 0, writable: true });
      }
    }
    async function playAt(seconds: number) {
      video()!.currentTime = seconds;
      video()!.dispatchEvent(new Event('timeupdate'));
      await settle();
    }

    it('plays a video from this device without sending it anywhere', async () => {
      await render();
      const calls = Object.values(api).map((mock) => mock!.mock.calls.length);
      await open();
      expect(created).toHaveBeenCalledWith(expect.any(File));
      expect(video()?.getAttribute('src')).toBe('blob:video');
      expect(video()?.getAttribute('aria-label')).toBe('Video pilot.mp4');
      expect(Object.values(api).map((mock) => mock!.mock.calls.length)).toEqual(calls);
    });

    it('shows the subtitle on screen over the video and marks its row', async () => {
      await render('translator', [
        cue('a', 1000, 3000, { source: 'Hello there.', text: 'Hola.' }),
        cue('b', 3500, 6000, { source: 'Where are we going?' }),
      ]);
      await open();
      expect(caption()).toBeUndefined();
      await playAt(1.5);
      expect(caption()).toBe('Hola.');
      expect(row('a')?.textContent).toContain('on screen');
      await playAt(4);
      // Not translated yet: the original, in italics.
      expect(caption()).toBe('Where are we going?');
      expect(row('a')?.textContent).not.toContain('on screen');
      expect(row('b')?.textContent).toContain('on screen');
    });

    it('seeks to the start of a subtitle opened in the list or picked on the timeline', async () => {
      await render();
      await open();
      button('Edit translation of subtitle 2')!.click();
      await settle();
      expect(video()?.currentTime).toBe(3.5);
      const first = [...element.querySelectorAll<HTMLButtonElement>('[data-cue-id]')].find((b) =>
        b.textContent?.trim().startsWith('Subtitle 1,'),
      )!;
      first.click();
      await settle();
      expect(video()?.currentTime).toBe(1);
    });

    it('shows the text being typed on the video', async () => {
      await render();
      await open();
      button('Edit translation of subtitle 1')!.click();
      await settle();
      await type('Hola, ¿qué tal?');
      expect(caption()).toBe('Hola, ¿qué tal?');
    });

    it('says which formats to use when the browser cannot play the video', async () => {
      await render();
      await open(new File(['x'], 'pilot.mkv', { type: 'video/x-matroska' }));
      video()!.dispatchEvent(new Event('error'));
      await settle();
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        'This browser cannot play pilot.mkv. Try an MP4 (H.264) or WebM version of the video.',
      );
    });

    it('refuses files that are not videos', async () => {
      await render();
      await open(new File(['x'], 'notes.srt', { type: 'application/x-subrip' }));
      expect(created).not.toHaveBeenCalled();
      expect(element.querySelector('[role="alert"]')?.textContent).toContain(
        'notes.srt is not a video.',
      );
    });

    it('lets go of the video when it is closed or the editor closes', async () => {
      await render();
      await open();
      button('Close video')!.click();
      await settle();
      expect(revoked).toHaveBeenCalledWith('blob:video');
      expect(video()).toBeNull();
      await open();
      fixture.destroy();
      expect(revoked).toHaveBeenCalledTimes(2);
    });
  });

  it('releases its lock and stops listening when it closes', async () => {
    await render();
    button('Edit translation of subtitle 1')!.click();
    await settle();
    fixture.destroy();
    expect(api.unlockCue).toHaveBeenCalledWith('a');
    expect(stopWatching).toHaveBeenCalled();
  });
});
