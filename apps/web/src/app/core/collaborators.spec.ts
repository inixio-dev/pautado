// SPDX-License-Identifier: AGPL-3.0-only
import {
  COLLABORATOR_COLORS,
  assignColors,
  collaboratorStyle,
  colorIndex,
  initials,
} from './collaborators';

/** WCAG 2 relative luminance of a #rrggbb colour. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

/** The surfaces the colours sit on: --background and --muted (rows, timeline blocks). */
const SURFACES = {
  light: ['#ffffff', '#f4f4f5'],
  dark: ['#09090b', '#27272a'],
} as const;

describe('collaborator colours', () => {
  for (const color of COLLABORATOR_COLORS) {
    for (const theme of ['light', 'dark'] as const) {
      it(`keeps ${color.name} readable in the ${theme} theme`, () => {
        const shades = color[theme];
        expect(contrast(shades.ink, shades.tint)).toBeGreaterThanOrEqual(4.5);
        expect(contrast(shades.on, shades.solid)).toBeGreaterThanOrEqual(4.5);
        for (const surface of SURFACES[theme]) {
          expect(contrast(shades.solid, surface)).toBeGreaterThanOrEqual(3);
        }
      });
    }
  }

  it('gives the same person the same colour, from their id', () => {
    expect(colorIndex('6b23d9d33bfa19c593f558e7')).toBe(colorIndex('6b23d9d33bfa19c593f558e7'));
    expect(collaboratorStyle('leo')).toEqual(collaboratorStyle('leo'));
    expect(collaboratorStyle('leo')['--collab-solid-light']).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('spreads people across the palette', () => {
    const used = new Set(
      Array.from({ length: 200 }, (_, i) =>
        colorIndex(`6b23d9d33bfa19c593f5${String(i).padStart(4, '0')}`),
      ),
    );
    expect(used.size).toBe(COLLABORATOR_COLORS.length);
  });

  describe('in a project', () => {
    /** Ids like MongoDB's, in order, that prefer the colour `index`. */
    const ids = Array.from(
      { length: 400 },
      (_, i) => `6b23d9d33bfa19c593f5${String(i).padStart(4, '0')}`,
    );
    const preferring = (index: number) => ids.filter((id) => colorIndex(id) === index);

    it('lets everyone keep their own colour when nobody clashes', () => {
      const members = [0, 3, 5].map((index) => preferring(index)[0]);
      const colors = assignColors(members);
      expect(members.map((id) => colors.get(id))).toEqual([0, 3, 5]);
    });

    it('gives the colour to the older account and the next free one to the other', () => {
      const [older, newer] = preferring(7);
      const colors = assignColors([newer, older]);
      expect(colors.get(older)).toBe(7);
      expect(colors.get(newer)).toBe(0);
    });

    it('never takes a colour from someone who did not clash', () => {
      const [older, newer] = preferring(7);
      const zero = preferring(0)[0];
      const colors = assignColors([older, newer, zero]);
      expect(colors.get(older)).toBe(7);
      expect(colors.get(zero)).toBe(0);
      expect(colors.get(newer)).toBe(1);
    });

    it('works out the same colours from the members in any order', () => {
      const members = [...preferring(2).slice(0, 3), ...preferring(4).slice(0, 2)];
      const colors = assignColors(members);
      expect(assignColors([...members].reverse())).toEqual(colors);
      expect(new Set(colors.values()).size).toBe(members.length);
    });

    it('repeats colours only when there are more members than colours', () => {
      const members = ids.slice(0, COLLABORATOR_COLORS.length + 1);
      const colors = assignColors(members);
      expect(new Set(colors.values()).size).toBe(COLLABORATOR_COLORS.length);
      const last = [...members].sort().at(-1)!;
      expect(colors.get(last)).toBe(colorIndex(last));
    });

    it('uses the preferred colour of someone who is not a member', () => {
      const [older, newer] = preferring(7);
      const colors = assignColors([older, newer]);
      expect(collaboratorStyle(newer, colors)).toEqual(collaboratorStyle(preferring(0)[0]));
      expect(collaboratorStyle('gone', colors)).toEqual(collaboratorStyle('gone'));
    });
  });

  it('takes up to two initials', () => {
    expect(initials('Leo')).toBe('L');
    expect(initials('Tina Translator')).toBe('TT');
    expect(initials('  maría  de la Peña ')).toBe('MP');
    expect(initials('Øyvind')).toBe('Ø');
  });
});
