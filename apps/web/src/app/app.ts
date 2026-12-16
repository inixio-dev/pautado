// SPDX-License-Identifier: AGPL-3.0-only
import { InstanceService } from './core/instance';
import { Component, DOCUMENT, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import { lucideMoon, lucideSun } from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { HlmToasterImports } from '@spartan-ng/helm/sonner';
import { SessionService } from './auth/session';
import { currentLanguage, UI_LANGUAGE_KEY, UI_LANGUAGES } from './core/i18n';
import { ThemeService } from './theme';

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
  private readonly document = inject(DOCUMENT);
  protected readonly instance = inject(InstanceService);
  protected readonly languages = UI_LANGUAGES;
  protected readonly language = currentLanguage();
  protected readonly lightLabel = $localize`:@@nav.lightTheme:Switch to light theme`;
  protected readonly darkLabel = $localize`:@@nav.darkTheme:Switch to dark theme`;

  protected switchLanguage(code: string): void {
    if (code === this.language) {
      return;
    }
    const view = this.document.defaultView;
    view?.localStorage.setItem(UI_LANGUAGE_KEY, code);
    const url = new URL(view?.location.href ?? '/', 'http://localhost');
    if (url.searchParams.has('lang')) {
      // The address would override the choice; drop it.
      url.searchParams.delete('lang');
      view?.location.assign(url.pathname + url.search + url.hash);
    } else {
      view?.location.reload();
    }
  }

  protected signOut(): void {
    this.session.logout();
    void this.router.navigateByUrl('/login');
  }
}
