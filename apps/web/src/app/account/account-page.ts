// SPDX-License-Identifier: AGPL-3.0-only
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DOCUMENT, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { newPasswordForm } from '../auth/reset-password/reset-password';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { saveFile } from '../core/download';
import { apiErrorMessage } from '../core/errors';
import type { BlockingProject } from '../core/models';

@Component({
  selector: 'pau-account-page',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    HlmButtonImports,
    HlmCardImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSpinnerImports,
  ],
  templateUrl: './account-page.html',
})
export class AccountPage {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);
  protected readonly session = inject(SessionService);

  protected readonly name = new FormControl(this.session.user()?.displayName ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.maxLength(80)],
  });
  protected readonly nameForm = new FormGroup({ name: this.name });
  protected readonly passwordForm = new FormGroup({
    current: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
    next: newPasswordForm(),
  });
  protected readonly deletePassword = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required],
  });

  protected readonly deleteForm = new FormGroup({ password: this.deletePassword });
  protected readonly busy = signal<'name' | 'password' | 'sessions' | 'export' | 'delete' | null>(
    null,
  );
  protected readonly passwordError = signal<string | null>(null);
  protected readonly deleteError = signal<string | null>(null);
  protected readonly blocking = signal<BlockingProject[]>([]);
  protected readonly confirmingDelete = signal(false);

  async saveName(): Promise<void> {
    const displayName = this.name.value.trim();
    if (this.busy() || !displayName || this.name.invalid) {
      this.name.markAsTouched();
      return;
    }
    this.busy.set('name');
    try {
      this.session.updateUser(await this.api.updateProfile(displayName));
      this.name.markAsPristine();
      toast.success($localize`:@@account.nameSaved:Name saved.`);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.busy.set(null);
    }
  }

  async changePassword(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.passwordError.set(null);
    if (this.passwordForm.invalid) {
      this.passwordForm.markAllAsTouched();
      return;
    }
    this.busy.set('password');
    const { current, next } = this.passwordForm.getRawValue();
    try {
      await this.session.changePassword(current, next.password);
      this.passwordForm.reset();
      toast.success(
        $localize`:@@account.passwordChanged:Password changed. Other devices have been signed out.`,
      );
    } catch (error) {
      this.passwordError.set(apiErrorMessage(error));
    } finally {
      this.busy.set(null);
    }
  }

  async downloadPersonalData(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set('export');
    try {
      const { blob, filename } = await this.api.exportPersonalData();
      saveFile(this.document, blob, filename);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.busy.set(null);
    }
  }

  async signOutEverywhere(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.busy.set('sessions');
    try {
      await this.api.revokeSessions();
      this.session.forget();
      await this.router.navigateByUrl('/login');
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.busy.set(null);
    }
  }

  async deleteAccount(): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.deleteError.set(null);
    this.blocking.set([]);
    if (this.deletePassword.invalid) {
      this.deletePassword.markAsTouched();
      return;
    }
    this.busy.set('delete');
    try {
      await this.api.deleteAccount(this.deletePassword.value);
      this.session.forget();
      toast.success($localize`:@@account.deleted:Your account has been deleted.`);
      await this.router.navigateByUrl('/login');
    } catch (error) {
      const projects =
        error instanceof HttpErrorResponse && error.status === 409
          ? ((error.error as { projects?: BlockingProject[] } | null)?.projects ?? [])
          : [];
      this.blocking.set(projects);
      this.deleteError.set(
        projects.length > 0
          ? $localize`:@@account.blocked:You are the only owner of these projects, and other people work on them. Make someone else an owner, or delete the projects, first.`
          : apiErrorMessage(error),
      );
    } finally {
      this.busy.set(null);
    }
  }
}
