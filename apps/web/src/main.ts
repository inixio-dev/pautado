// SPDX-License-Identifier: AGPL-3.0-only
import { loadTranslations } from '@angular/localize';
import { preferredLanguage, UI_LANGUAGE_KEY } from './app/core/i18n';

function storedLanguage(): string | null {
  try {
    return localStorage.getItem(UI_LANGUAGE_KEY);
  } catch {
    return null;
  }
}

const language = preferredLanguage(
  storedLanguage(),
  navigator.languages ?? [],
  new URLSearchParams(location.search).get('lang'),
);
document.documentElement.lang = language;

if (language === 'es') {
  try {
    const { default: messages } = await import('./locale/messages.es.json');
    loadTranslations(messages.translations);
  } catch (error) {
    document.documentElement.lang = 'en';
    console.error(error);
  }
}

const { bootstrap } = await import('./app/bootstrap');
await bootstrap();
