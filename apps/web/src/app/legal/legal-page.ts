// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject, resource } from '@angular/core';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { REPOSITORY_URL } from '../app';
import { ApiService } from '../core/api';

export const OFFICIAL_URL = 'https://pautado.app';

@Component({
  selector: 'pau-legal-page',
  imports: [HlmSkeletonImports],
  templateUrl: './legal-page.html',
})
export class LegalPage {
  private readonly api = inject(ApiService);
  protected readonly repositoryUrl = REPOSITORY_URL;
  protected readonly officialUrl = OFFICIAL_URL;
  protected readonly notGiven = $localize`:@@legal.notGiven:Not given`;

  protected readonly instance = resource({ loader: () => this.api.instance() });
  protected readonly official = computed(() => this.instance.value()?.publicUrl === OFFICIAL_URL);
}
