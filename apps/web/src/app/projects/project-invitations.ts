// SPDX-License-Identifier: AGPL-3.0-only
import { Component, DOCUMENT, effect, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmInputImports } from '@spartan-ng/helm/input';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import { formatDateTime } from '../core/i18n';
import type { Invitation, ProjectRole } from '../core/models';
import { PROJECT_ROLES, ROLE_LABELS } from '../core/roles';
import { SELECT_CLASS } from '../shared/forms';
import { ProjectContext } from './project-context';

export const EXPIRY_OPTIONS = [1, 7, 30] as const;
export const USES_OPTIONS = [1, 5, 25, 0] as const;

export function invitationLink(origin: string, token: string): string {
  return `${origin}/invite/${token}`;
}

export function usesLabel(invitation: Pick<Invitation, 'uses' | 'maxUses'>): string {
  return invitation.maxUses === null
    ? $localize`:@@invitations.usedUnlimited:Used ${invitation.uses}:count: times, no limit`
    : $localize`:@@invitations.usedOf:Used ${invitation.uses}:count: of ${invitation.maxUses}:max:`;
}

@Component({
  selector: 'pau-project-invitations',
  imports: [ReactiveFormsModule, HlmButtonImports, HlmInputImports],
  templateUrl: './project-invitations.html',
})
export class ProjectInvitations {
  private readonly api = inject(ApiService);
  private readonly document = inject(DOCUMENT);
  private readonly context = inject(ProjectContext);
  protected readonly roles = [...PROJECT_ROLES].reverse();
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly selectClass = SELECT_CLASS;
  protected readonly expiryOptions = EXPIRY_OPTIONS;
  protected readonly usesOptions = USES_OPTIONS;
  protected readonly formatDateTime = formatDateTime;
  protected readonly usesLabel = usesLabel;

  protected readonly invitations = signal<Invitation[]>([]);
  protected readonly loadError = signal<string | null>(null);
  protected readonly creating = signal(false);
  protected readonly createdLink = signal<string | null>(null);
  protected readonly form = new FormGroup({
    role: new FormControl<ProjectRole>('translator', { nonNullable: true }),
    expiresInDays: new FormControl<number>(7, { nonNullable: true }),
    maxUses: new FormControl<number>(1, { nonNullable: true }),
  });

  constructor() {
    effect(() => {
      const projectId = this.context.project()?.id;
      if (projectId) {
        void this.load(projectId);
      }
    });
  }

  protected async create(): Promise<void> {
    const projectId = this.context.project()?.id;
    if (!projectId || this.creating()) {
      return;
    }
    this.creating.set(true);
    try {
      const { role, expiresInDays, maxUses } = this.form.getRawValue();
      const created = await this.api.createInvitation(projectId, {
        role,
        expiresInDays: Number(expiresInDays),
        ...(Number(maxUses) > 0 ? { maxUses: Number(maxUses) } : {}),
      });
      const { token, ...invitation } = created;
      this.createdLink.set(invitationLink(this.document.location.origin, token));
      this.invitations.update((list) => [invitation, ...list]);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.creating.set(false);
    }
  }

  protected async copy(link: string): Promise<void> {
    try {
      await this.document.defaultView?.navigator.clipboard.writeText(link);
      toast.success($localize`:@@invitations.copied:Link copied`);
    } catch {
      toast.error(
        $localize`:@@invitations.copyFailed:Could not copy. Select the link and copy it by hand.`,
      );
    }
  }

  protected async revoke(invitation: Invitation): Promise<void> {
    try {
      await this.api.revokeInvitation(invitation.projectId, invitation.id);
      this.invitations.update((list) => list.filter((i) => i.id !== invitation.id));
      toast.success($localize`:@@invitations.revoked:Invitation revoked`);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  }

  private async load(projectId: string): Promise<void> {
    this.loadError.set(null);
    try {
      this.invitations.set(await this.api.invitations(projectId));
    } catch (error) {
      this.loadError.set(apiErrorMessage(error));
    }
  }
}
