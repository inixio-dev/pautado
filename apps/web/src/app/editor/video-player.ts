// SPDX-License-Identifier: AGPL-3.0-only
import {
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { visibleText } from '@pautado/subtitles';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import type { Cue } from '../core/models';
import { cueAt, isTranslated } from './cue-utils';

/**
 * Plays a video from the person's own device next to the subtitles. The file is only read
 * by the browser through an object URL: it is never sent anywhere.
 */
@Component({
  selector: 'pau-video-player',
  imports: [HlmButtonImports],
  templateUrl: './video-player.html',
})
export class VideoPlayer {
  private readonly document = inject(DOCUMENT);
  private readonly video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private readonly fileInput = viewChild.required<ElementRef<HTMLInputElement>>('fileInput');
  /** Bumped on every new video, so that a frame callback for an older one stops. */
  private loads = 0;

  /** Sorted by start, as the editor keeps them. */
  readonly cues = input.required<Cue[]>();
  /** The text being typed, shown on the video instead of the saved one. */
  readonly draft = input<{ cueId: string; text: string } | null>(null);
  /** Where playback is, in milliseconds, or null when no video is open. */
  readonly time = output<number | null>();

  protected readonly file = signal<File | null>(null);
  protected readonly url = signal<string | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly dragging = signal(false);
  private readonly current = signal(0);

  private readonly longest = computed(() =>
    this.cues().reduce((max, cue) => Math.max(max, cue.end - cue.start), 0),
  );
  /** The subtitle on screen and the text to draw over the video. */
  protected readonly caption = computed(() => {
    const cue = cueAt(this.cues(), this.current(), this.longest());
    if (!cue) {
      return null;
    }
    const draft = this.draft();
    const text = draft?.cueId === cue.id ? draft.text : cue.text;
    return isTranslated({ text })
      ? { text: visibleText(text), original: false }
      : { text: visibleText(cue.source), original: true };
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => this.revoke());
  }

  /** Moves playback to `ms`, when a video is open. */
  seek(ms: number): void {
    const video = this.video()?.nativeElement;
    if (!video || !this.url()) {
      return;
    }
    video.currentTime = ms / 1000;
    this.update(ms);
  }

  protected videoLabel(file: File): string {
    return $localize`:@@video.label:Video ${file.name}:file:`;
  }

  protected choose(): void {
    this.fileInput().nativeElement.click();
  }

  protected chosen(input: HTMLInputElement): void {
    const file = input.files?.[0];
    input.value = '';
    if (file) {
      this.open(file);
    }
  }

  protected onDragOver(event: DragEvent): void {
    if (event.dataTransfer?.types.includes('Files')) {
      event.preventDefault();
      this.dragging.set(true);
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files[0];
    if (file) {
      this.open(file);
    }
  }

  protected close(): void {
    this.loads++;
    this.revoke();
    this.file.set(null);
    this.error.set(null);
    this.current.set(0);
    this.time.emit(null);
  }

  protected onError(): void {
    this.error.set(
      $localize`:@@video.unsupported:This browser cannot play ${this.file()?.name ?? ''}:file:. Try an MP4 (H.264) or WebM version of the video.`,
    );
  }

  /** Follows playback frame by frame where the browser allows it, otherwise on each paint. */
  protected onPlay(): void {
    const video = this.video()?.nativeElement;
    if (!video) {
      return;
    }
    const load = this.loads;
    const view = this.document.defaultView;
    // Not every browser has it yet, whatever the DOM types say.
    const frames =
      typeof (video as Partial<HTMLVideoElement>).requestVideoFrameCallback === 'function';
    const follow = () => {
      if (load !== this.loads || video.paused || video.ended) {
        return;
      }
      if (frames) {
        video.requestVideoFrameCallback((_now, frame) => {
          this.update(frame.mediaTime * 1000);
          follow();
        });
      } else {
        view?.requestAnimationFrame(() => {
          this.update(video.currentTime * 1000);
          follow();
        });
      }
    };
    follow();
  }

  /** Paused, seeked or between frames: read where the video is. */
  protected sync(): void {
    const video = this.video()?.nativeElement;
    if (video && this.url()) {
      this.update(video.currentTime * 1000);
    }
  }

  private open(file: File): void {
    if (file.type && !file.type.startsWith('video/')) {
      this.error.set(
        $localize`:@@video.notVideo:${file.name}:file: is not a video. Choose an MP4 (H.264) or WebM file.`,
      );
      return;
    }
    this.loads++;
    this.revoke();
    this.file.set(file);
    this.error.set(null);
    this.url.set(URL.createObjectURL(file));
    this.current.set(0);
    this.time.emit(0);
  }

  private update(ms: number): void {
    const rounded = Math.round(ms);
    if (rounded !== this.current()) {
      this.current.set(rounded);
      this.time.emit(rounded);
    }
  }

  private revoke(): void {
    const url = this.url();
    if (url) {
      URL.revokeObjectURL(url);
      this.url.set(null);
    }
  }
}
