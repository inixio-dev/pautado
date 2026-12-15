// SPDX-License-Identifier: AGPL-3.0-only
import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import type { ReportReason } from '../core/models';

export const REPORT_REASONS: { value: ReportReason; label: string }[] = [
  {
    value: 'copyright',
    label: $localize`:@@report.copyright:It infringes copyright or other intellectual property`,
  },
  { value: 'illegal', label: $localize`:@@report.illegal:It is illegal for another reason` },
  { value: 'abuse', label: $localize`:@@report.abuse:Harassment, hate or abuse` },
  { value: 'privacy', label: $localize`:@@report.privacy:It exposes personal data` },
  { value: 'other', label: $localize`:@@report.other:Something else` },
];

@Component({
  selector: 'pau-report-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSpinnerImports,
  ],
  templateUrl: './report-page.html',
})
export class ReportPage {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  protected readonly reasons = REPORT_REASONS;

  protected readonly form = new FormGroup({
    reason: new FormControl<ReportReason>('copyright', { nonNullable: true }),
    location: new FormControl(inject(ActivatedRoute).snapshot.queryParamMap.get('url') ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(2000)],
    }),
    details: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10), Validators.maxLength(10_000)],
    }),
    reporterName: new FormControl(this.session.user()?.displayName ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(200)],
    }),
    reporterEmail: new FormControl(this.session.user()?.email ?? '', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    truthful: new FormControl(false, { nonNullable: true, validators: [Validators.requiredTrue] }),
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly reference = signal<string | null>(null);

  async submit(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    this.error.set(null);
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    const { truthful: _truthful, ...input } = this.form.getRawValue();
    try {
      const { id } = await this.api.report({
        ...input,
        location: input.location.trim(),
        reporterEmail: input.reporterEmail.trim(),
      });
      this.reference.set(id);
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
