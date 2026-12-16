// SPDX-License-Identifier: AGPL-3.0-only
export const UI_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
] as const;

export type UiLanguage = (typeof UI_LANGUAGES)[number]['code'];

export const UI_LANGUAGE_KEY = 'pautado.language';

const isUiLanguage = (value: unknown): value is UiLanguage =>
  UI_LANGUAGES.some((language) => language.code === value);

/**
 * The language of the interface: the one in the address (`?lang=es`, so each
 * language has its own address for search engines), then the one the user
 * chose, then the browser's.
 */
export function preferredLanguage(
  stored: string | null | undefined,
  browserLanguages: readonly string[],
  requested?: string | null,
): UiLanguage {
  if (isUiLanguage(requested)) {
    return requested;
  }
  if (isUiLanguage(stored)) {
    return stored;
  }
  for (const tag of browserLanguages) {
    const base = tag.toLowerCase().split('-')[0];
    if (isUiLanguage(base)) {
      return base;
    }
  }
  return 'en';
}

export function formatDateTime(iso: string, language: string = currentLanguage()): string {
  return new Intl.DateTimeFormat(language, { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(iso),
  );
}

export function currentLanguage(): UiLanguage {
  const lang = globalThis.document?.documentElement.lang;
  return isUiLanguage(lang) ? lang : 'en';
}
