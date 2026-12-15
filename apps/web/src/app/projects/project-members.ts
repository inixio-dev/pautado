// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmFieldImports } from '@spartan-ng/helm/field';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import type { Member, ProjectRole } from '../core/models';
import { PROJECT_ROLES, ROLE_LABELS } from '../core/roles';
import { ConfirmDialog } from '../shared/confirm-dialog';
import { SELECT_CLASS } from '../shared/forms';
import { ProjectContext } from './project-context';
import { ProjectInvitations } from './project-invitations';

const ROLE_ORDER = [...PROJECT_ROLES].reverse();

@Component({
  selector: 'pau-project-members',
  imports: [
    ReactiveFormsModule,
    ConfirmDialog,
    ProjectInvitations,
    HlmButtonImports,
    HlmFieldImports,
    HlmInputImports,
  ],
  templateUrl: './project-members.html',
})
export class ProjectMembers {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly context = inject(ProjectContext);
  protected readonly roles = ROLE_ORDER;
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly selectClass = SELECT_CLASS;

  protected readonly members = computed(() =>
    [...(this.context.project()?.members ?? [])].sort(
      (a, b) =>
        ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role) ||
        a.displayName.localeCompare(b.displayName),
    ),
  );
  protected readonly removing = signal<Member | null>(null);
  private readonly leaving = computed(() => this.removing()?.userId === this.context.userId());
  protected readonly removeTitle = computed(() =>
    this.leaving()
      ? $localize`:@@members.leaveTitle:Leave this project?`
      : $localize`:@@members.removeTitle:Remove ${this.removing()?.displayName ?? ''}:name:?`,
  );
  protected readonly removeDescription = computed(() =>
    this.leaving()
      ? $localize`:@@members.leaveDescription:You will lose access until someone invites you again.`
      : $localize`:@@members.removeDescription:They will lose access to the project. Their past edits stay.`,
  );
  protected readonly removeLabel = computed(() =>
    this.leaving() ? $localize`:@@members.leave:Leave` : $localize`:@@members.remove:Remove`,
  );

  protected roleOf(member: Member): string {
    return $localize`:@@members.roleOf:Role of ${member.displayName}:name:`;
  }
  protected readonly adding = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    role: new FormControl<ProjectRole>('translator', { nonNullable: true }),
  });

  protected async add(): Promise<void> {
    const projectId = this.context.project()?.id;
    if (!projectId) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }
    this.adding.set(true);
    this.error.set(null);
    try {
      const { email, role } = this.form.getRawValue();
      this.context.project.set(await this.api.addMember(projectId, email.trim(), role));
      this.form.reset({ email: '', role });
    } catch (error) {
      this.error.set(apiErrorMessage(error));
    } finally {
      this.adding.set(false);
    }
  }

  protected async changeRole(member: Member, select: HTMLSelectElement): Promise<void> {
    const projectId = this.context.project()?.id;
    const role = select.value as ProjectRole;
    if (!projectId || role === member.role) {
      return;
    }
    try {
      this.context.project.set(await this.api.updateMember(projectId, member.userId, role));
      toast.success(
        $localize`:@@members.roleChanged:${member.displayName}:name: is now ${ROLE_LABELS[role]}:role:`,
      );
    } catch (error) {
      select.value = member.role;
      toast.error(apiErrorMessage(error));
    }
  }

  protected async remove(): Promise<void> {
    const member = this.removing();
    const project = this.context.project();
    this.removing.set(null);
    if (!member || !project) {
      return;
    }
    try {
      await this.api.removeMember(project.id, member.userId);
      if (member.userId === this.context.userId()) {
        toast.success($localize`:@@members.left:You left ${project.name}:project:`);
        await this.router.navigateByUrl('/projects');
        return;
      }
      this.context.project.set({
        ...project,
        members: project.members.filter((m) => m.userId !== member.userId),
      });
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }
}
