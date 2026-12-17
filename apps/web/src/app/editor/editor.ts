// SPDX-License-Identifier: AGPL-3.0-only
import {
  DOCUMENT,
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DEFAULT_QC_RULES, formatTimestamp, parseTimestamp } from '@pautado/subtitles';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmKbdImports } from '@spartan-ng/helm/kbd';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { assignColors, collaboratorStyle, initials } from '../core/collaborators';
import { saveFile } from '../core/download';
import { apiErrorMessage, conflictCue } from '../core/errors';
import { languageName } from '../core/languages';
import type {
  Cue,
  Media,
  Project,
  SubtitleFormat,
  Translation,
  TranslationStatus,
  UserRef,
} from '../core/models';
import { RealtimeService } from '../core/realtime';
import { STATUS_LABELS, allowedTransitions, canEditCues, hasRole, roleIn } from '../core/roles';
import { ConfirmDialog } from '../shared/confirm-dialog';
import {
  type CueFilter,
  draftStats,
  filterCues,
  searchCues,
  cueAt,
  isLockedByOther,
  isTranslated,
  issuesByCue,
  qcLabel,
  sortCues,
  transitionLabel,
  upsertCue,
} from './cue-utils';
import { Timeline, type Retiming } from './timeline';
import { VideoPlayer } from './video-player';

interface Editing {
  cueId: string;
  version: number;
  original: string;
  draft: string;
  /** The timing as saved, and as typed in the start and end fields. */
  originalStart: number;
  originalEnd: number;
  start: string;
  end: string;
  notice: string | null;
}

@Component({
  selector: 'pau-editor',
  imports: [
    RouterLink,
    ConfirmDialog,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDropdownMenuImports,
    HlmInputImports,
    HlmKbdImports,
    HlmSkeletonImports,
    HlmSpinnerImports,
    HlmTextareaImports,
    Timeline,
    VideoPlayer,
  ],
  templateUrl: './editor.html',
})
export class Editor {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly realtime = inject(RealtimeService);
  private readonly document = inject(DOCUMENT);
  private readonly injector = inject(Injector);
  private readonly textarea = viewChild<ElementRef<HTMLTextAreaElement>>('draftInput');
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  private readonly player = viewChild(VideoPlayer);
  private readonly pinned = viewChild<ElementRef<HTMLElement>>('pinned');
  private renewTimer: ReturnType<typeof setTimeout> | undefined;
  /** Counts loads, so that a translation that loads late cannot replace a newer one. */
  private loads = 0;
  private pendingEvents: (() => void)[] | null = null;

  readonly translationId = input.required<string>();

  protected readonly translation = signal<Translation | undefined>(undefined);
  protected readonly project = signal<Project | undefined>(undefined);
  protected readonly media = signal<Media | undefined>(undefined);
  protected readonly cues = signal<Cue[]>([]);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);
  protected readonly connected = signal(true);
  /** Everyone with this translation open, as the server last said. */
  private readonly present = signal<UserRef[]>([]);
  /** The other people here now; the current user needs no circle of their own. */
  protected readonly others = computed(() =>
    this.present().filter((user) => user.userId !== this.userId()),
  );
  protected readonly initials = initials;
  /** Each member's colour in this project, so that two people here never share one. */
  protected readonly colors = computed(() =>
    assignColors(this.project()?.members.map((member) => member.userId) ?? []),
  );
  protected readonly filter = signal<CueFilter>('all');
  protected readonly search = signal('');
  protected readonly editing = signal<Editing | null>(null);
  /** The subtitle picked on the timeline or last opened for editing. */
  protected readonly selectedId = signal<string | null>(null);
  /** Where the local video is, in milliseconds, or null when none is open. */
  protected readonly videoTime = signal<number | null>(null);
  protected readonly videoOpen = computed(() => this.videoTime() !== null);
  private readonly longestCue = computed(() =>
    this.cues().reduce((max, cue) => Math.max(max, cue.end - cue.start), 0),
  );
  /** The subtitle on screen in the video. */
  protected readonly playingId = computed(() => {
    const time = this.videoTime();
    return time === null ? null : (cueAt(this.cues(), time, this.longestCue())?.id ?? null);
  });
  /** The timeline's playhead follows the video, or marks the selected subtitle without one. */
  protected readonly playhead = computed(() => {
    const time = this.videoTime();
    if (time !== null) {
      return time;
    }
    const id = this.selectedId();
    return this.cues().find((cue) => cue.id === id)?.start ?? null;
  });
  /** The text being typed, so that the video shows it as it will look. */
  protected readonly videoDraft = computed(() => {
    const editing = this.editing();
    return editing && { cueId: editing.cueId, text: editing.draft };
  });
  /** Timings changed on the timeline and on their way to the server. */
  private readonly retiming = signal<ReadonlyMap<string, { start: number; end: number }>>(
    new Map(),
  );
  /** What the timeline shows instead of the saved timings: those being saved or typed. */
  protected readonly timingOverrides = computed(() => {
    const overrides = new Map(this.retiming());
    const editing = this.editing();
    const typed = this.draftTiming();
    if (editing && typed && !('error' in typed)) {
      overrides.set(editing.cueId, typed);
    }
    return overrides;
  });
  /** Height of the block pinned above the list, so that rows scrolled to are not under it. */
  protected readonly pinnedHeight = signal(0);
  protected readonly saving = signal(false);
  protected readonly busy = signal(false);
  protected readonly pendingImport = signal<File | null>(null);
  protected readonly replaceDescription = computed(
    () =>
      $localize`:@@editor.replaceDescription:Importing ${this.pendingImport()?.name ?? ''}:file: replaces the ${this.cues().length}:count: subtitles in this translation, including any translated text.`,
  );
  protected readonly now = signal(Date.now());

  protected readonly userId = computed(() => this.session.user()?.id);
  protected readonly role = computed(() => roleIn(this.project(), this.userId()));
  protected readonly status = computed(() => this.translation()?.status);
  protected readonly canEdit = computed(() => {
    const status = this.status();
    return status !== undefined && canEditCues(status, this.role());
  });
  protected readonly isReviewer = computed(() => hasRole(this.role(), 'reviewer'));
  protected readonly canImport = computed(
    () => this.status() === 'in_progress' && this.isReviewer(),
  );
  protected readonly transitions = computed(() => {
    const status = this.status();
    return status ? allowedTransitions(status, this.role()) : [];
  });
  protected readonly rules = computed(() => this.project()?.qcRules ?? DEFAULT_QC_RULES);
  protected readonly issues = computed(() => {
    const editing = this.editing();
    return issuesByCue(
      this.cues(),
      this.rules(),
      editing ? { cueId: editing.cueId, text: editing.draft } : undefined,
    );
  });
  protected readonly positions = computed(
    () => new Map(this.cues().map((cue, index) => [cue.id, index + 1])),
  );
  private readonly filteredCues = computed(() =>
    filterCues(this.cues(), this.filter(), this.issues(), this.userId()),
  );
  // The subtitle being edited stays in view while the search changes.
  protected readonly visibleCues = computed(() =>
    searchCues(this.filteredCues(), this.search(), this.editing()?.cueId),
  );
  protected readonly found = computed(() => searchCues(this.filteredCues(), this.search()).length);
  protected readonly translatedCount = computed(() => this.cues().filter(isTranslated).length);
  protected readonly counts = computed(() => ({
    all: this.cues().length,
    untranslated: this.cues().length - this.translatedCount(),
    issues: this.issues().size,
    mine: filterCues(this.cues(), 'mine', this.issues(), this.userId()).length,
  }));
  protected readonly editingCue = computed(() => {
    const editing = this.editing();
    return editing ? this.cues().find((cue) => cue.id === editing.cueId) : undefined;
  });
  /** The timing being typed, or why it cannot be saved. */
  protected readonly draftTiming = computed(() => {
    const editing = this.editing();
    return editing ? readTiming(editing.start, editing.end) : null;
  });
  protected readonly stats = computed(() => {
    const editing = this.editing();
    const cue = this.editingCue();
    if (!editing || !cue) {
      return null;
    }
    const timing = this.draftTiming();
    const { start, end } = timing && !('error' in timing) ? timing : cue;
    return draftStats(editing.draft, start, end, this.rules());
  });

  protected connectedLabel(user: UserRef): string {
    return $localize`:@@editor.connected:${user.name}:name:, connected`;
  }

  protected translationOf(cue: Cue): string {
    return $localize`:@@editor.translationOf:Translation of subtitle ${this.positions().get(cue.id)}:position:`;
  }

  protected editLabel(cue: Cue): string {
    return $localize`:@@editor.editTranslationOf:Edit translation of subtitle ${this.positions().get(cue.id)}:position:`;
  }

  protected readonly filters: { value: CueFilter; label: string }[] = [
    { value: 'all', label: $localize`:@@filter.all:All` },
    { value: 'untranslated', label: $localize`:@@filter.untranslated:Untranslated` },
    { value: 'issues', label: $localize`:@@filter.issues:Issues` },
    { value: 'mine', label: $localize`:@@filter.mine:Edited by me` },
  ];
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly languageName = languageName;
  protected readonly qcLabel = qcLabel;
  protected readonly transitionLabel = transitionLabel;
  protected readonly isTranslated = isTranslated;

  constructor() {
    effect((onCleanup) => {
      const id = this.translationId();
      untracked(() => void this.load(id));
      const stop = this.realtime.watchTranslation(id, {
        cueChanged: (cue) => this.whenLoaded(() => this.receive(cue)),
        cueDeleted: (cueId) => this.whenLoaded(() => this.removeLocal(cueId)),
        cuesReplaced: () =>
          this.whenLoaded(() => void this.reloadCues('The subtitles were replaced by an import.')),
        statusChanged: (status) => this.whenLoaded(() => this.statusChanged(status)),
        presenceChanged: (users) => this.present.set(users),
        connectionChanged: (connected) => {
          this.connected.set(connected);
          if (!connected) {
            // Nobody can be shown as here while we cannot hear about it.
            this.present.set([]);
          }
        },
      });
      onCleanup(stop);
    });

    // The pinned block appears once the subtitles load, and grows when a video opens.
    let observer: ResizeObserver | undefined;
    effect(() => {
      const pinned = this.pinned()?.nativeElement;
      observer?.disconnect();
      const view = this.document.defaultView;
      if (!pinned || !view || !('ResizeObserver' in view)) {
        return;
      }
      observer = new view.ResizeObserver(([entry]) =>
        this.pinnedHeight.set(Math.ceil(entry.borderBoxSize?.[0]?.blockSize ?? 0) + 8),
      );
      observer.observe(pinned);
    });

    const clock = setInterval(() => this.now.set(Date.now()), 10_000);
    // Closing the tab releases the lock at once instead of when it expires.
    const view = this.document.defaultView;
    const leave = () => {
      const editing = this.editing();
      if (editing) {
        this.api.releaseCueOnExit(editing.cueId);
      }
    };
    // Back from the browser's page cache: take the lock back to keep the draft.
    const back = (event: PageTransitionEvent) => {
      const editing = this.editing();
      if (event.persisted && editing) {
        void this.renew(editing.cueId);
      }
    };
    view?.addEventListener('pagehide', leave);
    view?.addEventListener('pageshow', back);
    inject(DestroyRef).onDestroy(() => {
      view?.removeEventListener('pagehide', leave);
      view?.removeEventListener('pageshow', back);
      clearInterval(clock);
      observer?.disconnect();
      clearTimeout(this.renewTimer);
      const editing = this.editing();
      if (editing) {
        void this.api.unlockCue(editing.cueId).catch(() => undefined);
      }
    });
  }

  protected time(ms: number): string {
    return formatTimestamp(ms, 'srt');
  }

  protected duration(cue: Cue): string {
    return ((cue.end - cue.start) / 1000).toFixed(2);
  }

  protected lockedByOther(cue: Cue): boolean {
    return isLockedByOther(cue, this.userId(), this.now());
  }

  /** The colour of whoever holds the subtitle, as CSS variables for the `collab` class. */
  protected holderStyle(cue: Cue): Record<string, string> | null {
    return cue.lock ? collaboratorStyle(cue.lock.userId, this.colors()) : null;
  }

  protected collaboratorStyle(userId: string): Record<string, string> {
    return collaboratorStyle(userId, this.colors());
  }

  protected async edit(cue: Cue): Promise<void> {
    const current = this.editing();
    if (!this.canEdit() || this.saving() || current?.cueId === cue.id) {
      return;
    }
    if (current) {
      const left = !hasChanges(current) ? (await this.cancel(), true) : await this.save(false);
      if (!left) {
        return;
      }
    }
    this.selectedId.set(cue.id);
    this.player()?.seek(cue.start);
    try {
      const locked = await this.api.lockCue(cue.id);
      this.cues.update((cues) => upsertCue(cues, locked));
      this.editing.set({
        cueId: locked.id,
        version: locked.version,
        original: locked.text,
        draft: locked.text,
        originalStart: locked.start,
        originalEnd: locked.end,
        start: this.time(locked.start),
        end: this.time(locked.end),
        notice: null,
      });
      this.scheduleRenewal(locked);
      afterNextRender(() => this.focusDraft(), { injector: this.injector });
    } catch (error) {
      this.applyConflict(error);
      toast.error(apiErrorMessage(error));
    }
  }

  /** Selects a subtitle picked on the timeline and scrolls the list to it. */
  protected select(cueId: string): void {
    this.selectedId.set(cueId);
    const cue = this.cues().find((each) => each.id === cueId);
    if (cue) {
      this.player()?.seek(cue.start);
    }
    if (!this.visibleCues().some((cue) => cue.id === cueId)) {
      // A filter or search hides it: show every subtitle so that its row can be seen.
      this.filter.set('all');
      this.search.set('');
    }
    afterNextRender(
      () => {
        const rows = this.document.querySelectorAll<HTMLElement>('[data-cue-row]');
        const row = [...rows].find((each) => each.dataset['cueRow'] === cueId);
        row?.scrollIntoView({ block: 'nearest' });
      },
      { injector: this.injector },
    );
  }

  /**
   * A timing changed on the timeline. The subtitle being edited only gets it in its start and
   * end fields, saved with the rest; any other is locked, saved and released at once, so the
   * same checks apply as when typing the times, and others see it live.
   */
  protected async retime({ cueId, start, end }: Retiming): Promise<void> {
    const editing = this.editing();
    if (editing?.cueId === cueId) {
      this.editing.set({ ...editing, start: this.time(start), end: this.time(end), notice: null });
      return;
    }
    const cue = this.cues().find((each) => each.id === cueId);
    if (!cue || !this.canEdit() || this.lockedByOther(cue) || this.retiming().has(cueId)) {
      return;
    }
    const pending = (change: (map: Map<string, { start: number; end: number }>) => void) =>
      this.retiming.update((map) => {
        const next = new Map(map);
        change(next);
        return next;
      });
    pending((map) => map.set(cueId, { start, end }));
    let locked = false;
    try {
      const lockedCue = await this.api.lockCue(cueId);
      locked = true;
      this.cues.update((cues) => upsertCue(cues, lockedCue));
      const saved = await this.api.updateCue(cueId, {
        version: lockedCue.version,
        start,
        end,
        release: true,
      });
      locked = false;
      this.cues.update((cues) => upsertCue(cues, saved));
    } catch (error) {
      this.applyConflict(error);
      toast.error(apiErrorMessage(error));
      if (locked) {
        await this.api
          .unlockCue(cueId)
          .then((released) => this.cues.update((cues) => upsertCue(cues, released)))
          .catch(() => undefined);
      }
    } finally {
      pending((map) => map.delete(cueId));
    }
  }

  protected setDraft(value: string): void {
    this.editing.update((editing) => editing && { ...editing, draft: value });
  }

  protected setTiming(edge: 'start' | 'end', value: string): void {
    this.editing.update((editing) => editing && { ...editing, [edge]: value, notice: null });
  }

  protected draftDuration(): string | null {
    const timing = this.draftTiming();
    return timing && !('error' in timing) ? ((timing.end - timing.start) / 1000).toFixed(2) : null;
  }

  protected startOf(cue: Cue): string {
    return $localize`:@@editor.startOf:Start of subtitle ${this.positions().get(cue.id)}:position:`;
  }

  protected endOf(cue: Cue): string {
    return $localize`:@@editor.endOf:End of subtitle ${this.positions().get(cue.id)}:position:`;
  }

  protected async save(next: boolean, retried = false): Promise<boolean> {
    const editing = this.editing();
    if (!editing || (this.saving() && !retried)) {
      return false;
    }
    const timing = readTiming(editing.start, editing.end);
    if ('error' in timing) {
      this.setNotice(timing.error);
      return false;
    }
    const retimed = timing.start !== editing.originalStart || timing.end !== editing.originalEnd;
    this.saving.set(true);
    try {
      const saved = await this.api.updateCue(editing.cueId, {
        version: editing.version,
        text: editing.draft,
        ...(retimed ? { start: timing.start, end: timing.end } : {}),
        release: true,
      });
      this.cues.update((cues) => upsertCue(cues, saved));
      this.stopEditing();
      if (next) {
        const visible = this.visibleCues();
        const following = visible[visible.findIndex((cue) => cue.id === saved.id) + 1];
        if (following && !this.lockedByOther(following)) {
          this.saving.set(false);
          void this.edit(following);
        }
      }
      return true;
    } catch (error) {
      const retry = await this.recoverFromSaveError(editing, error);
      return retry && !retried ? this.save(next, true) : false;
    } finally {
      this.saving.set(false);
    }
  }

  protected async cancel(): Promise<void> {
    const editing = this.editing();
    if (!editing) {
      return;
    }
    this.stopEditing();
    try {
      const released = await this.api.unlockCue(editing.cueId);
      this.cues.update((cues) => upsertCue(cues, released));
    } catch {
      return;
    }
  }

  protected onSearchKeydown(event: KeyboardEvent, input: HTMLInputElement): void {
    if (event.key === 'Escape' && input.value) {
      event.preventDefault();
      input.value = '';
      this.search.set('');
    }
  }

  protected onDraftKeydown(event: KeyboardEvent): void {
    const modifier = event.ctrlKey || event.metaKey;
    if (event.key === 'Escape') {
      event.preventDefault();
      void this.cancel();
    } else if (modifier && event.key === 'Enter') {
      event.preventDefault();
      void this.save(true);
    } else if (modifier && event.key.toLowerCase() === 's') {
      event.preventDefault();
      void this.save(false);
    }
  }

  protected async releaseLock(cue: Cue): Promise<void> {
    try {
      const released = await this.api.unlockCue(cue.id);
      this.cues.update((cues) => upsertCue(cues, released));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  protected async changeStatus(status: TranslationStatus): Promise<void> {
    const translation = this.translation();
    if (!translation || this.busy()) {
      return;
    }
    if (this.editing() && !(await this.save(false))) {
      return;
    }
    this.busy.set(true);
    try {
      const updated = await this.api.setStatus(translation.id, status);
      this.translation.set(updated);
      toast.success(
        $localize`:@@editor.statusChanged:Translation is now ${STATUS_LABELS[updated.status].toLowerCase()}:status:`,
      );
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected chooseFile(): void {
    this.fileInput()?.nativeElement.click();
  }

  protected fileChosen(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (!file) {
      return;
    }
    if (this.cues().length > 0) {
      this.pendingImport.set(file);
    } else {
      void this.importFile(file);
    }
  }

  protected async importFile(file: File): Promise<void> {
    const translation = this.translation();
    this.pendingImport.set(null);
    if (!translation) {
      return;
    }
    await this.cancel();
    this.busy.set(true);
    try {
      const result = await this.api.importCues(translation.id, file);
      const warnings = result.warnings.length;
      const details = result.warnings
        .slice(0, 3)
        .map(
          (warning) =>
            $localize`:@@editor.importWarning:line ${warning.line}:line:: ${warning.message}:message:`,
        )
        .join('; ');
      toast.success(
        $localize`:@@editor.imported:Imported ${result.imported}:count: subtitles from ${file.name}:file:`,
        {
          description: warnings
            ? $localize`:@@editor.importSkipped:Skipped problems (${warnings}:count:): ${details}:details:`
            : undefined,
        },
      );
      await this.reloadCues();
    } catch (error) {
      toast.error(
        apiErrorMessage(
          error,
          $localize`:@@editor.importFailed:Could not import ${file.name}:file:.`,
        ),
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async download(format: SubtitleFormat, content: 'text' | 'source'): Promise<void> {
    const translation = this.translation();
    if (!translation) {
      return;
    }
    try {
      const { blob, filename } = await this.api.exportFile(translation.id, format, content);
      saveFile(this.document, blob, filename);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  private async load(id: string): Promise<void> {
    const attempt = ++this.loads;
    this.pendingEvents = [];
    this.loading.set(true);
    this.loadError.set(null);
    try {
      const translation = await this.api.translation(id);
      const [project, media, cues] = await Promise.all([
        this.api.project(translation.projectId),
        this.api.media(translation.mediaId),
        this.api.cues(id),
      ]);
      if (attempt !== this.loads) {
        return;
      }
      this.translation.set(translation);
      this.project.set(project);
      this.media.set(media);
      this.cues.set(sortCues(cues));
      const pending = this.pendingEvents ?? [];
      this.pendingEvents = null;
      pending.forEach((apply) => apply());
    } catch (error) {
      if (attempt !== this.loads) {
        return;
      }
      this.pendingEvents = null;
      this.loadError.set(
        apiErrorMessage(
          error,
          $localize`:@@errors.translationNotFound:This translation does not exist or you are not a member of its project.`,
        ),
      );
    } finally {
      if (attempt === this.loads) {
        this.loading.set(false);
      }
    }
  }

  /** Realtime changes that arrive while the subtitles load wait for the list they change. */
  private whenLoaded(apply: () => void): void {
    if (this.pendingEvents) {
      this.pendingEvents.push(apply);
    } else {
      apply();
    }
  }

  private async reloadCues(reason?: string): Promise<void> {
    const id = this.translation()?.id;
    if (!id) {
      return;
    }
    if (this.editing()) {
      this.stopEditing();
      if (reason) {
        toast.info(reason);
      }
    }
    try {
      this.cues.set(sortCues(await this.api.cues(id)));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  private receive(cue: Cue): void {
    this.cues.update((cues) => upsertCue(cues, cue));
    const editing = this.editing();
    if (editing?.cueId === cue.id && cue.lock?.userId !== this.userId()) {
      this.editing.set({
        ...editing,
        notice: cue.lock
          ? $localize`:@@editor.takenOver:${cue.lock.name}:name: took over this subtitle. Copy your text before closing.`
          : $localize`:@@editor.lockReleased:Your lock was released. Saving will try to take it back.`,
      });
    }
  }

  private removeLocal(cueId: string): void {
    this.cues.update((cues) => cues.filter((cue) => cue.id !== cueId));
    if (this.editing()?.cueId === cueId) {
      this.stopEditing();
      toast.info($localize`:@@editor.cueDeleted:The subtitle you were editing was deleted.`);
    }
  }

  private statusChanged(status: TranslationStatus): void {
    this.translation.update((translation) => translation && { ...translation, status });
    if (this.editing() && !this.canEdit()) {
      this.stopEditing();
      toast.info(
        $localize`:@@editor.statusChangedLive:The translation is now ${STATUS_LABELS[status].toLowerCase()}:status:.`,
      );
    }
  }

  private applyConflict(error: unknown): Cue | null {
    const latest = conflictCue<Cue>(error);
    if (latest) {
      this.cues.update((cues) => upsertCue(cues, latest));
    }
    return latest;
  }

  private async recoverFromSaveError(editing: Editing, error: unknown): Promise<boolean> {
    const conflict = this.applyConflict(error);
    if (!conflict) {
      toast.error(apiErrorMessage(error));
      return false;
    }
    if (conflict.lock && conflict.lock.userId !== this.userId()) {
      this.setNotice(
        $localize`:@@editor.lockedByOther:${conflict.lock.name}:name: is editing this subtitle. Copy your text before closing.`,
      );
      return false;
    }
    let latest = conflict;
    if (!conflict.lock) {
      try {
        latest = await this.api.lockCue(editing.cueId);
        this.cues.update((cues) => upsertCue(cues, latest));
        this.scheduleRenewal(latest);
      } catch (relockError) {
        this.applyConflict(relockError);
        this.setNotice(apiErrorMessage(relockError));
        return false;
      }
    }
    const emptyText = $localize`:@@editor.emptyText:(empty)`;
    if (latest.version === editing.version) {
      this.setNotice(null);
      return true;
    }
    this.editing.update(
      (current) =>
        current && {
          ...current,
          version: latest.version,
          original: latest.text,
          originalStart: latest.start,
          originalEnd: latest.end,
          notice: $localize`:@@editor.savedMeanwhile:Someone else saved this subtitle meanwhile: “${latest.text || emptyText}:text:”. Check your text and save again.`,
        },
    );
    return false;
  }

  private setNotice(notice: string | null): void {
    this.editing.update((current) => current && { ...current, notice });
  }

  private stopEditing(): void {
    clearTimeout(this.renewTimer);
    this.editing.set(null);
  }

  private scheduleRenewal(cue: Cue): void {
    clearTimeout(this.renewTimer);
    if (!cue.lock) {
      return;
    }
    const remaining = Date.parse(cue.lock.expiresAt) - Date.now();
    this.renewTimer = setTimeout(() => void this.renew(cue.id), Math.max(5_000, remaining / 2));
  }

  private async renew(cueId: string): Promise<void> {
    if (this.editing()?.cueId !== cueId) {
      return;
    }
    try {
      const renewed = await this.api.lockCue(cueId);
      this.cues.update((cues) => upsertCue(cues, renewed));
      this.scheduleRenewal(renewed);
    } catch (error) {
      this.applyConflict(error);
      this.setNotice(
        apiErrorMessage(error, $localize`:@@errors.lockFirst:Your lock on this subtitle expired.`),
      );
    }
  }

  private focusDraft(): void {
    const element = this.textarea()?.nativeElement;
    if (element) {
      element.focus();
      element.setSelectionRange(element.value.length, element.value.length);
      element.scrollIntoView({ block: 'nearest' });
    }
  }
}

function hasChanges(editing: Editing): boolean {
  return (
    editing.draft !== editing.original ||
    parseTimestamp(editing.start) !== editing.originalStart ||
    parseTimestamp(editing.end) !== editing.originalEnd
  );
}

function readTiming(
  start: string,
  end: string,
): { start: number; end: number } | { error: string } {
  const from = parseTimestamp(start);
  const to = parseTimestamp(end);
  if (from === null || to === null) {
    return {
      error: $localize`:@@editor.badTime:Write times as hours:minutes:seconds,milliseconds, such as 00:01:02,500.`,
    };
  }
  if (to <= from) {
    return { error: $localize`:@@editor.endBeforeStart:The subtitle must end after it starts.` };
  }
  return { start: from, end: to };
}
