// SPDX-License-Identifier: AGPL-3.0-only
export const SELECT_CLASS =
  'border-input dark:bg-input/30 focus-visible:border-ring focus-visible:ring-ring/30 h-7 min-w-0 rounded-md border bg-transparent px-2 text-xs/relaxed outline-none focus-visible:ring-2 disabled:opacity-50';

export function optionalText(value: string): string | undefined {
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}
