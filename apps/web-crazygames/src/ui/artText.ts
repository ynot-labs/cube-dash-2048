import { PopupKind } from '@playgod/game-core';

export type ArtTextStyleVariant =
  | PopupKind
  | 'combo_charge'
  | 'combo_overdrive'
  | 'combo_fever';

interface ArtPalette {
  readonly gradStops: ReadonlyArray<{ offset: number; color: string }>;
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
      { offset: 0.0, color: '#FFFCE0' },
      { offset: 0.28, color: '#FFE047' },
      { offset: 0.68, color: '#FF951A' },
      { offset: 1.0, color: '#FF4E1A' },
    ],
    extrudeColor: '#7A1C00',
    rimColor: '#FFF9D6',
    burstFill: 'rgba(255, 225, 77, 0.34)',
    burstStroke: 'rgba(255, 94, 26, 0.58)',
    accentColor: '#FFFFFF',
    ornament: 'burst',
  },
  ramp: {
    gradStops: [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.24, color: '#FFE95C' },
      { offset: 0.64, color: '#FF9B1A' },
      { offset: 1.0, color: '#FF2E7A' },
    ],
    extrudeColor: '#6E0A38',
    rimColor: '#FFF6CC',
    burstFill: 'rgba(255, 209, 71, 0.34)',
    burstStroke: 'rgba(255, 61, 127, 0.58)',
    accentColor: '#FFF5A8',
    ornament: 'burst',
  },
  hazard: {
    gradStops: [
      { offset: 0.0, color: '#FFE5E9' },
      { offset: 0.25, color: '#FF5C77' },
      { offset: 0.65, color: '#E8173A' },
      { offset: 1.0, color: '#990024' },
    ],
    extrudeColor: '#4A0014',
    rimColor: '#FFD6DF',
    accentColor: '#FFE066',
    ornament: 'crack',
  },
  merge: {
    gradStops: [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.26, color: '#9CFFF0' },
      { offset: 0.65, color: '#1EE3B5' },
      { offset: 1.0, color: '#009E8B' },
    ],
    extrudeColor: '#044C4D',
    rimColor: '#E8FFF9',
    accentColor: '#FFF4A3',
    ornament: 'sparkle',
  },
  close: {
    gradStops: [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.26, color: '#8CF7FF' },
      { offset: 0.66, color: '#14C8FF' },
      { offset: 1.0, color: '#1A6DFF' },
    ],
    extrudeColor: '#0A286E',
    rimColor: '#E0FBFF',
    accentColor: '#7EF9FF',
    ornament: 'speed',
  },
  overdrive: {
    gradStops: [
      { offset: 0.0, color: '#FFFDF0' },
      { offset: 0.28, color: '#FFE44D' },
      { offset: 0.68, color: '#FF7B00' },
      { offset: 1.0, color: '#FF1F6D' },
    ],
    extrudeColor: '#5E082D',
    rimColor: '#FFF6CC',
    accentColor: '#FFF47D',
    ornament: 'lightning',
  },
  fever: {
    gradStops: [
      { offset: 0.0, color: '#FF4D94' },
      { offset: 0.25, color: '#FFE047' },
      { offset: 0.5, color: '#3DF28B' },
      { offset: 0.75, color: '#38BDF8' },
      { offset: 1.0, color: '#C084FC' },
    ],
    horizontalGrad: true,
    extrudeColor: '#3B0764',
    rimColor: '#FFFFFF',
    accentColor: '#FFF599',
    ornament: 'rainbow',
  },
  milestone: {
    gradStops: [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.3, color: '#FFF082' },
      { offset: 0.65, color: '#FFB800' },
      { offset: 1.0, color: '#D96B00' },
    ],
    extrudeColor: '#5E2700',
    rimColor: '#FFFBE0',
    burstFill: 'rgba(255, 226, 89, 0.34)',
    burstStroke: 'rgba(255, 140, 0, 0.58)',
    accentColor: '#FFFFFF',
    ornament: 'burst',
  },
  combo_charge: {
    gradStops: [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.26, color: '#A5F3FC' },
      { offset: 0.64, color: '#22D3EE' },
      { offset: 1.0, color: '#2563EB' },
    ],
    extrudeColor: '#0D2366',
    rimColor: '#E0FAFF',
    accentColor: '#FFE047',
    ornament: 'sparkle',
  },
  combo_overdrive: {
    gradStops: [
      { offset: 0.0, color: '#FFFDF0' },
      { offset: 0.28, color: '#FFE44D' },
      { offset: 0.68, color: '#FF8800' },
      { offset: 1.0, color: '#FF2A5F' },
    ],
    extrudeColor: '#690826',
    rimColor: '#FFF7CC',
    accentColor: '#FFF275',
    ornament: 'lightning',
  },
  combo_fever: {
    gradStops: [
      { offset: 0.0, color: '#FF5EA8' },
      { offset: 0.25, color: '#FFE44D' },
      { offset: 0.5, color: '#45F59A' },
      { offset: 0.75, color: '#38BDF8' },
      { offset: 1.0, color: '#C084FC' },
    ],
    horizontalGrad: true,
    extrudeColor: '#3B0764',
    rimColor: '#FFFFFF',
    accentColor: '#FFF599',
    ornament: 'rainbow',
  },
};

const MAX_BITMAP_CACHE = 96;
const bitmapCache = new Map<string, HTMLCanvasElement>();

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke: string,
): void {
  const ir = r * 0.36;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + ir, cy - ir);
  ctx.lineTo(cx + r, cy);
  ctx.lineTo(cx + ir, cy + ir);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - ir, cy + ir);
  ctx.lineTo(cx - r, cy);
  ctx.lineTo(cx - ir, cy - ir);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function getOrRenderArtBitmap(
  text: string,
  variant: ArtTextStyleVariant,
  options: { fontSize?: number; compact?: boolean; customTintHex?: string } = {},
): HTMLCanvasElement {
  const compact = Boolean(options.compact);
  const fontSize = options.fontSize ?? (compact ? 40 : 54);
  const tint = variant === 'merge' ? options.customTintHex ?? '' : '';
  const key = `${variant}|${text}|${fontSize}|${compact ? 1 : 0}|${tint}`;

  const cached = bitmapCache.get(key);
  if (cached) return cached;

  const palette = PALETTES[variant];
  const scale = 2; // 2x HiDPI Retina bitmap for razor-sharp mobile & desktop rendering
  const padX = compact ? 42 : 66;
  const padY = compact ? 24 : 36;
  const fontStr = `900 ${fontSize}px "Lilita One", "Fredoka", "Arial Black", "PingFang SC", sans-serif`;

  const off = document.createElement('canvas');
  const ctx = off.getContext('2d')!;
  ctx.font = fontStr;
  const measuredW = Math.max(fontSize * 2.4, ctx.measureText(text).width + text.length * 1.6);

  const viewW = Math.ceil(measuredW + padX * 2);
  const viewH = Math.ceil(fontSize * 1.52 + padY * 2);
  off.width = viewW * scale;
  off.height = viewH * scale;

  ctx.scale(scale, scale);
  ctx.font = fontStr;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const cx = viewW * 0.5;
  const cy = viewH * 0.5;

  // 1. Comic ornament backdrop behind the 3D lettering
  if (palette.ornament === 'burst' && !compact && palette.burstFill && palette.burstStroke) {
    const rx = measuredW * 0.54;
    const ry = fontSize * 0.72;
    const spikes = 14;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const angle = (i / (spikes * 2)) * Math.PI * 2;
      const rScale = i % 2 === 0 ? 1.15 : 0.74;
      const px = cx + Math.cos(angle) * rx * rScale;
      const py = cy + Math.sin(angle) * ry * rScale;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = palette.burstFill;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = palette.burstStroke;
    ctx.stroke();

    drawStar(ctx, padX * 0.55, padY * 0.85, 13, '#FFF8B8', '#141D42');
    drawStar(ctx, viewW - padX * 0.52, padY * 0.9, 15, '#FFFFFF', '#141D42');
    drawStar(ctx, viewW - padX * 0.72, viewH - padY * 0.65, 10, '#FFE047', '#141D42');
  } else if (palette.ornament === 'crack' && !compact) {
    const lx = padX * 0.65;
    const rx = viewW - padX * 0.65;
    ctx.strokeStyle = '#FFE066';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(lx - 18, viewH * 0.25);
    ctx.lineTo(lx + 8, viewH * 0.44);
    ctx.lineTo(lx - 4, viewH * 0.52);
    ctx.lineTo(lx + 18, viewH * 0.72);
    ctx.moveTo(rx + 18, viewH * 0.24);
    ctx.lineTo(rx - 10, viewH * 0.45);
    ctx.lineTo(rx + 4, viewH * 0.53);
    ctx.lineTo(rx - 16, viewH * 0.74);
    ctx.stroke();

    ctx.fillStyle = '#FF4757';
    ctx.strokeStyle = '#141D42';
    ctx.lineWidth = 2.5;
    for (const [dx, dy, r] of [
      [lx, viewH * 0.8, 5],
      [rx, viewH * 0.2, 6],
    ] as const) {
      ctx.beginPath();
      ctx.arc(dx, dy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  } else if (palette.ornament === 'lightning') {
    const lx = padX * 0.52;
    const rx = viewW - padX * 0.52;
    ctx.fillStyle = '#FFE44D';
    ctx.strokeStyle = '#141D42';
    ctx.lineWidth = 3;
    for (const [bx, dir] of [
      [lx, 1],
      [rx, -1],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(bx + 6 * dir, viewH * 0.14);
      ctx.lineTo(bx - 10 * dir, viewH * 0.52);
      ctx.lineTo(bx + 2 * dir, viewH * 0.52);
      ctx.lineTo(bx - 8 * dir, viewH * 0.86);
      ctx.lineTo(bx + 16 * dir, viewH * 0.44);
      ctx.lineTo(bx + 4 * dir, viewH * 0.44);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  } else if (palette.ornament === 'rainbow') {
    drawStar(ctx, padX * 0.55, viewH * 0.34, 13, '#FFE44D', '#141D42');
    drawStar(ctx, viewW - padX * 0.55, viewH * 0.32, 14, '#7EF9FF', '#141D42');
    drawStar(ctx, viewW - padX * 0.8, viewH * 0.76, 9, '#FF5EA8', '#141D42');
    drawStar(ctx, padX * 0.82, viewH * 0.76, 9, '#45F59A', '#141D42');
  } else if (palette.ornament === 'speed') {
    ctx.strokeStyle = '#7EF9FF';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(12, viewH * 0.36);
    ctx.lineTo(padX * 0.82, viewH * 0.36);
    ctx.moveTo(viewW - padX * 0.82, viewH * 0.36);
    ctx.lineTo(viewW - 12, viewH * 0.36);
    ctx.stroke();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(22, viewH * 0.56);
    ctx.lineTo(padX * 0.75, viewH * 0.56);
    ctx.moveTo(viewW - padX * 0.75, viewH * 0.56);
    ctx.lineTo(viewW - 22, viewH * 0.56);
    ctx.stroke();
  } else if (palette.ornament === 'sparkle') {
    drawStar(ctx, padX * 0.58, viewH * 0.32, 11, palette.accentColor, '#141D42');
    drawStar(ctx, viewW - padX * 0.58, viewH * 0.36, 12, '#FFFFFF', '#141D42');
  }

  const outerStroke = compact ? 14 : 18;
  const rimStroke = compact ? 5.5 : 7;
  const extrudeSteps = compact ? [6, 4, 2] : [9, 6.5, 4, 2];

  // 2. Baked soft drop shadow directly into cached bitmap (eliminates costly mobile CSS filter: drop-shadow!)
  ctx.save();
  ctx.shadowColor = 'rgba(14, 20, 52, 0.48)';
  ctx.shadowBlur = compact ? 8 : 14;
  ctx.shadowOffsetY = compact ? 5 : 8;
  ctx.lineWidth = outerStroke;
  ctx.strokeStyle = '#141D42';
  ctx.fillStyle = '#141D42';
  const bottomExtrude = extrudeSteps[0]!;
  ctx.strokeText(text, cx, cy + bottomExtrude);
  ctx.fillText(text, cx, cy + bottomExtrude);
  ctx.restore();

  // 3. Stacked chunky 3D cartoon extrusion layers
  for (let i = 0; i < extrudeSteps.length; i++) {
    const dy = extrudeSteps[i]!;
    ctx.lineWidth = i === 0 ? outerStroke : outerStroke - 3;
    ctx.strokeStyle = i === 0 ? '#141D42' : palette.extrudeColor;
    ctx.fillStyle = palette.extrudeColor;
    ctx.strokeText(text, cx, cy + dy);
    ctx.fillText(text, cx, cy + dy);
  }

  // 4. Outer navy sticker outline + bright inner rim
  ctx.lineWidth = outerStroke;
  ctx.strokeStyle = '#141D42';
  ctx.strokeText(text, cx, cy);

  ctx.lineWidth = rimStroke;
  ctx.strokeStyle = palette.rimColor;
  ctx.strokeText(text, cx, cy);

  // 5. Vibrant candy/metallic gradient fill
  let stops = palette.gradStops;
  if (variant === 'merge' && tint && /^#[0-9a-fA-F]{6}$/.test(tint)) {
    stops = [
      { offset: 0.0, color: '#FFFFFF' },
      { offset: 0.22, color: '#FFFDF2' },
      { offset: 0.55, color: tint },
      { offset: 1.0, color: tint },
    ];
  }
  const grad = palette.horizontalGrad
    ? ctx.createLinearGradient(cx - measuredW * 0.5, cy, cx + measuredW * 0.5, cy)
    : ctx.createLinearGradient(cx, cy - fontSize * 0.52, cx, cy + fontSize * 0.52);
  for (const s of stops) grad.addColorStop(s.offset, s.color);
  ctx.fillStyle = grad;
  ctx.fillText(text, cx, cy);

  // 6. Upper-half enamel gloss highlight
  const gloss = ctx.createLinearGradient(cx, cy - fontSize * 0.52, cx, cy + fontSize * 0.52);
  gloss.addColorStop(0.0, 'rgba(255, 255, 255, 0.72)');
  gloss.addColorStop(0.46, 'rgba(255, 255, 255, 0.16)');
  gloss.addColorStop(0.5, 'rgba(255, 255, 255, 0.0)');
  gloss.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.fillStyle = gloss;
  ctx.fillText(text, cx, cy);

  if (bitmapCache.size >= MAX_BITMAP_CACHE) {
    const oldest = bitmapCache.keys().next().value;
    if (oldest) bitmapCache.delete(oldest);
  }
  bitmapCache.set(key, off);
  return off;
}

/**
 * Returns a GPU-friendly 2x HiDPI cached Canvas bitmap of the 3D Cartoon Art-Text.
 * First draw caches the bitmap; repeated popups (`SMASH! +15`, `+64`, `COMBO ×2`)
 * blit in <0.1ms with ZERO SVG DOM parsing and ZERO CSS drop-shadow cost!
 */
export function createArtTextElement(
  text: string,
  variant: ArtTextStyleVariant,
  options: { fontSize?: number; compact?: boolean; customTintHex?: string } = {},
): HTMLCanvasElement {
  const cached = getOrRenderArtBitmap(text, variant, options);
  const el = document.createElement('canvas');
  el.className = 'art-text-canvas';
  el.width = cached.width;
  el.height = cached.height;
  el.setAttribute('aria-label', text);
  el.setAttribute('role', 'img');
  const ctx = el.getContext('2d');
  if (ctx) {
    ctx.drawImage(cached, 0, 0);
  }
  return el;
}

/** Clears early-boot cache once display fonts finish loading and pre-warms hottest popups. */
export function prewarmArtTextCache(): void {
  bitmapCache.clear();
  getOrRenderArtBitmap('SMASH! +15', 'smash');
  getOrRenderArtBitmap('CLOSE! +25', 'close');
  getOrRenderArtBitmap('OVERDRIVE!', 'overdrive');
  getOrRenderArtBitmap('FEVER MODE!', 'fever');
  for (const num of ['+4', '+8', '+16', '+32', '+64', '+128', '+256']) {
    getOrRenderArtBitmap(num, 'merge');
  }
}
