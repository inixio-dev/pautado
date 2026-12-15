// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, effect, inject, input, resource } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { HlmBadgeImports } from '@spartan-ng/helm/badge';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { ApiService } from '../core/api';
import { apiErrorMessage } from '../core/errors';
import { ROLE_LABELS } from '../core/roles';
import { ProjectContext } from './project-context';

@Component({
  selector: 'pau-project-page',
  imports: [RouterLink, RouterLinkActive, RouterOutlet, HlmBadgeImports, HlmSkeletonImports],
  providers: [ProjectContext],
  template: `
    <section class="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-8">
      <nav
        aria-label="Breadcrumb"
        i18n-aria-label="@@nav.breadcrumb"
        class="text-muted-foreground text-xs"
      >
        <a routerLink="/projects" class="hover:text-foreground" i18n="@@nav.projects">Projects</a>
      </nav>
      @if (context.project(); as current) {
        <header class="flex flex-col gap-1">
          <div class="flex items-center gap-2">
            <h1 class="text-lg font-semibold">{{ current.name }}</h1>
            @if (context.role(); as role) {
              <span hlmBadge variant="secondary">{{ roleLabels[role] }}</span>
            }
          </div>
          @if (current.description) {
            <p class="text-muted-foreground max-w-prose text-xs whitespace-pre-line">
              {{ current.description }}
            </p>
          }
        </header>
        <nav
          class="flex gap-1 border-b text-xs"
          aria-label="Project sections"
          i18n-aria-label="@@project.sections"
        >
          @for (tab of tabs(); track tab.path) {
            <a
              [routerLink]="tab.path"
              routerLinkActive
              [routerLinkActiveOptions]="{ exact: true }"
              ariaCurrentWhenActive="page"
              class="text-muted-foreground hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:text-foreground -mb-px border-b-2 border-transparent px-3 py-2"
              >{{ tab.label }}</a
            >
          }
        </nav>
        <router-outlet />
      } @else if (project.error()) {
        <p role="alert" class="text-destructive text-xs">{{ errorMessage() }}</p>
      } @else {
        <hlm-skeleton class="h-8 w-64" />
        <hlm-skeleton class="h-40" />
      }
    </section>
  `,
})
export class ProjectPage {
  private readonly api = inject(ApiService);
  protected readonly context = inject(ProjectContext);
  protected readonly roleLabels = ROLE_LABELS;

  readonly projectId = input.required<string>();

  protected readonly project = resource({
    params: () => this.projectId(),
    loader: ({ params }) => this.api.project(params),
  });

  protected readonly errorMessage = computed(() =>
    apiErrorMessage(
      this.project.error(),
      $localize`:@@errors.projectNotFound:This project does not exist or you are not a member.`,
    ),
  );

  protected readonly tabs = computed(() => [
    { path: '.', label: $localize`:@@project.media:Media` },
    { path: 'members', label: $localize`:@@project.members:Members` },
    ...(this.context.isOwner()
      ? [{ path: 'settings', label: $localize`:@@project.settings:Settings` }]
      : []),
  ]);

  constructor() {
    effect(() => {
      this.context.project.set(this.project.hasValue() ? this.project.value() : undefined);
    });
  }
}
