// SPDX-License-Identifier: AGPL-3.0-only
import { DOCUMENT } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import {
  DEFAULT_QC_RULES,
  checkCues,
  formatTimestamp,
  serializeSrt,
  type QcIssue,
} from '@pautado/subtitles';
import { saveFile } from '../core/download';
import type { TranslationStatus } from '../core/models';
import { STATUS_LABELS } from '../core/roles';
import { draftStats, qcLabel, transitionLabel } from '../editor/cue-utils';

interface DemoCue {
  start: number;
  end: number;
  source: string;
  text: string;
}

export const DEMO_CUES: readonly DemoCue[] = [
  {
    start: 700,
    end: 3300,
    source: 'Did you hear that?\nSomeone is on the roof.',
    text: '¿Has oído eso?\nHay alguien en el tejado.',
  },
  {
    start: 3400,
    end: 5000,
    source: "Stay here. I'll take a look.",
    text: 'Quédate aquí, que voy a subir un momento a echar un vistazo.',
  },
  {
    start: 5300,
    end: 7800,
    source: 'Wait! At least take the torch.',
    text: '',
  },
];

const NEXT: Record<TranslationStatus, TranslationStatus[]> = {
  in_progress: ['in_review'],
  in_review: ['approved', 'in_progress'],
  approved: ['in_review'],
};

@Component({
  selector: 'pau-subtitle-demo',
  imports: [HlmBadgeImports, HlmButtonImports, HlmTextareaImports],
  templateUrl: './subtitle-demo.html',
})
export class SubtitleDemo {
  private readonly document = inject(DOCUMENT);

  protected readonly rules = DEFAULT_QC_RULES;
  protected readonly statusLabels = STATUS_LABELS;
  protected readonly cues = signal<DemoCue[]>(DEMO_CUES.map((cue) => ({ ...cue })));
  protected readonly status = signal<TranslationStatus>('in_progress');

  protected readonly editable = computed(() => this.status() === 'in_progress');
  protected readonly transitions = computed(() =>
    NEXT[this.status()].map((to) => ({ to, label: transitionLabel(this.status(), to) })),
  );
  protected readonly stats = computed(() =>
    this.cues().map((cue) => draftStats(cue.text, cue.start, cue.end, this.rules)),
  );
  protected readonly issues = computed(() => {
    const byCue: QcIssue[][] = this.cues().map(() => []);
    for (const issue of checkCues(this.cues(), this.rules)) {
      if (issue.code !== 'empty') {
        byCue[issue.cue]?.push(issue);
      }
    }
    return byCue;
  });
  protected readonly translated = computed(
    () => this.cues().filter((cue) => cue.text.trim() !== '').length,
  );

  protected setText(index: number, text: string): void {
    this.cues.update((cues) => cues.map((cue, i) => (i === index ? { ...cue, text } : cue)));
  }

  protected changeStatus(to: TranslationStatus): void {
    this.status.set(to);
  }

  protected reset(): void {
    this.cues.set(DEMO_CUES.map((cue) => ({ ...cue })));
    this.status.set('in_progress');
  }

  protected download(): void {
    const text = serializeSrt(this.cues());
    saveFile(
      this.document,
      new Blob([text], { type: 'application/x-subrip' }),
      'pautado-demo.es.srt',
    );
  }

  protected time(ms: number): string {
    return formatTimestamp(ms, 'srt');
  }

  protected label(issue: QcIssue): string {
    return qcLabel(issue);
  }

  protected translationOf(position: number): string {
    return $localize`:@@editor.translationOf:Translation of subtitle ${position}:position:`;
  }
}
