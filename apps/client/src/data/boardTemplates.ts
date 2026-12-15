import {
  DEFAULT_NESTING_CONFIG,
  type BoardDesignSpec,
  type FontDto,
  type TextLineSpec,
} from '@styro/vector-engine';

export interface BoardSizePreset {
  id: string;
  label: string;
  widthCm: number;
  heightCm: number;
}

export const BOARD_SIZE_PRESETS: BoardSizePreset[] = [
  { id: '100x50', label: '100 x 50 cm', widthCm: 100, heightCm: 50 },
  { id: '200x100', label: '200 x 100 cm', widthCm: 200, heightCm: 100 },
];

export function createDefaultLine(
  index: number,
  fontId: string,
  overrides: Partial<TextLineSpec> = {}
): TextLineSpec {
  return {
    id: overrides.id ?? `baris-${Date.now()}-${index}`,
    text: overrides.text ?? '',
    fontId: overrides.fontId ?? fontId,
    letterHeightCm: overrides.letterHeightCm ?? 10,
    targetWidthCm: overrides.targetWidthCm !== undefined ? overrides.targetWidthCm : 80,
    letterSpacingMm: overrides.letterSpacingMm ?? 3,
    arcAngleDeg: overrides.arcAngleDeg ?? 0,
    joinMode: overrides.joinMode ?? 'bridge',
    bridge: overrides.bridge ?? {
      thicknessMm: 4,
      lengthMm: 6,
      positionMode: 'bottom',
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    },
    xMm: overrides.xMm ?? 20,
    yMm: overrides.yMm ?? 40 + index * 110,
    alignCenter: overrides.alignCenter ?? false,
  };
}

export function createEmptyBoardDesign(
  fonts: FontDto[],
  widthCm = 100,
  heightCm = 50
): BoardDesignSpec {
  const defaultFontId = fonts[0]?.id ?? 'builtin-playbill';
  const yStart = Math.round((heightCm * 10) * 0.3);
  const defaultSentenceWidthCm = Math.max(20, Math.min(150, Math.round(widthCm * 0.8)));

  return {
    widthCm,
    heightCm,
    autoAlignOrigin: true,
    originMarginMm: 10,
    dpiMode: 'inkscape_90',
    nesting: { ...DEFAULT_NESTING_CONFIG },
    lines: [
      createDefaultLine(1, defaultFontId, {
        id: 'baris-1',
        text: '',
        letterHeightCm: Math.max(5, Math.round((heightCm / 50) * 10)),
        targetWidthCm: defaultSentenceWidthCm,
        yMm: yStart,
      }),
    ],
  };
}
