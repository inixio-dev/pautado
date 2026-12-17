// SPDX-License-Identifier: AGPL-3.0-only

/** The shades of one collaborator colour in one theme. */
export interface Shades {
  /** The row bar, the timeline border and the presence circle: 3:1 against the page. */
  solid: string;
  /** The initials on the circle: 4.5:1 against `solid`. */
  on: string;
  /** The background of the "is editing" badge. */
  tint: string;
  /** The text of the badge: 4.5:1 against `tint`. */
  ink: string;
}

export interface CollaboratorColor {
  name: string;
  light: Shades;
  dark: Shades;
}

const color = (
  name: string,
  [solid, tint, ink]: [string, string, string],
  [darkSolid, darkTint, darkInk]: [string, string, string],
): CollaboratorColor => ({
  name,
  light: { solid, on: '#ffffff', tint, ink },
  dark: { solid: darkSolid, on: '#09090b', tint: darkTint, ink: darkInk },
});

/**
 * A fixed palette, so that every colour has been checked for contrast in both themes (see
 * collaborators.spec.ts). Red is left out: it already means an error in the editor.
 */
export const COLLABORATOR_COLORS: readonly CollaboratorColor[] = [
  color('blue', ['#1d4ed8', '#dbeafe', '#1e40af'], ['#60a5fa', '#172554', '#93c5fd']),
  color('violet', ['#6d28d9', '#ede9fe', '#5b21b6'], ['#a78bfa', '#2e1065', '#c4b5fd']),
  color('pink', ['#be185d', '#fce7f3', '#9d174d'], ['#f472b6', '#500724', '#f9a8d4']),
  color('orange', ['#c2410c', '#ffedd5', '#9a3412'], ['#fb923c', '#431407', '#fdba74']),
  color('amber', ['#b45309', '#fef3c7', '#78350f'], ['#fbbf24', '#451a03', '#fcd34d']),
  color('green', ['#15803d', '#dcfce7', '#166534'], ['#4ade80', '#052e16', '#86efac']),
  color('teal', ['#0f766e', '#ccfbf1', '#115e59'], ['#2dd4bf', '#042f2e', '#5eead4']),
  color('fuchsia', ['#a21caf', '#fae8ff', '#86198f'], ['#e879f9', '#4a044e', '#f0abfc']),
];

/** A person's preferred colour, the same everywhere: a hash of their id, not of their name. */
export function colorIndex(userId: string): number {
  // FNV-1a, 32 bits.
  let hash = 0x811c9dc5;
  for (let index = 0; index < userId.length; index++) {
    hash ^= userId.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % COLLABORATOR_COLORS.length;
}

/** The colour each member of a project shows in, by user id. */
export type ColorAssignment = ReadonlyMap<string, number>;

/**
 * Gives the members of a project their colours. Everyone keeps their preferred colour
 * unless someone else in the project prefers the same one: then the older account (the
 * lower id) keeps it, and the other takes the next colour that no member has. Nobody loses
 * their colour because of someone else's clash, and every client works out the same answer
 * from the member list. With more members than colours, the rest keep their preferred
 * colour, even if it repeats.
 */
export function assignColors(userIds: readonly string[]): ColorAssignment {
  const count = COLLABORATOR_COLORS.length;
  const assigned = new Map<string, number>();
  const taken = new Set<number>();
  const ids = [...new Set(userIds)].sort();
  for (const userId of ids) {
    const preferred = colorIndex(userId);
    if (!taken.has(preferred)) {
      assigned.set(userId, preferred);
      taken.add(preferred);
    }
  }
  for (const userId of ids.filter((id) => !assigned.has(id))) {
    let index = colorIndex(userId);
    if (taken.size < count) {
      while (taken.has(index)) {
        index = (index + 1) % count;
      }
      taken.add(index);
    }
    assigned.set(userId, index);
  }
  return assigned;
}

/**
 * CSS variables with the person's colour in both themes: the one `colors` assigns them in
 * the project, or their preferred one when they are not a member. Elements with the
 * `collab` class (styles.css) pick the right ones as `--collab`, `--collab-on`,
 * `--collab-tint` and `--collab-ink`.
 */
export function collaboratorStyle(
  userId: string,
  colors: ColorAssignment = new Map(),
): Record<string, string> {
  const { light, dark } = COLLABORATOR_COLORS[colors.get(userId) ?? colorIndex(userId)];
  return {
    '--collab-solid-light': light.solid,
    '--collab-on-light': light.on,
    '--collab-tint-light': light.tint,
    '--collab-ink-light': light.ink,
    '--collab-solid-dark': dark.solid,
    '--collab-on-dark': dark.on,
    '--collab-tint-dark': dark.tint,
    '--collab-ink-dark': dark.ink,
  };
}

/** Up to two initials: "Leo" → "L", "Tina Translator" → "TT". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = words.length > 1 ? [words[0], words.at(-1)!] : words;
  return letters
    .map((word) => [...word][0] ?? '')
    .join('')
    .toLocaleUpperCase();
}
