import { PopupKind } from '@playgod/game-core';

export type ArtTextStyleVariant =
  | PopupKind
  | 'combo_charge'
  | 'combo_overdrive'
  | 'combo_fever';

interface ArtPalette {
  readonly gradStops: ReadonlyArray<{ offset: string; color: string }>;
  readonly horizontalGrad?: boolean;
  readonly extrudeColor: string;
  readonly rimColor: string;
  readonly burstFill?: string;
  readonly burstStroke?: string;
  readonly accentColor: string;
  readonly ornament: 'burst' | 'crack' | 'lightning' | 'rainbow' | 'sparkle' | 'speed' | 'none';
}

const PALETTES: Readonly<Record<ArtTextStyleVariant, ArtPalette>> = {
  smash: {
    gradStops: [
      { offset: '0%', color: '#FFFCE0' },
      { offset: '28%', color: '#FFE047' },
      { offset: '68%', color: '#FF951A' },
      { offset: '100%', color: '#FF4E1A' },
    ],
    extrudeColor: '#7A1C00',
    rimColor: '#FFF9D6',
    burstFill: '#FFE14D',
    burstStroke: '#FF5E1A',
    accentColor: '#FFFFFF',
    ornament: 'burst',
  },
  ramp: {
    gradStops: [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '24%', color: '#FFE95C' },
      { offset: '64%', color: '#FF9B1A' },
      { offset: '100%', color: '#FF2E7A' },
    ],
    extrudeColor: '#6E0A38',
    rimColor: '#FFF6CC',
    burstFill: '#FFD147',
    burstStroke: '#FF3D7F',
    accentColor: '#FFF5A8',
    ornament: 'burst',
  },
  hazard: {
    gradStops: [
      { offset: '0%', color: '#FFE5E9' },
      { offset: '25%', color: '#FF5C77' },
      { offset: '65%', color: '#E8173A' },
      { offset: '100%', color: '#990024' },
    ],
    extrudeColor: '#4A0014',
    rimColor: '#FFD6DF',
    burstFill: '#FF3B5C',
    burstStroke: '#6E001A',
    accentColor: '#FFE066',
    ornament: 'crack',
  },
  merge: {
    gradStops: [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '26%', color: '#9CFFF0' },
      { offset: '65%', color: '#1EE3B5' },
      { offset: '100%', color: '#009E8B' },
    ],
    extrudeColor: '#044C4D',
    rimColor: '#E8FFF9',
    accentColor: '#FFF4A3',
    ornament: 'sparkle',
  },
  close: {
    gradStops: [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '26%', color: '#8CF7FF' },
      { offset: '66%', color: '#14C8FF' },
      { offset: '100%', color: '#1A6DFF' },
    ],
    extrudeColor: '#0A286E',
    rimColor: '#E0FBFF',
    accentColor: '#7EF9FF',
    ornament: 'speed',
  },
  overdrive: {
    gradStops: [
      { offset: '0%', color: '#FFFDF0' },
      { offset: '28%', color: '#FFE44D' },
      { offset: '68%', color: '#FF7B00' },
      { offset: '100%', color: '#FF1F6D' },
    ],
    extrudeColor: '#5E082D',
    rimColor: '#FFF6CC',
    burstFill: '#FFAA00',
    burstStroke: '#FF1F6D',
    accentColor: '#FFF47D',
    ornament: 'lightning',
  },
  fever: {
    gradStops: [
      { offset: '0%', color: '#FF4D94' },
      { offset: '25%', color: '#FFE047' },
      { offset: '50%', color: '#3DF28B' },
      { offset: '75%', color: '#38BDF8' },
      { offset: '100%', color: '#C084FC' },
    ],
    horizontalGrad: true,
    extrudeColor: '#3B0764',
    rimColor: '#FFFFFF',
    burstFill: '#FF5EB0',
    burstStroke: '#FFE047',
    accentColor: '#FFF599',
    ornament: 'rainbow',
  },
  milestone: {
    gradStops: [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '30%', color: '#FFF082' },
      { offset: '65%', color: '#FFB800' },
      { offset: '100%', color: '#D96B00' },
    ],
    extrudeColor: '#5E2700',
    rimColor: '#FFFBE0',
    burstFill: '#FFE259',
    burstStroke: '#FF8C00',
    accentColor: '#FFFFFF',
    ornament: 'burst',
  },
  combo_charge: {
    gradStops: [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '26%', color: '#A5F3FC' },
      { offset: '64%', color: '#22D3EE' },
      { offset: '100%', color: '#2563EB' },
    ],
    extrudeColor: '#0D2366',
    rimColor: '#E0FAFF',
    accentColor: '#FFE047',
    ornament: 'sparkle',
  },
  combo_overdrive: {
    gradStops: [
      { offset: '0%', color: '#FFFDF0' },
      { offset: '28%', color: '#FFE44D' },
      { offset: '68%', color: '#FF8800' },
      { offset: '100%', color: '#FF2A5F' },
    ],
    extrudeColor: '#690826',
    rimColor: '#FFF7CC',
    accentColor: '#FFF275',
    ornament: 'lightning',
  },
  combo_fever: {
    gradStops: [
      { offset: '0%', color: '#FF5EA8' },
      { offset: '25%', color: '#FFE44D' },
      { offset: '50%', color: '#45F59A' },
      { offset: '75%', color: '#38BDF8' },
      { offset: '100%', color: '#C084FC' },
    ],
    horizontalGrad: true,
    extrudeColor: '#3B0764',
    rimColor: '#FFFFFF',
    accentColor: '#FFF599',
    ornament: 'rainbow',
  },
};

let svgUidCounter = 1;

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function estimateTextWidth(text: string, fontSize: number): number {
  let units = 0;
  for (const ch of text) {
    if (ch.charCodeAt(0) > 0x2e80) {
      units += 1.05; // CJK full-width glyph
    } else if (ch === ' ' || ch === '!' || ch === 'I' || ch === '1') {
      units += 0.48;
    } else if (ch === 'W' || ch === 'M' || ch === '★' || ch === '→') {
      units += 0.92;
    } else {
      units += 0.68;
    }
  }
  return Math.max(fontSize * 3.2, units * fontSize);
}

/**
 * Generates a glossy, multi-layered 3D Cartoon Game Art-Text SVG matching
 * `CUBE DASH 2048` & `WIPED OUT!` wordmarks — thick navy sticker outline,
 * stacked 3D depth extrusion, candy/metallic gradient fill, specular gloss,
 * and comic burst/lightning/crack/sparkle accents.
 */
export function renderArtTextSvg(
  text: string,
  variant: ArtTextStyleVariant,
  options: { fontSize?: number; compact?: boolean; customTintHex?: string } = {},
): string {
  const palette = PALETTES[variant];
  const uid = `art-${svgUidCounter++}`;
  const fontSize = options.fontSize ?? (options.compact ? 40 : 54);
  const padX = options.compact ? 42 : 66;
  const padY = options.compact ? 22 : 34;

  const estTextW = estimateTextWidth(text, fontSize);
  const viewW = Math.round(estTextW + padX * 2);
  const viewH = Math.round(fontSize * 1.45 + padY * 2);
  const cx = viewW / 2;
  const cy = viewH / 2 + fontSize * 0.31;

  // Build gradient stops (for `merge`, tint smoothly with the cube tier hex color if provided!)
  let stops = palette.gradStops;
  if (variant === 'merge' && options.customTintHex && /^#[0-9a-fA-F]{6}$/.test(options.customTintHex)) {
    stops = [
      { offset: '0%', color: '#FFFFFF' },
      { offset: '22%', color: '#FFFDF2' },
      { offset: '55%', color: options.customTintHex },
      { offset: '100%', color: options.customTintHex },
    ];
  }

  const gradAttrs = palette.horizontalGrad
    ? 'x1="0%" y1="15%" x2="100%" y2="85%"'
    : 'x1="0%" y1="0%" x2="0%" y2="100%"';
  const stopsXml = stops
    .map((s) => `<stop offset="${s.offset}" stop-color="${s.color}"/>`)
    .join('');

  const safeText = escapeXml(text);
  const fontAttr =
    'font-family="\'Lilita One\', \'Fredoka\', \'Arial Black\', \'PingFang SC\', sans-serif" font-weight="900"';
  const commonText = `x="${cx}" y="${cy}" text-anchor="middle" font-size="${fontSize}" letter-spacing="1.5" ${fontAttr}`;

  const outerStroke = options.compact ? 14 : 18;
  const rimStroke = options.compact ? 5.5 : 7;
  const extrudeSteps = options.compact ? [6, 4, 2] : [9, 6.5, 4, 2];

  // Comic ornament backdrop behind the 3D lettering
  let ornamentXml = '';
  if (palette.ornament === 'burst' && !options.compact) {
    const rx = estTextW * 0.52;
    const ry = fontSize * 0.72;
    const pts: string[] = [];
    const spikes = 14;
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i / (spikes * 2)) * Math.PI * 2;
      const rScale = i % 2 === 0 ? 1.15 : 0.74;
      const px = cx + Math.cos(angle) * rx * rScale;
      const py = viewH * 0.5 + Math.sin(angle) * ry * rScale;
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    ornamentXml = `
      <polygon points="${pts.join(' ')}" fill="${palette.burstFill}" fill-opacity="0.32" stroke="${palette.burstStroke}" stroke-opacity="0.55" stroke-width="3" stroke-linejoin="round"/>
      ${starXml(padX * 0.55, padY * 0.85, 13, '#FFF8B8', '#141D42')}
      ${starXml(viewW - padX * 0.52, padY * 0.9, 15, '#FFFFFF', '#141D42')}
      ${starXml(viewW - padX * 0.72, viewH - padY * 0.65, 10, '#FFE047', '#141D42')}
    `;
  } else if (palette.ornament === 'crack' && !options.compact) {
    const lx = padX * 0.65;
    const rx = viewW - padX * 0.65;
    ornamentXml = `
      <path d="M${lx - 18} ${viewH * 0.25} L${lx + 8} ${viewH * 0.44} L${lx - 4} ${viewH * 0.52} L${lx + 18} ${viewH * 0.72}" fill="none" stroke="#FFE066" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M${rx + 18} ${viewH * 0.24} L${rx - 10} ${viewH * 0.45} L${rx + 4} ${viewH * 0.53} L${rx - 16} ${viewH * 0.74}" fill="none" stroke="#FFE066" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="${lx}" cy="${viewH * 0.8}" r="5" fill="#FF4757" stroke="#141D42" stroke-width="2.5"/>
      <circle cx="${rx}" cy="${viewH * 0.2}" r="6" fill="#FF4757" stroke="#141D42" stroke-width="2.5"/>
    `;
  } else if (palette.ornament === 'lightning') {
    const lx = padX * 0.52;
    const rx = viewW - padX * 0.52;
    ornamentXml = `
      <polygon points="${lx + 6},${viewH * 0.14} ${lx - 10},${viewH * 0.52} ${lx + 2},${viewH * 0.52} ${lx - 8},${viewH * 0.86} ${lx + 16},${viewH * 0.44} ${lx + 4},${viewH * 0.44}" fill="#FFE44D" stroke="#141D42" stroke-width="3" stroke-linejoin="round"/>
      <polygon points="${rx - 6},${viewH * 0.14} ${rx + 10},${viewH * 0.52} ${rx - 2},${viewH * 0.52} ${rx + 8},${viewH * 0.86} ${rx - 16},${viewH * 0.44} ${rx - 4},${viewH * 0.44}" fill="#FFE44D" stroke="#141D42" stroke-width="3" stroke-linejoin="round"/>
    `;
  } else if (palette.ornament === 'rainbow') {
    ornamentXml = `
      ${starXml(padX * 0.55, viewH * 0.34, 13, '#FFE44D', '#141D42')}
      ${starXml(viewW - padX * 0.55, viewH * 0.32, 14, '#7EF9FF', '#141D42')}
      ${starXml(viewW - padX * 0.8, viewH * 0.76, 9, '#FF5EA8', '#141D42')}
      ${starXml(padX * 0.82, viewH * 0.76, 9, '#45F59A', '#141D42')}
    `;
  } else if (palette.ornament === 'speed') {
    ornamentXml = `
      <line x1="12" y1="${viewH * 0.36}" x2="${padX * 0.82}" y2="${viewH * 0.36}" stroke="#7EF9FF" stroke-width="5" stroke-linecap="round"/>
      <line x1="22" y1="${viewH * 0.56}" x2="${padX * 0.75}" y2="${viewH * 0.56}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>
      <line x1="${viewW - padX * 0.82}" y1="${viewH * 0.36}" x2="${viewW - 12}" y2="${viewH * 0.36}" stroke="#7EF9FF" stroke-width="5" stroke-linecap="round"/>
      <line x1="${viewW - padX * 0.75}" y1="${viewH * 0.56}" x2="${viewW - 22}" y2="${viewH * 0.56}" stroke="#FFFFFF" stroke-width="4" stroke-linecap="round"/>
    `;
  } else if (palette.ornament === 'sparkle') {
    ornamentXml = `
      ${starXml(padX * 0.58, viewH * 0.32, 11, palette.accentColor, '#141D42')}
      ${starXml(viewW - padX * 0.58, viewH * 0.36, 12, '#FFFFFF', '#141D42')}
    `;
  }

  // Stacked 3D extrusion silhouettes
  const extrudeXml = extrudeSteps
    .map(
      (dy, idx) =>
        `<text ${commonText} transform="translate(0, ${dy})" fill="${palette.extrudeColor}" stroke="${idx === 0 ? '#141D42' : palette.extrudeColor}" stroke-width="${idx === 0 ? outerStroke : outerStroke - 3}" stroke-linejoin="round" paint-order="stroke fill">${safeText}</text>`,
    )
    .join('');

  return `
    <svg class="art-text-svg" viewBox="0 0 ${viewW} ${viewH}" width="${viewW}" height="${viewH}" aria-label="${safeText}" role="img">
      <defs>
        <linearGradient id="${uid}-fill" ${gradAttrs}>
          ${stopsXml}
        </linearGradient>
        <linearGradient id="${uid}-gloss" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.72"/>
          <stop offset="48%" stop-color="#FFFFFF" stop-opacity="0.18"/>
          <stop offset="52%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </linearGradient>
      </defs>
      ${ornamentXml}
      ${extrudeXml}
      <text ${commonText} fill="#141D42" stroke="#141D42" stroke-width="${outerStroke}" stroke-linejoin="round" paint-order="stroke fill">${safeText}</text>
      <text ${commonText} fill="${palette.rimColor}" stroke="${palette.rimColor}" stroke-width="${rimStroke}" stroke-linejoin="round" paint-order="stroke fill">${safeText}</text>
      <text ${commonText} fill="url(#${uid}-fill)">${safeText}</text>
      <text ${commonText} fill="url(#${uid}-gloss)">${safeText}</text>
    </svg>
  `;
}

function starXml(cx: number, cy: number, r: number, fill: string, stroke: string): string {
  const ir = r * 0.36;
  const pts = [
    `${cx},${cy - r}`,
    `${cx + ir},${cy - ir}`,
    `${cx + r},${cy}`,
    `${cx + ir},${cy + ir}`,
    `${cx},${cy + r}`,
    `${cx - ir},${cy + ir}`,
    `${cx - r},${cy}`,
    `${cx - ir},${cy - ir}`,
  ].join(' ');
  return `<polygon points="${pts}" fill="${fill}" stroke="${stroke}" stroke-width="2.2" stroke-linejoin="round"/>`;
}
