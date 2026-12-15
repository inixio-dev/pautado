// SPDX-License-Identifier: AGPL-3.0-only
import { DEFAULT_QC_RULES } from '@pautado/subtitles';
import type { QcRules } from '@pautado/subtitles';

export function qcOverrides(
  value: object | null | undefined,
): Partial<QcRules> {
  return Object.fromEntries(
    Object.entries(value ?? {}).filter(
      ([key, v]) => key in DEFAULT_QC_RULES && typeof v === 'number',
    ),
  ) as Partial<QcRules>;
}

export function effectiveQcRules(
  overrides: object | null | undefined,
): QcRules {
  return { ...DEFAULT_QC_RULES, ...qcOverrides(overrides) };
}
