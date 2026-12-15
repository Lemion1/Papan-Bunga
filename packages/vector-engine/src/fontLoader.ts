import opentype from 'opentype.js';
import type { HeightMetricMode } from './types.js';

export interface LoadedWorkshopFont {
  id: string;
  name: string;
  font: opentype.Font;
  unitsPerEm: number;
  capHeightUnits: number;
}

const CAP_REFERENCE_CHARS = ['H', 'I', 'E', 'T', 'A', 'O'];

function measureCapHeightUnits(font: opentype.Font): number {
  const unitsPerEm = font.unitsPerEm || 1000;
  const os2Cap = (font.tables as { os2?: { sCapHeight?: number } } | undefined)?.os2?.sCapHeight;
  if (typeof os2Cap === 'number' && Number.isFinite(os2Cap) && os2Cap > unitsPerEm * 0.2) {
    return os2Cap;
  }

  for (const ch of CAP_REFERENCE_CHARS) {
    const glyph = font.charToGlyph(ch);
    if (glyph && glyph.index > 0) {
      const bbox = glyph.getBoundingBox();
      const height = bbox.y2 - bbox.y1;
      if (Number.isFinite(height) && height > unitsPerEm * 0.2) {
        return height;
      }
    }
  }

  if (font.ascender > unitsPerEm * 0.2) {
    return font.ascender * 0.75;
  }

  return unitsPerEm * 0.7;
}

function toExactArrayBuffer(input: ArrayBuffer | Uint8Array): ArrayBuffer {
  if (input instanceof ArrayBuffer) {
    return input;
  }
  const copy = new Uint8Array(input.byteLength);
  copy.set(input);
  return copy.buffer;
}

export function parseFontBuffer(
  id: string,
  buffer: ArrayBuffer | Uint8Array,
  displayName?: string
): LoadedWorkshopFont {
  const arrayBuffer = toExactArrayBuffer(buffer);
  const font = opentype.parse(arrayBuffer);
  return wrapOpentypeFont(id, font, displayName);
}

export function wrapOpentypeFont(
  id: string,
  font: opentype.Font,
  displayName?: string
): LoadedWorkshopFont {
  const unitsPerEm = font.unitsPerEm || 1000;
  const capHeightUnits = measureCapHeightUnits(font);
  const familyEn = font.names?.fontFamily?.en;
  const name = displayName ?? familyEn ?? id;

  return {
    id,
    name,
    font,
    unitsPerEm,
    capHeightUnits,
  };
}

export function resolveFontSizeMm(
  loadedFont: LoadedWorkshopFont,
  letterHeightCm: number,
  metric: HeightMetricMode = 'capHeight'
): number {
  const targetMm = Math.max(1, letterHeightCm * 10);
  if (metric === 'emSize') {
    return targetMm;
  }
  return (targetMm / loadedFont.capHeightUnits) * loadedFont.unitsPerEm;
}

export class FontRegistry {
  private readonly fonts = new Map<string, LoadedWorkshopFont>();
  private readonly normalizedGlyphCache = new Map<string, string>();

  register(loadedFont: LoadedWorkshopFont): void {
    this.fonts.set(loadedFont.id, loadedFont);
  }

  registerFromBuffer(id: string, buffer: ArrayBuffer | Uint8Array, displayName?: string): LoadedWorkshopFont {
    const parsed = parseFontBuffer(id, buffer, displayName);
    this.register(parsed);
    return parsed;
  }

  get(fontId: string): LoadedWorkshopFont | undefined {
    return this.fonts.get(fontId);
  }

  has(fontId: string): boolean {
    return this.fonts.has(fontId);
  }

  list(): LoadedWorkshopFont[] {
    return [...this.fonts.values()];
  }

  getCachedGlyphPathData(cacheKey: string): string | undefined {
    return this.normalizedGlyphCache.get(cacheKey);
  }

  setCachedGlyphPathData(cacheKey: string, pathDataMm: string): void {
    if (this.normalizedGlyphCache.size > 2000) {
      this.normalizedGlyphCache.clear();
    }
    this.normalizedGlyphCache.set(cacheKey, pathDataMm);
  }
}
