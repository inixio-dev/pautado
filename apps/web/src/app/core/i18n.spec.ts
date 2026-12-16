// SPDX-License-Identifier: AGPL-3.0-only
import { currentLanguage, formatDateTime, preferredLanguage } from './i18n';
import { languageName } from './languages';

describe('interface language', () => {
  it('keeps the language the user chose', () => {
    expect(preferredLanguage('es', ['en-GB'])).toBe('es');
    expect(preferredLanguage('en', ['es-ES'])).toBe('en');
  });

  it('otherwise follows the browser', () => {
    expect(preferredLanguage(null, ['fr-FR', 'es-MX', 'en'])).toBe('es');
    expect(preferredLanguage('klingon', ['EN-us'])).toBe('en');
  });

  it('lets the address choose the language, for search engines', () => {
    expect(preferredLanguage('en', ['en-GB'], 'es')).toBe('es');
    expect(preferredLanguage('es', ['es-ES'], 'en')).toBe('en');
    expect(preferredLanguage('es', ['en-GB'], 'fr')).toBe('es');
    expect(preferredLanguage(null, ['es-ES'], null)).toBe('es');
  });

  it('falls back to English', () => {
    expect(preferredLanguage(undefined, ['fr', 'de'])).toBe('en');
    expect(preferredLanguage(null, [])).toBe('en');
  });

  it('reads the current language from the page', () => {
    document.documentElement.lang = 'es';
    expect(currentLanguage()).toBe('es');
    document.documentElement.lang = 'de';
    expect(currentLanguage()).toBe('en');
    document.documentElement.lang = '';
  });

  it('formats dates and language names in the interface language', () => {
    const iso = '2026-03-05T14:30:00Z';
    expect(formatDateTime(iso, 'en')).toMatch(/Mar 5, 2026/);
    expect(formatDateTime(iso, 'es')).toMatch(/5 mar 2026/);
    expect(languageName('es', 'es')).toBe('Español');
    expect(languageName('de', 'en')).toBe('German');
  });
});
