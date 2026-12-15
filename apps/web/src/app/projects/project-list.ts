// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject, resource, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmDialogImports } from '@spartan-ng/helm/dialog';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmTextareaImports } from '@spartan-ng/helm/textarea';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import type { Project } from '../core/models';
import { ROLE_LABELS, roleIn } from '../core/roles';
import { optionalText } from '../shared/forms';

@Component({
  selector: 'pau-project-list',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    HlmBadgeImports,
    HlmButtonImports,
    HlmCardImports,
    HlmDialogImports,
    HlmFieldImports,
    HlmInputImports,
    HlmSkeletonImports,
    HlmTextareaImports,
  ],
  templateUrl: './project-list.html',
})
export class ProjectList {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  private readonly session = inject(SessionService);

  protected readonly projects = resource({ loader: () => this.api.projects() });
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly creating = signal(false);
  protected readonly saving = signal(false);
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
  });

  protected readonly loadError = computed(() =>
    this.projects.error() ? apiErrorMessage(this.projects.error()) : null,
  );

  protected role(project: Project) {
    return roleIn(project, this.session.user()?.id);
  }

  protected openCreate(): void {
    this.form.reset();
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
      const { name, description } = this.form.getRawValue();
      const project = await this.api.createProject({
        name: name.trim(),
        description: optionalText(description),
      });
      this.creating.set(false);
      await this.router.navigate(['/projects', project.id]);
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
