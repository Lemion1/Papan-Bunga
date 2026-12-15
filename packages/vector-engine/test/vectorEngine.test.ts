import { beforeAll, describe, expect, it } from 'vitest';
import {
  DPI_PX_PER_MM,
  FontRegistry,
  compileBoardGeometry,
  createHeadlessPaperScope,
  exportBoardToGCode,
  exportBoardToSvg,
  type BoardDesignSpec,
  type TextLineSpec,
} from '../src/index.js';
import { createWorkshopTestFontBuffer } from './testFontFixture.js';

const FONT_ID = 'workshop-test-font';

function makeLine(overrides: Partial<TextLineSpec>): TextLineSpec {
  return {
    id: overrides.id ?? 'line-1',
    text: overrides.text ?? 'H',
    fontId: overrides.fontId ?? FONT_ID,
    letterHeightCm: overrides.letterHeightCm ?? 10,
    letterSpacingMm: overrides.letterSpacingMm ?? 4,
    arcAngleDeg: overrides.arcAngleDeg ?? 0,
    joinMode: overrides.joinMode ?? 'normal',
    bridge: overrides.bridge ?? {
      thicknessMm: 4,
      positionMode: 'bottom',
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    },
    xMm: overrides.xMm ?? 50,
    yMm: overrides.yMm ?? 50,
    alignCenter: overrides.alignCenter ?? true,
  };
}

function makeBoard(lines: TextLineSpec[], overrides: Partial<BoardDesignSpec> = {}): BoardDesignSpec {
  return {
    widthCm: overrides.widthCm ?? 200,
    heightCm: overrides.heightCm ?? 100,
    autoAlignOrigin: overrides.autoAlignOrigin ?? false,
    originMarginMm: overrides.originMarginMm ?? 10,
    dpiMode: overrides.dpiMode ?? 'inkscape_90',
    lines,
  };
}

function computeAbsAreaMm2(pathDataMm: string): number {
  const scope = createHeadlessPaperScope();
  try {
    const item = new scope.CompoundPath(pathDataMm);
    return Math.abs(item.area);
  } finally {
    scope.project.clear();
  }
}

describe('@styro/vector-engine core rules', () => {
  const registry = new FontRegistry();

  beforeAll(() => {
    const buffer = createWorkshopTestFontBuffer();
    registry.registerFromBuffer(FONT_ID, buffer, 'Styro Workshop Test');
  });

  it('menghasilkan SVG murni berbasis <path> tanpa satu pun tag <text>', () => {
    const board = makeBoard([
      makeLine({ id: 'l1', text: 'TURUT', arcAngleDeg: 35, joinMode: 'bridge' }),
      makeLine({ id: 'l2', text: 'ABOB8', yMm: 220, joinMode: 'normal' }),
    ]);

    const svg = exportBoardToSvg(board, registry, { dpiMode: 'inkscape_90' });

    expect(svg).toContain('<svg ');
    expect(svg).toContain('<path d="M');
    expect(svg).toContain('fill="none" stroke="#000000" stroke-width="0.2mm"');
    expect(svg.toLowerCase()).not.toContain('<text');
    expect(svg.toLowerCase()).not.toContain('<tspan');
  });

  it('mengkalibrasi tinggi huruf fisik (capHeight) akurat 1:1 dalam milimeter', () => {
    const board = makeBoard([makeLine({ text: 'H', letterHeightCm: 12 })]);
    const compiled = compileBoardGeometry(board, registry);

    expect(compiled.paths).toHaveLength(1);
    expect(compiled.paths[0]!.boundsMm.height).toBeCloseTo(120, 1);
  });

  it('mempertahankan lubang dalam huruf (CompoundPath) termasuk font dengan winding cacat serta menyatukan stroke silang', () => {
    const board = makeBoard([
      makeLine({
        text: 'O A B 8 X i',
        joinMode: 'normal',
        letterHeightCm: 10,
      }),
    ]);

    const compiled = compileBoardGeometry(board, registry);
    expect(compiled.paths).toHaveLength(6);

    const [glyphO, glyphA, glyphB, glyph8, glyphX, glyphI] = compiled.paths;

    // O dan A masing-masing wajib memiliki 1 kontur luar dan 1 lubang dalam.
    expect(glyphO!.outerContours).toBe(1);
    expect(glyphO!.innerHoles).toBe(1);

    expect(glyphA!.outerContours).toBe(1);
    expect(glyphA!.innerHoles).toBe(1);

    // B dan 8 (meski winding lubang 8 searah dengan kontur luar) wajib memiliki 2 lubang dalam.
    expect(glyphB!.outerContours).toBe(1);
    expect(glyphB!.innerHoles).toBe(2);

    expect(glyph8!.outerContours).toBe(1);
    expect(glyph8!.innerHoles).toBe(2);

    // X tersusun dari 2 batang menyilang: wajib menyatu jadi 1 kontur tanpa lubang palsu di tengah.
    expect(glyphX!.outerContours).toBe(1);
    expect(glyphX!.innerHoles).toBe(0);

    // i memiliki batang + titik terpisah: 2 kontur luar, 0 lubang.
    expect(glyphI!.outerContours).toBe(2);
    expect(glyphI!.innerHoles).toBe(0);
  });

  it('menyambung huruf per kata dengan Auto-Bridge (A-k-u) tanpa melewati spasi dan tetap menjaga lubang dalam', () => {
    const normalBoard = makeBoard([
      makeLine({ text: 'AB OB', joinMode: 'normal', letterSpacingMm: 8 }),
    ]);
    const bridgedBoard = makeBoard([
      makeLine({
        text: 'AB OB',
        joinMode: 'bridge',
        letterSpacingMm: 8,
        bridge: {
          thicknessMm: 4,
          positionMode: 'bottom',
          verticalRatioPercent: 10,
          overlapMm: 1.2,
        },
      }),
    ]);

    const normalCompiled = compileBoardGeometry(normalBoard, registry);
    const bridgedCompiled = compileBoardGeometry(bridgedBoard, registry);

    expect(normalCompiled.paths).toHaveLength(4);
    // Dua kata ("AB" dan "OB") menghasilkan tepat 2 path gabungan yang terpisah oleh spasi.
    expect(bridgedCompiled.paths).toHaveLength(2);

    const [wordAB, wordOB] = bridgedCompiled.paths;
    expect(wordAB!.outerContours).toBe(1);
    expect(wordAB!.innerHoles).toBe(3);

    expect(wordOB!.outerContours).toBe(1);
    expect(wordOB!.innerHoles).toBe(3);

    // Luas kata tersambung harus lebih besar dari jumlah luas huruf terpisah (bukti balok bridge menyatu).
    const unbridgedAreaAB =
      computeAbsAreaMm2(normalCompiled.paths[0]!.pathDataMm) +
      computeAbsAreaMm2(normalCompiled.paths[1]!.pathDataMm);
    const bridgedAreaAB = computeAbsAreaMm2(wordAB!.pathDataMm);
    expect(bridgedAreaAB).toBeGreaterThan(unbridgedAreaAB + 20);
  });

  it('menangani overhang huruf T, kemiringan A-V, variasi Aku, dan celah titik huruf i pada Auto-Bridge', () => {
    const board = makeBoard([
      makeLine({
        id: 'overhang-line',
        text: 'TO AV Aku ki',
        joinMode: 'bridge',
        letterSpacingMm: 6,
        bridge: {
          thicknessMm: 4,
          positionMode: 'custom',
          verticalRatioPercent: 80,
          overlapMm: 1.2,
        },
      }),
    ]);

    const compiled = compileBoardGeometry(board, registry);
    expect(compiled.paths).toHaveLength(4);

    const [wordTO, wordAV, wordAku, wordKi] = compiled.paths;

    // Bridge pada TO wajib menembus batang tengah T, menyatukan T dan O menjadi 1 kontur luar + 1 lubang O.
    expect(wordTO!.outerContours).toBe(1);
    expect(wordTO!.innerHoles).toBe(1);

    // Bridge pada AV wajib menembus kaki miring A dan V menjadi 1 kontur luar + 1 lubang A.
    expect(wordAV!.outerContours).toBe(1);
    expect(wordAV!.innerHoles).toBe(1);

    // Kata campuran huruf besar-kecil "Aku" menyatu utuh menjadi 1 kontur luar + 1 lubang A.
    expect(wordAku!.outerContours).toBe(1);
    expect(wordAku!.innerHoles).toBe(1);

    // Kata "ki" pada rasio tinggi 80% otomatis turun ke batang i sehingga batang menyatu ke k (1 kontur gabungan + 1 titik i).
    expect(wordKi!.outerContours).toBe(2);
    expect(wordKi!.innerHoles).toBe(0);
  });

  it('menggabungkan huruf bersinggungan dengan bersih pada mode Weld Script per kata', () => {
    const weldedBoard = makeBoard([
      makeLine({
        text: 'ae ae',
        joinMode: 'weld',
        letterSpacingMm: -6,
        letterHeightCm: 10,
      }),
    ]);

    const compiled = compileBoardGeometry(weldedBoard, registry);
    expect(compiled.paths).toHaveLength(2);

    for (const wordEntry of compiled.paths) {
      expect(wordEntry.outerContours).toBe(1);
      expect(wordEntry.innerHoles).toBe(2);
    }
  });

  it('membentuk teks melengkung (Arc Text -90 s/d +90 derajat) terintegrasi dengan Auto-Bridge', () => {
    const straight = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT', arcAngleDeg: 0, joinMode: 'bridge' })]),
      registry
    );
    const rainbowArc = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT', arcAngleDeg: 55, joinMode: 'bridge' })]),
      registry
    );
    const smileArc = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT', arcAngleDeg: -55, joinMode: 'bridge' })]),
      registry
    );

    expect(rainbowArc.paths).toHaveLength(1);
    expect(smileArc.paths).toHaveLength(1);

    // Seluruh 5 huruf "TURUT" pada busur lengkung positif maupun negatif tetap tersambung utuh (1 siluet luar + 1 lubang R).
    expect(rainbowArc.paths[0]!.outerContours).toBe(1);
    expect(rainbowArc.paths[0]!.innerHoles).toBe(1);
    expect(smileArc.paths[0]!.outerContours).toBe(1);
    expect(smileArc.paths[0]!.innerHoles).toBe(1);

    // Lengkungan menambah tinggi total bounding box dibanding teks lurus.
    expect(rainbowArc.contentBoundsMm!.height).toBeGreaterThan(
      straight.contentBoundsMm!.height + 15
    );
    expect(smileArc.contentBoundsMm!.height).toBeGreaterThan(
      straight.contentBoundsMm!.height + 15
    );

    // Verifikasi arah lengkungan per huruf: pada +60 derajat huruf tengah (R) lebih tinggi (Y lebih kecil) dari huruf tepi (T),
    // sedangkan pada -60 derajat huruf tengah (R) lebih rendah (Y lebih besar) dari huruf tepi (T).
    const rainbowGlyphs = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT', arcAngleDeg: 60, joinMode: 'normal', yMm: 100 })]),
      registry
    );
    const smileGlyphs = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT', arcAngleDeg: -60, joinMode: 'normal', yMm: 100 })]),
      registry
    );

    expect(rainbowGlyphs.paths[2]!.boundsMm.y).toBeLessThan(rainbowGlyphs.paths[0]!.boundsMm.y - 10);
    expect(smileGlyphs.paths[2]!.boundsMm.y).toBeGreaterThan(smileGlyphs.paths[0]!.boundsMm.y + 10);

    // Batas ekstrem -90 dan +90 derajat tetap menghasilkan geometri utuh tanpa tabrakan kontur.
    const extremePos = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT BERDUKA', arcAngleDeg: 90, joinMode: 'bridge' })]),
      registry
    );
    const extremeNeg = compileBoardGeometry(
      makeBoard([makeLine({ text: 'TURUT BERDUKA', arcAngleDeg: -90, joinMode: 'bridge' })]),
      registry
    );
    expect(extremePos.paths).toHaveLength(2);
    expect(extremeNeg.paths).toHaveLength(2);
  });

  it('mengekspor skala presisi untuk Inkscape 90 DPI vs 96 DPI dan menerapkan Auto-Align Origin', () => {
    const design = makeBoard(
      [makeLine({ text: 'H', letterHeightCm: 10, xMm: 300, yMm: 250, alignCenter: false })],
      {
        widthCm: 200,
        heightCm: 100,
        autoAlignOrigin: true,
        originMarginMm: 10,
      }
    );

    const svg90 = exportBoardToSvg(design, registry, { dpiMode: 'inkscape_90' });
    const svg96 = exportBoardToSvg(design, registry, { dpiMode: 'inkscape_96' });

    expect(svg90).toContain('width="2000mm" height="1000mm"');
    expect(svg90).toContain('viewBox="0 0 7086.614 3543.307"');

    expect(svg96).toContain('width="2000mm" height="1000mm"');
    expect(svg96).toContain('viewBox="0 0 7559.056 3779.528"');

    const match90 = svg90.match(/<path d="([^"]+)"/);
    const match96 = svg96.match(/<path d="([^"]+)"/);
    expect(match90).not.toBeNull();
    expect(match96).not.toBeNull();

    const scope = createHeadlessPaperScope();
    try {
      const p90 = new scope.CompoundPath(match90![1]!);
      const p96 = new scope.CompoundPath(match96![1]!);

      // Tinggi 'H' 10 cm = 100 mm -> 354.3307 px pada 90 DPI dan 377.9528 px pada 96 DPI.
      expect(p90.bounds.height).toBeCloseTo(100 * DPI_PX_PER_MM.inkscape_90, 1);
      expect(p96.bounds.height).toBeCloseTo(100 * DPI_PX_PER_MM.inkscape_96, 1);

      // Auto-Align Origin dengan margin 10 mm menempatkan pojok kiri-atas tepat di 10 mm * pxPerMm.
      expect(p90.bounds.left).toBeCloseTo(10 * DPI_PX_PER_MM.inkscape_90, 1);
      expect(p90.bounds.top).toBeCloseTo(10 * DPI_PX_PER_MM.inkscape_90, 1);

      expect(p96.bounds.left).toBeCloseTo(10 * DPI_PX_PER_MM.inkscape_96, 1);
      expect(p96.bounds.top).toBeCloseTo(10 * DPI_PX_PER_MM.inkscape_96, 1);
    } finally {
      scope.project.clear();
    }
  });

  it('mengonversi kurva Bezier ke G-Code (.tap) dengan flattening 0.2mm dan memotong lubang dalam lebih dulu', () => {
    const design = makeBoard([makeLine({ text: 'O', letterHeightCm: 10 })], {
      widthCm: 100,
      heightCm: 50,
      autoAlignOrigin: true,
      originMarginMm: 10,
    });

    const routerTap = exportBoardToGCode(design, registry, {
      mode: 'router',
      flattenToleranceMm: 0.2,
      zSafe: 5,
      zCut: -20,
      feedRate: 1500,
    });

    expect(routerTap).toContain('G21');
    expect(routerTap).toContain('G0 Z5.000');
    expect(routerTap).toContain('G1 Z-20.000');
    expect(routerTap).toContain('F1500');

    // Pisahkan blok kontur berdasarkan perintah turun pahat G1 Z-20.000.
    const plungeBlocks = routerTap.split('G1 Z-20.000').slice(1);
    expect(plungeBlocks).toHaveLength(2);

    const parseBlockSpanX = (block: string): number => {
      const xs: number[] = [];
      const regex = /G1 X([0-9.-]+) Y([0-9.-]+)/g;
      let m: RegExpExecArray | null;
      while ((m = regex.exec(block)) !== null) {
        xs.push(Number(m[1]));
      }
      return Math.max(...xs) - Math.min(...xs);
    };

    const firstCutSpanX = parseBlockSpanX(plungeBlocks[0]!);
    const secondCutSpanX = parseBlockSpanX(plungeBlocks[1]!);

    // Kontur pertama yang dipotong wajib lubang dalam O (bentang X lebih kecil dari kontur luar O).
    expect(firstCutSpanX).toBeGreaterThan(20);
    expect(secondCutSpanX).toBeGreaterThan(firstCutSpanX + 20);

    // Mode hotwire 2-axis tidak boleh mengandung pergerakan sumbu Z.
    const hotwireTap = exportBoardToGCode(design, registry, {
      mode: 'hotwire',
      flattenToleranceMm: 0.2,
    });
    expect(hotwireTap).not.toContain(' Z');
  });
});
