// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, computed, inject, signal } from '@angular/core';
import { SessionService } from '../auth/session';
import type { Project } from '../core/models';
import { hasRole, roleIn } from '../core/roles';

@Injectable()
export class ProjectContext {
  private readonly session = inject(SessionService);

  readonly project = signal<Project | undefined>(undefined);
  readonly role = computed(() => roleIn(this.project(), this.session.user()?.id));
  readonly isOwner = computed(() => hasRole(this.role(), 'owner'));
  readonly userId = computed(() => this.session.user()?.id);
}
