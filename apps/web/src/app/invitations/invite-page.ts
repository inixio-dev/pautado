// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject, input, resource, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { toast } from '@spartan-ng/brain/sonner';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmCardImports } from '@spartan-ng/helm/card';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { HlmSpinnerImports } from '@spartan-ng/helm/spinner';
import { SessionService } from '../auth/session';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import { formatDateTime } from '../core/i18n';
import { ROLE_LABELS } from '../core/roles';

@Component({
  selector: 'pau-invite-page',
  imports: [RouterLink, HlmButtonImports, HlmCardImports, HlmSkeletonImports, HlmSpinnerImports],
  templateUrl: './invite-page.html',
})
export class InvitePage {
  private readonly api = inject(ApiService);
  private readonly router = inject(Router);
  protected readonly session = inject(SessionService);
  protected readonly roleLabels = ROLE_LABELS;
  protected readonly formatDateTime = formatDateTime;

  readonly token = input.required<string>();

  protected readonly invitation = resource({
    params: () => this.token(),
    loader: ({ params }) => this.api.invitation(params),
  });
  protected readonly loadError = computed(() =>
    this.invitation.error()
      ? $localize`:@@invite.invalid:This invitation is not valid or has expired. Ask the project owner for a new link.`
      : null,
  );
  protected readonly here = computed(() => `/invite/${encodeURIComponent(this.token())}`);
  protected readonly joining = signal(false);

  protected async join(): Promise<void> {
    if (this.joining()) {
      return;
    }
    this.joining.set(true);
    try {
      const project = await this.api.acceptInvitation(this.token());
      toast.success($localize`:@@invite.joined:You joined ${project.name}:project:`);
      await this.router.navigate(['/projects', project.id]);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      this.joining.set(false);
    }
  }

  protected signOut(): void {
    this.session.logout();
  }
}
