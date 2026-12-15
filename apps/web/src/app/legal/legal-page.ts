// SPDX-License-Identifier: AGPL-3.0-only
import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HlmSkeletonImports } from '@spartan-ng/helm/skeleton';
import { InstanceService } from '../core/instance';

export const OFFICIAL_URL = 'https://pautado.app';

@Component({
  selector: 'pau-legal-page',
  imports: [RouterLink, HlmSkeletonImports],
  templateUrl: './legal-page.html',
})
export class LegalPage {
  protected readonly instanceService = inject(InstanceService);
  protected readonly instance = this.instanceService.info;
  protected readonly officialUrl = OFFICIAL_URL;
  protected readonly notGiven = $localize`:@@legal.notGiven:Not given`;
  protected readonly official = computed(
    () => this.instance.hasValue() && this.instance.value().publicUrl === OFFICIAL_URL,
  );
}
