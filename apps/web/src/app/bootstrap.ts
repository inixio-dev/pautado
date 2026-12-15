// SPDX-License-Identifier: AGPL-3.0-only
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app';
import { appConfig } from './app.config';

export function bootstrap() {
  return bootstrapApplication(App, appConfig).catch((error) => console.error(error));
}
