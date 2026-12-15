// SPDX-License-Identifier: AGPL-3.0-only
import { Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMoon, lucideSun } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { SessionService } from './auth/session';
import { ThemeService } from './theme';

export const REPOSITORY_URL = 'https://github.com/inixio-dev/pautado';

@Component({
  selector: 'pau-root',
  imports: [RouterOutlet, RouterLink, NgIcon, HlmButtonImports, HlmToasterImports],
  providers: [provideIcons({ lucideMoon, lucideSun })],
  templateUrl: './app.html',
  host: { class: 'flex min-h-dvh flex-col' },
})
export class App {
  private readonly router = inject(Router);
  protected readonly session = inject(SessionService);
  protected readonly theme = inject(ThemeService);
  protected readonly repositoryUrl = REPOSITORY_URL;

  protected signOut(): void {
    this.session.logout();
    void this.router.navigateByUrl('/login');
  }
}
