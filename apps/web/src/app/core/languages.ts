// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage } from './i18n';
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

export function languageName(tag: string, language: string = currentLanguage()): string {
  try {
    const name = new Intl.DisplayNames([language], { type: 'language' }).of(tag) ?? tag;
    return name.charAt(0).toLocaleUpperCase(language) + name.slice(1);
  } catch {
    return tag;
  }
}
