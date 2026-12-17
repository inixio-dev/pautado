// SPDX-License-Identifier: AGPL-3.0-only
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { formatTimestamp, type QcIssue } from '@pautado/subtitles';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { collaboratorStyle, type ColorAssignment } from '../core/collaborators';
import type { Cue } from '../core/models';
import { isLockedByOther, isTranslated, qcLabel, sortCues } from './cue-utils';
import {
  BIG_NUDGE_MS,
  NUDGE_MS,
  ZOOM_WINDOWS_MS,
  type Edge,
  blockText,
  cuesInWindow,
  placeCues,
  retime,
  rulerLabel,
  snapTargets,
  tickStep,
  ticks,
  timelineLength,
} from './timeline-utils';

/** Height of a lane in pixels; the template sizes blocks and the track with it. */
const LANE_HEIGHT = 28;
/** How close, in pixels, an edge must come to a neighbour's to stop on it. */
const SNAP_PX = 8;
/** How far, in pixels, the pointer must move before a press becomes a drag. */
const DRAG_PX = 3;
/** Keyboard nudges are saved once the keys rest this long. */
const NUDGE_SAVE_MS = 700;

/** A new timing for a subtitle, picked on the timeline. */
export interface Retiming {
  cueId: string;
  start: number;
  end: number;
}

interface Drag {
  cueId: string;
  edge: Edge;
  pointerId: number;
  x: number;
  timing: { start: number; end: number };
  moved: boolean;
}

/** Zoom 0 shows the whole file; the rest are the windows in ZOOM_WINDOWS_MS. */
const DEFAULT_ZOOM = ZOOM_WINDOWS_MS.indexOf(60_000) + 1;

/**
 * The subtitles of a translation drawn against time. Only the blocks in the visible window
 * are in the page, so long files stay fast. It reports the cue people pick; the editor
 * decides what selecting it means.
 */
@Component({
  selector: 'pau-timeline',
  imports: [HlmButtonImports],
  templateUrl: './timeline.html',
})
export class Timeline {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly viewport = viewChild.required<ElementRef<HTMLDivElement>>('viewport');

  readonly cues = input.required<Cue[]>();
  readonly issues = input.required<Map<string, QcIssue[]>>();
  readonly positions = input.required<Map<string, number>>();
  readonly selectedId = input<string | null>(null);
  readonly userId = input<string | undefined>(undefined);
  /** The colours of the project's members, from assignColors. */
  readonly colors = input<ColorAssignment>(new Map());
  readonly now = input.required<number>();
  /** Where the playhead stands, in milliseconds, or null to hide it. */
  readonly playhead = input<number | null>(null);
  /** Whether the current user may change timings in this translation. */
  readonly editable = input(false);
  /** The project's minimum gap between subtitles: edges also stop that far from neighbours. */
  readonly minGap = input(0);
  /** Timings not saved yet (being typed or on their way), shown instead of the saved ones. */
  readonly overrides = input<ReadonlyMap<string, { start: number; end: number }>>(new Map());
  readonly picked = output<string>();
  /** A timing changed by dragging or with the keyboard, for the editor to save. */
  readonly retimed = output<Retiming>();

  /** The timing being dragged or nudged, before it is handed to the editor. */
  protected readonly preview = signal<Retiming | null>(null);
  private drag: Drag | null = null;
  /** A drag ends with a click on the block: this one does not select anything. */
  private swallowClick = false;
  private nudgeTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly laneHeight = LANE_HEIGHT;
  protected readonly edges = ['start', 'end'] as const;
  protected readonly rulerHeight = 20;
  /**
   * Stripes in the holder's colour on the blocks someone else holds; with the dashed border
   * and their name, a lock does not rely on colour alone.
   */
  protected readonly lockedPattern =
    'repeating-linear-gradient(135deg, transparent 0 6px, color-mix(in oklab, var(--collab) 22%, transparent) 6px 8px)';
  /** Measured by a ResizeObserver; the fallback keeps it usable where nothing is laid out. */
  protected readonly width = signal(800);
  protected readonly scrollLeft = signal(0);
  protected readonly zoom = signal(DEFAULT_ZOOM);
  /** The cue under the pointer or keyboard focus, described under the track. */
  protected readonly pointed = signal<string | null>(null);

  /** The cues with the timings not saved yet, in order. */
  private readonly timed = computed(() => {
    const overrides = this.overrides();
    if (overrides.size === 0) {
      return this.cues();
    }
    return sortCues(
      this.cues().map((cue) => {
        const timing = overrides.get(cue.id);
        return timing ? { ...cue, ...timing } : cue;
      }),
    );
  });
  protected readonly length = computed(() => timelineLength(this.timed()));
  protected readonly windowMs = computed(() => {
    const zoom = this.zoom();
    return zoom === 0 ? this.length() : Math.min(ZOOM_WINDOWS_MS[zoom - 1], this.length());
  });
  /** Pixels per millisecond. */
  protected readonly scale = computed(() => this.width() / this.windowMs());
  protected readonly trackWidth = computed(() => Math.ceil(this.length() * this.scale()));
  private readonly placed = computed(() => placeCues(this.timed()));
  protected readonly lanes = computed(
    () => Math.max(0, ...this.placed().map(({ lane }) => lane)) + 1,
  );
  private readonly from = computed(() => this.scrollLeft() / this.scale());
  private readonly to = computed(() => (this.scrollLeft() + this.width()) / this.scale());
  /** The blocks to draw: the visible window and half a screen on each side. */
  protected readonly shown = computed(() => {
    const margin = this.windowMs() / 2;
    const shown = cuesInWindow(this.placed(), this.from() - margin, this.to() + margin);
    // The selected block stays in the page, so that keyboard focus never gets lost.
    const selected = this.selectedId();
    if (selected && !shown.some(({ cue }) => cue.id === selected)) {
      const kept = this.placed().find(({ cue }) => cue.id === selected);
      return kept ? [...shown, kept] : shown;
    }
    return shown;
  });
  /** The one block reached with Tab; arrow keys move from there. */
  protected readonly tabStop = computed(() => {
    const selected = this.selectedId();
    const shown = this.shown();
    return shown.some(({ cue }) => cue.id === selected)
      ? selected
      : (shown.find(({ cue }) => cue.end > this.from())?.cue.id ?? null);
  });
  protected readonly ticks = computed(() => {
    const step = tickStep(this.windowMs());
    return ticks(this.from(), this.to(), step).map((time) => ({ time, label: rulerLabel(time) }));
  });
  /** Whether the whole file fits, at the whole-file zoom or one wider than the file. */
  protected readonly showsAll = computed(() => this.windowMs() >= this.length());
  /** Whether a closer zoom would show less than the whole file. */
  protected readonly canZoomIn = computed(
    () => this.zoom() < ZOOM_WINDOWS_MS.length && ZOOM_WINDOWS_MS.at(-1)! < this.length(),
  );
  protected readonly zoomLabel = computed(() => {
    if (this.showsAll()) {
      return $localize`:@@timeline.wholeFile:Whole file`;
    }
    const window = this.windowMs();
    return window >= 60_000
      ? $localize`:@@timeline.minutes:${window / 60_000}:count: min`
      : $localize`:@@timeline.seconds:${window / 1_000}:count: s`;
  });
  protected readonly described = computed(() => {
    const id = this.pointed() ?? this.selectedId();
    return id ? (this.timed().find((cue) => cue.id === id) ?? null) : null;
  });

  constructor() {
    afterNextRender(() => {
      const element = this.viewport().nativeElement;
      const view = element.ownerDocument.defaultView;
      if (!view || !('ResizeObserver' in view)) {
        return;
      }
      const observer = new view.ResizeObserver(([entry]) => {
        if (entry.contentRect.width > 0) {
          this.width.set(entry.contentRect.width);
        }
      });
      observer.observe(element);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    this.destroyRef.onDestroy(() => clearTimeout(this.nudgeTimer));

    // Page along with the playhead when playback leaves the window.
    effect(() => {
      const at = this.playhead();
      untracked(() => {
        if (at !== null && (at < this.from() || at > this.to())) {
          this.scrollTo(at * this.scale() - this.width() * 0.1);
        }
      });
    });

    // Bring the selected block into view, wherever it was picked.
    effect(() => {
      const id = this.selectedId();
      untracked(() => {
        const cue = id && this.timed().find((each) => each.id === id);
        if (cue) {
          this.reveal(cue);
        }
      });
    });
  }

  protected left(ms: number): number {
    return ms * this.scale();
  }

  /** Where a block is drawn: where it is being dragged to, or its timing. */
  protected timing(cue: Cue): { start: number; end: number } {
    const preview = this.preview();
    return preview?.cueId === cue.id ? preview : cue;
  }

  protected blockWidth(cue: Cue): number {
    const { start, end } = this.timing(cue);
    return Math.max(3, (end - start) * this.scale());
  }

  /** Whether the current user can drag this block: they can edit and nobody else holds it. */
  protected canRetime(cue: Cue): boolean {
    return this.editable() && !this.lockedByOther(cue);
  }

  protected blockText = blockText;

  protected isTranslated = isTranslated;

  protected holderStyle(cue: Cue): Record<string, string> | null {
    return cue.lock ? collaboratorStyle(cue.lock.userId, this.colors()) : null;
  }

  protected lockedByOther(cue: Cue): boolean {
    return isLockedByOther(cue, this.userId(), this.now());
  }

  protected severity(cue: Cue): 'error' | 'warning' | null {
    const issues = this.issues().get(cue.id);
    if (!issues) {
      return null;
    }
    return issues.some((issue) => issue.severity === 'error') ? 'error' : 'warning';
  }

  /**
   * Everything the block shows, in words: its accessible name. The visible text starts the
   * same way, so what people see is what they can say to pick it.
   */
  protected describe(cue: Cue): string {
    const parts = [
      $localize`:@@timeline.block:Subtitle ${this.positions().get(cue.id)}:position:, ${this.time(cue.start)}:start: to ${this.time(cue.end)}:end:`,
      isTranslated(cue)
        ? cue.text
        : $localize`:@@timeline.untranslated:Not translated yet. Original: ${cue.source}:text:`,
      ...this.notes(cue),
    ];
    return parts.join('. ');
  }

  /** Who holds the subtitle and what is wrong with it. */
  protected notes(cue: Cue): string[] {
    const notes = (this.issues().get(cue.id) ?? []).map(qcLabel);
    if (this.lockedByOther(cue)) {
      notes.unshift($localize`:@@timeline.isEditing:${cue.lock?.name}:name: is editing`);
    }
    return notes;
  }

  protected time(ms: number): string {
    return formatTimestamp(ms, 'srt');
  }

  protected onScroll(): void {
    this.scrollLeft.set(this.viewport().nativeElement.scrollLeft);
  }

  protected zoomBy(step: number): void {
    const fits = (zoom: number) => zoom === 0 || ZOOM_WINDOWS_MS[zoom - 1] >= this.length();
    let zoom = this.zoom();
    if (step > 0) {
      // Skip the windows that would still show the whole file.
      do {
        zoom++;
      } while (zoom < ZOOM_WINDOWS_MS.length && fits(zoom));
      if (fits(zoom)) {
        return;
      }
    } else {
      if (this.showsAll()) {
        return;
      }
      zoom = fits(zoom - 1) ? 0 : zoom - 1;
    }
    // Zoom around the selected block when it is on screen, or the middle of the window.
    const selected = this.timed().find((cue) => cue.id === this.selectedId());
    const anchor =
      selected && selected.end > this.from() && selected.start < this.to()
        ? selected.start
        : (this.from() + this.to()) / 2;
    const ratio = (anchor - this.from()) / (this.to() - this.from());
    this.zoom.set(zoom);
    this.scrollTo(anchor * this.scale() - ratio * this.width());
  }

  protected onWheel(event: WheelEvent): void {
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      this.zoomBy(event.deltaY < 0 ? 1 : -1);
    }
  }

  protected onKeydown(event: KeyboardEvent, cue: Cue): void {
    if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      this.nudge(event, cue, 'both');
      return;
    }
    const cues = this.timed();
    const index = cues.findIndex((each) => each.id === cue.id);
    let next: Cue | undefined;
    switch (event.key) {
      case 'ArrowLeft':
        next = cues[index - 1];
        break;
      case 'ArrowRight':
        next = cues[index + 1];
        break;
      case 'Home':
        next = cues[0];
        break;
      case 'End':
        next = cues.at(-1);
        break;
      case '+':
      case '=':
        event.preventDefault();
        this.zoomBy(1);
        return;
      case '-':
        event.preventDefault();
        this.zoomBy(-1);
        return;
      default:
        return;
    }
    event.preventDefault();
    if (next) {
      this.pick(next, true);
    }
  }

  protected onClick(cue: Cue): void {
    if (this.swallowClick) {
      this.swallowClick = false;
      return;
    }
    this.pick(cue);
  }

  /** Arrow keys on an edge handle move that edge; Shift moves it further. */
  protected onHandleKeydown(event: KeyboardEvent, cue: Cue, edge: Edge): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      this.nudge(event, cue, edge);
    } else if (event.key === 'Escape' && this.preview()) {
      event.preventDefault();
      clearTimeout(this.nudgeTimer);
      this.preview.set(null);
    }
  }

  /** Saves keyboard nudges as soon as focus leaves the block or its handles. */
  protected onFocusOut(): void {
    if (!this.drag && this.preview()) {
      this.commit();
    }
  }

  protected onPointerDown(event: PointerEvent, cue: Cue, edge: Edge): void {
    // Only the selected block moves, so that clicking another one just selects it.
    if (
      event.button !== 0 ||
      !this.canRetime(cue) ||
      (edge === 'both' && cue.id !== this.selectedId())
    ) {
      return;
    }
    event.stopPropagation();
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
    this.drag = {
      cueId: cue.id,
      edge,
      pointerId: event.pointerId,
      x: event.clientX,
      timing: { ...this.timing(cue) },
      moved: edge !== 'both',
    };
  }

  protected onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    const pixels = event.clientX - drag.x;
    if (!drag.moved && Math.abs(pixels) < DRAG_PX) {
      return;
    }
    drag.moved = true;
    const scale = this.scale();
    const targets = snapTargets(
      this.placed(),
      drag.cueId,
      this.from() - this.windowMs(),
      this.to() + this.windowMs(),
      this.minGap(),
    );
    const playhead = this.playhead();
    if (playhead !== null) {
      targets.push(playhead);
    }
    const timing = retime(
      drag.timing,
      drag.edge,
      pixels / scale,
      this.length(),
      targets,
      SNAP_PX / scale,
    );
    this.preview.set({ cueId: drag.cueId, ...timing });
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      return;
    }
    this.drag = null;
    if (drag.moved) {
      this.swallowClick = true;
      this.commit();
    }
  }

  protected onPointerCancel(): void {
    this.drag = null;
    this.preview.set(null);
  }

  protected handleLabel(cue: Cue, edge: 'start' | 'end'): string {
    const position = this.positions().get(cue.id);
    return edge === 'start'
      ? $localize`:@@timeline.startHandle:Move the start of subtitle ${position}:position:`
      : $localize`:@@timeline.endHandle:Move the end of subtitle ${position}:position:`;
  }

  private nudge(event: KeyboardEvent, cue: Cue, edge: Edge): void {
    event.preventDefault();
    if (!this.canRetime(cue)) {
      return;
    }
    const step = (event.shiftKey ? BIG_NUDGE_MS : NUDGE_MS) * (event.key === 'ArrowLeft' ? -1 : 1);
    const timing = retime(this.timing(cue), edge, step, this.length());
    this.preview.set({ cueId: cue.id, ...timing });
    this.reveal({ ...cue, ...timing });
    clearTimeout(this.nudgeTimer);
    this.nudgeTimer = setTimeout(() => this.commit(), NUDGE_SAVE_MS);
  }

  /** Hands the new timing to the editor, which shows it from then on through `overrides`. */
  private commit(): void {
    clearTimeout(this.nudgeTimer);
    const preview = this.preview();
    this.preview.set(null);
    const cue = preview && this.timed().find((each) => each.id === preview.cueId);
    if (preview && cue && (cue.start !== preview.start || cue.end !== preview.end)) {
      this.retimed.emit(preview);
    }
  }

  protected pick(cue: Cue, keepFocus = false): void {
    this.picked.emit(cue.id);
    if (keepFocus) {
      this.pointed.set(cue.id);
      afterNextRender(() => this.blockElement(cue.id)?.focus({ preventScroll: true }), {
        injector: this.injector,
      });
    }
  }

  private reveal(cue: { start: number; end: number }): void {
    const from = this.from();
    const to = this.to();
    if (cue.start >= from && cue.end <= to) {
      return;
    }
    const middle = (cue.start + Math.min(cue.end, cue.start + this.windowMs())) / 2;
    this.scrollTo(middle * this.scale() - this.width() / 2);
  }

  private scrollTo(left: number): void {
    const clamped = Math.max(0, Math.min(left, this.trackWidth() - this.width()));
    this.scrollLeft.set(clamped);
    afterNextRender(
      () => {
        this.viewport().nativeElement.scrollLeft = clamped;
      },
      { injector: this.injector },
    );
  }

  private blockElement(id: string): HTMLElement | null {
    const blocks = this.viewport().nativeElement.querySelectorAll<HTMLElement>('[data-cue-id]');
    return [...blocks].find((block) => block.dataset['cueId'] === id) ?? null;
  }
}
