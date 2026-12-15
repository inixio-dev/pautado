// SPDX-License-Identifier: AGPL-3.0-only
import { Injectable, computed, inject, resource } from '@angular/core';
import { ApiService } from './api';

export const REPOSITORY_URL = 'https://github.com/inixio-dev/pautado';

@Injectable({ providedIn: 'root' })
export class InstanceService {
  private readonly api = inject(ApiService);

  readonly info = resource({ loader: () => this.api.instance() });
  private readonly loaded = computed(() => (this.info.hasValue() ? this.info.value() : null));
  readonly registrationOpen = computed(() => this.loaded()?.registrationOpen ?? false);
  readonly passwordReset = computed(() => this.loaded()?.passwordReset ?? false);
  readonly version = computed(() => this.loaded()?.version ?? null);
  readonly sourceCodeUrl = computed(() => this.loaded()?.sourceCodeUrl ?? REPOSITORY_URL);
}
