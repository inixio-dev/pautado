// SPDX-License-Identifier: AGPL-3.0-only
import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { NgIcon, provideIcons } from '@ng-icons/core';
import {
  lucideBadgeCheck,
  lucideFileText,
  lucideGauge,
  lucideLock,
  lucideScale,
  lucideUsers,
} from '@ng-icons/lucide';
import { HlmButtonImports } from '@spartan-ng/helm/button';
import { InstanceService } from '../core/instance';
import { HeroThreads } from './hero-threads';
import { SubtitleDemo } from './subtitle-demo';

@Component({
  selector: 'pau-landing',
  imports: [RouterLink, NgIcon, HlmButtonImports, HeroThreads, SubtitleDemo],
  providers: [
    provideIcons({
      lucideBadgeCheck,
      lucideFileText,
      lucideGauge,
      lucideLock,
      lucideScale,
      lucideUsers,
    }),
  ],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
})
export class Landing {
  protected readonly instance = inject(InstanceService);
}
