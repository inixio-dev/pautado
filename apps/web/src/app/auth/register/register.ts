// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { ApiService } from '../../core/api';
import { apiErrorMessage } from '../../core/errors';
import { tooManyAttempts } from '../login/login';
import { SessionService } from '../session';

export function registerErrorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return $localize`:@@errors.registrationClosed:This server does not accept new accounts. Ask for an invitation link.`;
  }
  if (error instanceof HttpErrorResponse && error.status === 429) {
    return tooManyAttempts();
  }
  return apiErrorMessage(error);
}

@Component({
  selector: 'pau-register',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSpinnerImports,
  ],
  templateUrl: './register.html',
})
export class Register {
  private readonly api = inject(ApiService);
  private readonly session = inject(SessionService);
  private readonly router = inject(Router);

  readonly invite = input<string>();
  protected readonly loginParams = computed(() => {
    const invite = this.invite();
    return invite ? { returnUrl: `/invite/${encodeURIComponent(invite)}` } : {};
  });

  protected readonly form = new FormGroup({
    displayName: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(80)],
    }),
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(10), Validators.maxLength(200)],
    }),
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<string | null>(null);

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
    const { displayName, email, password } = this.form.getRawValue();
    try {
      const invite = this.invite();
      const result = await this.api.register({
        displayName: displayName.trim(),
        email: email.trim(),
        password,
        ...(invite ? { inviteToken: invite } : {}),
      });
      await this.session.login(email.trim(), password);
      await this.router.navigateByUrl(result?.projectId ? `/projects/${result.projectId}` : '/');
    } catch (error) {
      this.error.set(registerErrorMessage(error));
    } finally {
      this.submitting.set(false);
    }
  }
}
