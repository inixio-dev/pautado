// SPDX-License-Identifier: AGPL-3.0-only
import { Component } from '@angular/core';

const CENTER_X = 720;
const CENTER_Y = 320;

interface Strand {
  /** Height at the left edge, at the right edge, and how far from the centre it crosses. */
  left: number;
  right: number;
  knot: number;
  width: number;
  opacity: number;
  reverse: boolean;
}

const STRANDS: Strand[] = [
  { left: 70, right: 560, knot: -10, width: 2.5, opacity: 0.9, reverse: false },
  { left: 560, right: 90, knot: 10, width: 2.5, opacity: 0.9, reverse: true },
  { left: 190, right: 450, knot: -4, width: 1.5, opacity: 0.7, reverse: true },
  { left: 450, right: 200, knot: 4, width: 1.5, opacity: 0.7, reverse: false },
  { left: 300, right: 610, knot: -14, width: 1, opacity: 0.55, reverse: false },
  { left: 20, right: 330, knot: 14, width: 1, opacity: 0.55, reverse: true },
  { left: 620, right: 20, knot: 0, width: 1.5, opacity: 0.6, reverse: false },
  { left: 380, right: 380, knot: 7, width: 1, opacity: 0.45, reverse: true },
];

function path({ left, right, knot }: Strand): string {
  const y = CENTER_Y + knot;
  return [
    `M -40 ${left}`,
    `C 380 ${left}, 430 ${y}, ${CENTER_X} ${y}`,
    `C 1010 ${y}, 1060 ${right}, 1480 ${right}`,
  ].join(' ');
}

@Component({
  selector: 'pau-hero-threads',
  host: { 'aria-hidden': 'true' },
  styleUrl: './hero-threads.css',
  template: `
    <svg viewBox="0 0 1440 640" preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient
          id="threads-forward"
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="1440"
          y1="0"
          y2="0"
        >
          <stop offset="0.1" stop-color="#d60270" />
          <stop offset="0.5" stop-color="#9b4f96" />
          <stop offset="0.9" stop-color="#0038a8" />
        </linearGradient>
        <linearGradient
          id="threads-back"
          gradientUnits="userSpaceOnUse"
          x1="0"
          x2="1440"
          y1="0"
          y2="0"
        >
          <stop offset="0.1" stop-color="#0038a8" />
          <stop offset="0.5" stop-color="#9b4f96" />
          <stop offset="0.9" stop-color="#d60270" />
        </linearGradient>
        <filter id="threads-glow" x="-10%" y="-50%" width="120%" height="200%">
          <feGaussianBlur stdDeviation="10" />
        </filter>
      </defs>
      <g class="glow" filter="url(#threads-glow)">
        @for (strand of strands.slice(0, 2); track $index) {
          <path
            class="strand"
            [attr.d]="strand.d"
            pathLength="1"
            [attr.stroke]="strand.reverse ? 'url(#threads-back)' : 'url(#threads-forward)'"
            stroke-width="14"
            [style.--i]="$index"
          />
        }
      </g>
      @for (strand of strands; track $index) {
        <path
          class="strand"
          [attr.d]="strand.d"
          pathLength="1"
          [attr.stroke]="strand.reverse ? 'url(#threads-back)' : 'url(#threads-forward)'"
          [attr.stroke-width]="strand.width"
          [style.--i]="$index"
          [style.--strand-opacity]="strand.opacity"
        />
      }
      @for (strand of strands; track $index) {
        <circle
          class="dot"
          [attr.cx]="dotX(strand.left)"
          [attr.cy]="strand.left"
          [attr.r]="strand.width + 3"
          [attr.fill]="strand.reverse ? '#0038a8' : '#d60270'"
          [style.--i]="$index"
        />
        <circle
          class="dot"
          [attr.cx]="1440 - dotX(strand.right)"
          [attr.cy]="strand.right"
          [attr.r]="strand.width + 3"
          [attr.fill]="strand.reverse ? '#d60270' : '#0038a8'"
          [style.--i]="$index"
        />
      }
    </svg>
  `,
})
export class HeroThreads {
  protected readonly strands = STRANDS.map((strand) => ({ ...strand, d: path(strand) }));

  /** Spread the dots a little so they do not line up in a column; the strands are flat there. */
  protected dotX(height: number): number {
    return 110 + ((height * 7) % 120);
  }
}
