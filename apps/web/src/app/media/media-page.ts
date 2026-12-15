// SPDX-License-Identifier: AGPL-3.0-only
import { DOCUMENT, Component, computed, inject, input, resource, signal } from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmDropdownMenuImports } from '@spartan-ng/helm/dropdown-menu';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { saveFile } from '../core/download';
import { apiErrorMessage } from '../core/errors';
import { COMMON_LANGUAGES, LANGUAGE_TAG, languageName } from '../core/languages';
import type { SubtitleFormat, Translation } from '../core/models';
import { STATUS_LABELS, hasRole, roleIn } from '../core/roles';
import { ConfirmDialog } from '../shared/confirm-dialog';

function differentLanguages(group: AbstractControl): ValidationErrors | null {
  const { sourceLang, targetLang } = group.value as { sourceLang: string; targetLang: string };
  return sourceLang.trim() && sourceLang.trim() === targetLang.trim()
    ? { sameLanguage: true }
    : null;
}

export function progressPercent(translation: Translation): number {
  const { total, translated } = translation.progress;
  return total === 0 ? 0 : Math.floor((translated / total) * 100);
}

@Component({
  selector: 'pau-media-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    ConfirmDialog,
    HlmBadgeImports,
    HlmButtonImports,
    HlmDialogImports,
    HlmDropdownMenuImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSkeletonImports,
  ],
  templateUrl: './media-page.html',
})
export class MediaPage {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly document = inject(DOCUMENT);

  readonly mediaId = input.required<string>();

  protected readonly media = resource({
    params: () => this.mediaId(),
    loader: ({ params }) => this.api.media(params),
  });
  protected readonly project = resource({
    params: () => (this.media.hasValue() ? this.media.value().projectId : undefined),
    loader: ({ params }) => this.api.project(params),
  });
  protected readonly translations = resource({
    params: () => this.mediaId(),
    loader: ({ params }) => this.api.translations(params),
  });

  protected readonly role = computed(() =>
    roleIn(this.project.hasValue() ? this.project.value() : undefined, this.session.user()?.id),
  );
  protected readonly canCreate = computed(() => hasRole(this.role(), 'reviewer'));
  protected readonly isOwner = computed(() => hasRole(this.role(), 'owner'));
  protected readonly loadError = computed(() => {
    const error = this.media.error() ?? this.translations.error();
    return error
      ? apiErrorMessage(
          error,
          $localize`:@@errors.mediaMissing:This media does not exist or you are not a member of its project.`,
        )
      : null;
  });

  protected readonly statusLabels = STATUS_LABELS;
  protected readonly languages = COMMON_LANGUAGES;
  protected readonly languageName = languageName;
  protected readonly progressPercent = progressPercent;

  protected readonly creating = signal(false);
  protected readonly deleting = signal<Translation | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup(
    {
      sourceLang: new FormControl('en', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(LANGUAGE_TAG)],
      }),
      targetLang: new FormControl('es', {
        nonNullable: true,
        validators: [Validators.required, Validators.pattern(LANGUAGE_TAG)],
      }),
    },
    { validators: differentLanguages },
  );

  protected openCreate(): void {
    this.form.reset({ sourceLang: 'en', targetLang: 'es' });
    this.error.set(null);
    this.creating.set(true);
  }

  protected async create(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set(null);
    try {
      const { sourceLang, targetLang } = this.form.getRawValue();
      await this.api.createTranslation(this.mediaId(), {
        sourceLang: sourceLang.trim(),
        targetLang: targetLang.trim(),
      });
      this.creating.set(false);
      this.translations.reload();
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }

  protected async download(
    translation: Translation,
    format: SubtitleFormat,
    content: 'text' | 'source',
  ): Promise<void> {
    try {
      const { blob, filename } = await this.api.exportFile(translation.id, format, content);
      saveFile(this.document, blob, filename);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  protected async remove(): Promise<void> {
    const target = this.deleting();
    this.deleting.set(null);
    if (!target) {
      return;
    }
    try {
      await this.api.deleteTranslation(target.id);
      toast.success($localize`:@@translations.deleted:Translation deleted`);
      this.translations.reload();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }
}
