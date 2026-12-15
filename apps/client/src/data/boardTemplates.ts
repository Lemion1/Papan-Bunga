import type { BoardDesignSpec, FontDto, TemplateKey, TextLineSpec } from '@styro/vector-engine';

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

export interface JakartaTemplateOption {
  key: TemplateKey;
  label: string;
  summary: string;
}

export const JAKARTA_TEMPLATES: JakartaTemplateOption[] = [
  {
    key: 'duka_cita',
    label: 'Duka Cita',
    summary: '5 baris standar Jakarta (judul lengkung, script, nama almarhum, keterangan, pengirim)',
  },
  {
    key: 'selamat_sukses',
    label: 'Selamat & Sukses',
    summary: '5 baris pembukaan usaha, pelantikan, atau peresmian kantor',
  },
  {
    key: 'happy_wedding',
    label: 'Happy Wedding',
    summary: '5 baris ucapan pernikahan dengan variasi huruf balok dan script',
  },
  {
    key: 'custom',
    label: 'Canvas Kosong',
    summary: '1 baris teks awal siap susun bebas',
  },
];

function pickFontId(fonts: FontDto[], preferredId: string, fallbackCategory: 'block' | 'script'): string {
  const exact = fonts.find((f) => f.id === preferredId);
  if (exact) return exact.id;
  const byCat = fonts.find((f) => f.category === fallbackCategory);
  if (byCat) return byCat.id;
  return fonts[0]?.id ?? preferredId;
}

export function createDefaultLine(
  index: number,
  fontId: string,
  overrides: Partial<TextLineSpec> = {}
): TextLineSpec {
  return {
    id: overrides.id ?? `baris-${Date.now()}-${index}`,
    text: overrides.text ?? 'TEKS BARU',
    fontId: overrides.fontId ?? fontId,
    letterHeightCm: overrides.letterHeightCm ?? 10,
    letterSpacingMm: overrides.letterSpacingMm ?? 3,
    arcAngleDeg: overrides.arcAngleDeg ?? 0,
    joinMode: overrides.joinMode ?? 'bridge',
    bridge: overrides.bridge ?? {
      thicknessMm: 4,
      positionMode: 'bottom',
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    },
    xMm: overrides.xMm ?? 60,
    yMm: overrides.yMm ?? 80 + index * 140,
    alignCenter: overrides.alignCenter ?? true,
  };
}

export function buildTemplateDesign(
  templateKey: TemplateKey,
  fonts: FontDto[],
  widthCm = 200,
  heightCm = 100
): BoardDesignSpec {
  const scaleFactor = heightCm / 100;
  const anton = pickFontId(fonts, 'builtin-anton', 'block');
  const bebas = pickFontId(fonts, 'builtin-bebas-neue', 'block');
  const poppins = pickFontId(fonts, 'builtin-poppins-bold', 'block');
  const pacifico = pickFontId(fonts, 'builtin-pacifico', 'script');

  const h = (cm: number) => Math.max(3, Math.round(cm * scaleFactor * 2) / 2);
  const y = (mm: number) => Math.round(mm * scaleFactor);

  let lines: TextLineSpec[];

  if (templateKey === 'duka_cita') {
    lines = [
      createDefaultLine(1, anton, {
        id: 'baris-1',
        text: 'TURUT BERDUKA CITA',
        letterHeightCm: h(11),
        letterSpacingMm: 3,
        arcAngleDeg: 32,
        joinMode: 'bridge',
        bridge: { thicknessMm: 4, positionMode: 'bottom', verticalRatioPercent: 10, overlapMm: 1.2 },
        yMm: y(45),
      }),
      createDefaultLine(2, pacifico, {
        id: 'baris-2',
        text: 'Atas Meninggalnya',
        letterHeightCm: h(7.5),
        letterSpacingMm: -1,
        arcAngleDeg: 0,
        joinMode: 'weld',
        yMm: y(265),
      }),
      createDefaultLine(3, anton, {
        id: 'baris-3',
        text: 'NAMA ALMARHUM',
        letterHeightCm: h(13),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        bridge: { thicknessMm: 4.5, positionMode: 'bottom', verticalRatioPercent: 10, overlapMm: 1.2 },
        yMm: y(400),
      }),
      createDefaultLine(4, poppins, {
        id: 'baris-4',
        text: 'Keterangan Keluarga / Jabatan',
        letterHeightCm: h(6),
        letterSpacingMm: 2.5,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        bridge: { thicknessMm: 3.5, positionMode: 'middle', verticalRatioPercent: 50, overlapMm: 1.2 },
        yMm: y(585),
      }),
      createDefaultLine(5, bebas, {
        id: 'baris-5',
        text: 'NAMA PENGIRIM',
        letterHeightCm: h(14),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'normal',
        yMm: y(740),
      }),
    ];
  } else if (templateKey === 'selamat_sukses') {
    lines = [
      createDefaultLine(1, anton, {
        id: 'baris-1',
        text: 'SELAMAT & SUKSES',
        letterHeightCm: h(11),
        letterSpacingMm: 3,
        arcAngleDeg: 30,
        joinMode: 'bridge',
        yMm: y(45),
      }),
      createDefaultLine(2, pacifico, {
        id: 'baris-2',
        text: 'Atas Peresmian',
        letterHeightCm: h(7.5),
        letterSpacingMm: -1,
        arcAngleDeg: 0,
        joinMode: 'weld',
        yMm: y(265),
      }),
      createDefaultLine(3, anton, {
        id: 'baris-3',
        text: 'NAMA USAHA / ACARA',
        letterHeightCm: h(13),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        yMm: y(400),
      }),
      createDefaultLine(4, poppins, {
        id: 'baris-4',
        text: 'Semoga Semakin Maju & Sukses',
        letterHeightCm: h(6),
        letterSpacingMm: 2.5,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        bridge: { thicknessMm: 3.5, positionMode: 'middle', verticalRatioPercent: 50, overlapMm: 1.2 },
        yMm: y(585),
      }),
      createDefaultLine(5, bebas, {
        id: 'baris-5',
        text: 'NAMA PENGIRIM',
        letterHeightCm: h(14),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'normal',
        yMm: y(740),
      }),
    ];
  } else if (templateKey === 'happy_wedding') {
    lines = [
      createDefaultLine(1, anton, {
        id: 'baris-1',
        text: 'HAPPY WEDDING',
        letterHeightCm: h(11.5),
        letterSpacingMm: 3,
        arcAngleDeg: 28,
        joinMode: 'bridge',
        yMm: y(45),
      }),
      createDefaultLine(2, pacifico, {
        id: 'baris-2',
        text: 'Selamat Berbahagia',
        letterHeightCm: h(7.5),
        letterSpacingMm: -1,
        arcAngleDeg: 0,
        joinMode: 'weld',
        yMm: y(265),
      }),
      createDefaultLine(3, anton, {
        id: 'baris-3',
        text: 'MEMPELAI A & B',
        letterHeightCm: h(13.5),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        yMm: y(400),
      }),
      createDefaultLine(4, poppins, {
        id: 'baris-4',
        text: 'Semoga Langgeng Selamanya',
        letterHeightCm: h(6),
        letterSpacingMm: 2.5,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        bridge: { thicknessMm: 3.5, positionMode: 'middle', verticalRatioPercent: 50, overlapMm: 1.2 },
        yMm: y(585),
      }),
      createDefaultLine(5, bebas, {
        id: 'baris-5',
        text: 'NAMA PENGIRIM',
        letterHeightCm: h(14),
        letterSpacingMm: 4,
        arcAngleDeg: 0,
        joinMode: 'normal',
        yMm: y(740),
      }),
    ];
  } else {
    lines = [
      createDefaultLine(1, anton, {
        id: 'baris-1',
        text: 'TEKS PAPAN BUNGA',
        letterHeightCm: h(12),
        letterSpacingMm: 3,
        arcAngleDeg: 0,
        joinMode: 'bridge',
        yMm: y(380),
      }),
    ];
  }

  return {
    widthCm,
    heightCm,
    autoAlignOrigin: true,
    originMarginMm: 10,
    dpiMode: 'inkscape_90',
    lines,
  };
}
