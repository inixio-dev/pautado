// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, effect, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { DEFAULT_QC_RULES, type QcRules } from '@pautado/subtitles';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { ProjectContext } from './project-context';

export const QC_FIELDS: {
  key: keyof QcRules;
  label: string;
  hint: string;
  min: number;
  max?: number;
}[] = [
  {
    key: 'maxCps',
    label: $localize`:@@rules.maxCps:Characters per second`,
    hint: $localize`:@@rules.maxCpsHint:Maximum reading speed`,
    min: 1,
    max: 100,
  },
  {
    key: 'maxCpl',
    label: $localize`:@@rules.maxCpl:Characters per line`,
    hint: $localize`:@@rules.maxCplHint:Maximum line length`,
    min: 1,
    max: 200,
  },
  {
    key: 'maxLines',
    label: $localize`:@@rules.maxLines:Lines per subtitle`,
    hint: $localize`:@@rules.maxLinesHint:Maximum number of lines`,
    min: 1,
    max: 10,
  },
  {
    key: 'minDurationMs',
    label: $localize`:@@rules.minDuration:Minimum duration (ms)`,
    hint: $localize`:@@rules.minDurationHint:Shortest time on screen`,
    min: 0,
  },
  {
    key: 'maxDurationMs',
    label: $localize`:@@rules.maxDuration:Maximum duration (ms)`,
    hint: $localize`:@@rules.maxDurationHint:Longest time on screen`,
    min: 1,
  },
  {
    key: 'minGapMs',
    label: $localize`:@@rules.minGap:Minimum gap (ms)`,
    hint: $localize`:@@rules.minGapHint:Between consecutive subtitles`,
    min: 0,
  },
];

function ruleControl(min: number, max?: number) {
  return new FormControl<number>(0, {
    nonNullable: true,
    validators: [
      Validators.required,
      Validators.min(min),
      ...(max === undefined ? [] : [Validators.max(max)]),
      Validators.pattern(/^\d+$/),
    ],
  });
}

@Component({
  selector: 'pau-project-settings',
  imports: [
    ReactiveFormsModule,
    ConfirmDialog,
    HlmButtonImports,
    HlmFieldImports,
    HlmInputImports,
    HlmTextareaImports,
  ],
  templateUrl: './project-settings.html',
})
export class ProjectSettings {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly context = inject(ProjectContext);
  protected readonly qcFields = QC_FIELDS;
  protected readonly defaults = DEFAULT_QC_RULES;

  protected readonly saving = signal(false);
  protected readonly deleting = signal(false);
  protected readonly deleteTitle = computed(
    () => $localize`:@@settings.deleteTitle:Delete ${this.context.project()?.name ?? ''}:project:?`,
  );
  protected readonly deleteDescription = $localize`:@@settings.deleteDescription:Every media, translation and subtitle in it will be deleted. This cannot be undone.`;
  protected readonly deleteLabel = $localize`:@@settings.delete:Delete project`;
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(120)],
    }),
    description: new FormControl('', {
      nonNullable: true,
      validators: [Validators.maxLength(2000)],
    }),
    qcRules: new FormGroup(
      Object.fromEntries(
        QC_FIELDS.map((field) => [field.key, ruleControl(field.min, field.max)]),
      ) as Record<keyof QcRules, FormControl<number>>,
    ),
  });

  constructor() {
    effect(() => {
      const project = this.context.project();
      if (project && this.form.pristine) {
        this.form.reset({
          name: project.name,
          description: project.description ?? '',
          qcRules: project.qcRules,
        });
      }
    });
  }

  protected resetRules(): void {
    this.form.controls.qcRules.setValue({ ...DEFAULT_QC_RULES });
    this.form.controls.qcRules.markAsDirty();
  }

  protected async save(): Promise<void> {
    const project = this.context.project();
    if (!project) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { name, description, qcRules } = this.form.getRawValue();
    this.saving.set(true);
    this.error.set(null);
    try {
      const updated = await this.api.updateProject(project.id, {
        name: name.trim(),
        description: description.trim(),
        qcRules: Object.fromEntries(
          Object.entries(qcRules).map(([key, value]) => [key, Number(value)]),
        ) as Partial<QcRules>,
      });
      this.context.project.set(updated);
      this.form.reset({
        name: updated.name,
        description: updated.description ?? '',
        qcRules: updated.qcRules,
      });
      toast.success($localize`:@@settings.saved:Project saved`);
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const project = this.context.project();
    this.deleting.set(false);
    if (!project) {
      return;
    }
    try {
      await this.api.deleteProject(project.id);
      toast.success($localize`:@@settings.deleted:Deleted ${project.name}:project:`);
      await this.router.navigateByUrl('/projects');
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }
}
