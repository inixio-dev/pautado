// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject, resource, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { toast } from '@spartan-ng/brain/sonner';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import type { Media } from '../core/models';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { optionalText } from '../shared/forms';
import { ProjectContext } from './project-context';

export interface MediaGroup {
  name: string;
  items: Media[];
}

export function groupMedia(media: Media[]): MediaGroup[] {
  const sorted = [...media].sort(
    (a, b) =>
      (a.group ?? '').localeCompare(b.group ?? '', undefined, { numeric: true }) ||
      (a.order ?? Number.MAX_SAFE_INTEGER) - (b.order ?? Number.MAX_SAFE_INTEGER) ||
      a.title.localeCompare(b.title, undefined, { numeric: true }),
  );
  const groups = new Map<string, Media[]>();
  for (const item of sorted) {
    const name = item.group ?? '';
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups].map(([name, items]) => ({ name, items }));
}

@Component({
  selector: 'pau-project-media',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ConfirmDialog,
    HlmButtonImports,
    HlmDialogImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSkeletonImports,
  ],
  templateUrl: './project-media.html',
})
export class ProjectMedia {
  private readonly api = inject(ApiService);
  protected readonly context = inject(ProjectContext);

  protected readonly media = resource({
    params: () => this.context.project()?.id,
    loader: ({ params }) => this.api.mediaList(params),
  });
  protected readonly groups = computed(() =>
    this.media.hasValue() ? groupMedia(this.media.value()) : [],
  );
  protected readonly loadError = computed(() => apiErrorMessage(this.media.error()));
  protected readonly groupNames = computed(() =>
    this.groups()
      .map((group) => group.name)
      .filter(Boolean),
  );

  protected readonly editing = signal<Media | 'new' | null>(null);
  protected readonly deleting = signal<Media | null>(null);
  protected readonly deleteTitle = computed(
    () => $localize`:@@media.deleteTitle:Delete “${this.deleting()?.title ?? ''}:title:”?`,
  );
  protected readonly deleteDescription = $localize`:@@media.deleteDescription:Its translations and every subtitle in them will be deleted too. This cannot be undone.`;
  protected readonly deleteLabel = $localize`:@@common.delete:Delete`;
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    title: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200)],
    }),
    group: new FormControl('', { nonNullable: true, validators: [Validators.maxLength(120)] }),
    order: new FormControl<number | null>(null, { validators: [Validators.pattern(/^-?\d+$/)] }),
  });

  protected openEditor(media: Media | 'new'): void {
    this.error.set(null);
    this.form.reset(
      media === 'new'
        ? { title: '', group: '', order: null }
        : { title: media.title, group: media.group ?? '', order: media.order ?? null },
    );
    this.editing.set(media);
  }

  protected async save(): Promise<void> {
    const target = this.editing();
    const projectId = this.context.project()?.id;
    if (!target || !projectId) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    const { title, group, order } = this.form.getRawValue();
    const input = {
      title: title.trim(),
      group: optionalText(group),
      order: order === null || `${order}` === '' ? undefined : Number(order),
    };
    this.saving.set(true);
    this.error.set(null);
    try {
      if (target === 'new') {
        await this.api.createMedia(projectId, input);
      } else {
        await this.api.updateMedia(target.id, { ...input, group: input.group ?? '' });
      }
      this.editing.set(null);
      this.media.reload();
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async remove(): Promise<void> {
    const target = this.deleting();
    this.deleting.set(null);
    if (!target) {
      return;
    }
    try {
      await this.api.deleteMedia(target.id);
      toast.success($localize`:@@media.deleted:Deleted “${target.title}:title:”`);
      this.media.reload();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }
}
