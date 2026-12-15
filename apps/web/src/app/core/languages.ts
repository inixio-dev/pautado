// SPDX-License-Identifier: AGPL-3.0-only
export const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;

export const COMMON_LANGUAGES = [
  'en',
  'en-GB',
  'en-US',
  'es',
  'es-ES',
  'es-419',
  'ca',
  'eu',
  'gl',
  'pt',
  'pt-BR',
  'fr',
  'it',
  'de',
  'nl',
  'ja',
  'ko',
  'zh-Hans',
  'zh-Hant',
] as const;

const names = new Intl.DisplayNames(['en'], { type: 'language' });

export function languageName(tag: string): string {
  try {
    return names.of(tag) ?? tag;
  } catch {
    return tag;
  }
}
