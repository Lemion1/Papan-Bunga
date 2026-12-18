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
    targetWidthCm: overrides.targetWidthCm,
    letterSpacingMm: overrides.letterSpacingMm ?? 4,
    arcAngleDeg: overrides.arcAngleDeg ?? 0,
    joinMode: overrides.joinMode ?? 'normal',
    bridge: overrides.bridge ?? {
      thicknessMm: 4,
      positionMode: 'bottom',
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    },
    outlineOffsetMm: overrides.outlineOffsetMm,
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
    nesting: overrides.nesting,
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

    // Kata "ki" pada mode bridge menyatukan k dengan batang i, lalu titik i disambung bridge tipis ke batang i (total 1 kontur luar).
    expect(wordKi!.outerContours).toBe(1);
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

  it('menata ulang potongan hemat sterofoam (2D Auto-Nesting) tanpa tumpang tindih dan menjaga lubang huruf', () => {
    const multiLineBoard = makeBoard(
      [
        makeLine({
          id: 'l1',
          text: 'TURUT TURUT',
          arcAngleDeg: 45,
          joinMode: 'bridge',
          letterHeightCm: 10,
          yMm: 40,
        }),
        makeLine({
          id: 'l2',
          text: 'ABOB8',
          joinMode: 'normal',
          letterHeightCm: 11,
          yMm: 360,
        }),
        makeLine({
          id: 'l3',
          text: 'Aku HO',
          joinMode: 'bridge',
          letterHeightCm: 10,
          yMm: 680,
        }),
      ],
      {
        widthCm: 200,
        heightCm: 100,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: true,
          straightenArcPieces: true,
        },
      }
    );

    const designLayout = compileBoardGeometry(multiLineBoard, registry, {
      applyNesting: false,
      applyAutoAlignOrigin: false,
    });
    const nestedLayout = compileBoardGeometry(multiLineBoard, registry, {
      applyNesting: true,
    });

    expect(nestedLayout.nested).toBe(true);
    expect(nestedLayout.paths).toHaveLength(designLayout.paths.length);
    expect(nestedLayout.nestingStats).not.toBeNull();
    expect(nestedLayout.nestingStats!.fitsInSheet).toBe(true);

    // Tinggi pemakaian lembaran sterofoam harus jauh lebih hemat dibanding tata letak desain papan.
    expect(nestedLayout.contentBoundsMm!.height).toBeLessThan(
      designLayout.contentBoundsMm!.height * 0.55
    );
    expect(nestedLayout.nestingStats!.savedHeightPercent).toBeGreaterThanOrEqual(45);

    // Total lubang dalam huruf wajib tetap utuh 100% setelah penataan dan rotasi.
    const totalDesignHoles = designLayout.paths.reduce((acc, p) => acc + p.innerHoles, 0);
    const totalNestedHoles = nestedLayout.paths.reduce((acc, p) => acc + p.innerHoles, 0);
    expect(totalNestedHoles).toBe(totalDesignHoles);

    // Tidak boleh ada dua potongan yang bersinggungan atau lebih dekat dari partGapMm (6mm).
    for (let i = 0; i < nestedLayout.paths.length; i++) {
      const a = nestedLayout.paths[i]!.boundsMm;
      expect(a.x).toBeGreaterThanOrEqual(9.9);
      expect(a.y).toBeGreaterThanOrEqual(9.9);
      for (let j = i + 1; j < nestedLayout.paths.length; j++) {
        const b = nestedLayout.paths[j]!.boundsMm;
        const separatedX = a.x + a.width + 5.8 <= b.x || b.x + b.width + 5.8 <= a.x;
        const separatedY = a.y + a.height + 5.8 <= b.y || b.y + b.height + 5.8 <= a.y;
        expect(separatedX || separatedY).toBe(true);
      }
    }
  });

  it('mengukur satu kalimat tepat sesuai targetWidthCm x letterHeightCm (misal 150 cm x 10 cm)', () => {
    const board = makeBoard([
      makeLine({
        id: 'sentence-fit',
        text: 'ABOB8 TURUT',
        letterHeightCm: 10,
        targetWidthCm: 150,
        joinMode: 'bridge',
        arcAngleDeg: 0,
      }),
    ]);

    const compiled = compileBoardGeometry(board, registry, { applyNesting: false });
    expect(compiled.paths).toHaveLength(2);
    expect(compiled.contentBoundsMm).not.toBeNull();
    expect(compiled.contentBoundsMm!.width).toBeCloseTo(1500, 0);
    expect(compiled.contentBoundsMm!.height).toBeCloseTo(100, 0);

    // Pastikan seluruh lubang huruf tetap utuh setelah penskalaan lebar x tinggi kalimat (A=1, B=2, O=1, B=2, 8=2, R=1 -> total 9).
    const totalHoles = compiled.paths.reduce((acc, p) => acc + p.innerHoles, 0);
    expect(totalHoles).toBe(9);
  });

  it('mengatur panjang bridge (bridge.lengthMm) secara presisi pada mode Auto-Bridge', () => {
    const shortBridge = compileBoardGeometry(
      makeBoard([
        makeLine({
          text: 'AB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          bridge: {
            thicknessMm: 4,
            lengthMm: 4,
            positionMode: 'bottom',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    const longBridge = compileBoardGeometry(
      makeBoard([
        makeLine({
          text: 'AB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          bridge: {
            thicknessMm: 4,
            lengthMm: 20,
            positionMode: 'bottom',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    expect(shortBridge.paths).toHaveLength(1);
    expect(longBridge.paths).toHaveLength(1);
    expect(longBridge.paths[0]!.outerContours).toBe(1);
    expect(longBridge.paths[0]!.innerHoles).toBe(3);
    // Penambahan panjang bridge dari 4 mm ke 20 mm harus memperlebar kata AB sebesar ~16 mm.
    expect(longBridge.contentBoundsMm!.width - shortBridge.contentBoundsMm!.width).toBeCloseTo(
      16,
      0
    );
  });

  it('otomatis memecah ke Lembar 2 saat teks melebihi tinggi 100 x 50 cm agar tidak terpotong di tepi bawah', () => {
    const overflowBoard = makeBoard(
      [
        makeLine({
          id: 'b1',
          text: 'NEUTRONIC SOLUTIONS',
          joinMode: 'bridge',
          letterHeightCm: 14,
          targetWidthCm: 90,
        }),
        makeLine({
          id: 'b2',
          text: 'SELAMAT SUKSES',
          joinMode: 'bridge',
          letterHeightCm: 14,
          targetWidthCm: 90,
        }),
        makeLine({
          id: 'b3',
          text: 'HUT BANK MANDIRI 1041',
          joinMode: 'bridge',
          letterHeightCm: 14,
          targetWidthCm: 90,
        }),
        makeLine({
          id: 'b4',
          text: 'TUMBUH BERKELANJUTAN',
          joinMode: 'bridge',
          letterHeightCm: 14,
          targetWidthCm: 90,
        }),
      ],
      {
        widthCm: 100,
        heightCm: 50,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: true,
          straightenArcPieces: true,
        },
      }
    );

    const compiled = compileBoardGeometry(overflowBoard, registry, { applyNesting: true });
    expect(compiled.sheetCount).toBeGreaterThanOrEqual(2);
    expect(compiled.nestingStats!.fitsInSheet).toBe(true);

    // Setiap potongan di semua lembar wajib berada utuh di dalam batas 1000 x 500 mm (margin 10 mm).
    for (const p of compiled.paths) {
      expect(p.boundsMm.x).toBeGreaterThanOrEqual(9.5);
      expect(p.boundsMm.y).toBeGreaterThanOrEqual(9.5);
      expect(p.boundsMm.x + p.boundsMm.width).toBeLessThanOrEqual(990.5);
      expect(p.boundsMm.y + p.boundsMm.height).toBeLessThanOrEqual(490.5);
    }

    const svgSheet1 = exportBoardToSvg(overflowBoard, registry, {
      sheetIndex: 0,
      applyNesting: true,
    });
    const svgSheet2 = exportBoardToSvg(overflowBoard, registry, {
      sheetIndex: 1,
      applyNesting: true,
    });
    expect(svgSheet1).toContain('<path d="');
    expect(svgSheet2).toContain('<path d="');
  });

  it('mempertebal outline keluar (outlineOffsetMm) untuk kompensasi tebal kawat tanpa merusak lubang dalam huruf', () => {
    const baseBoard = makeBoard([
      makeLine({
        text: 'O',
        letterHeightCm: 10,
        joinMode: 'normal',
        outlineOffsetMm: 0,
      }),
    ]);
    const thickBoard = makeBoard([
      makeLine({
        text: 'O',
        letterHeightCm: 10,
        joinMode: 'normal',
        outlineOffsetMm: 1.0,
      }),
    ]);

    const baseCompiled = compileBoardGeometry(baseBoard, registry, { applyNesting: false });
    const thickCompiled = compileBoardGeometry(thickBoard, registry, { applyNesting: false });

    expect(baseCompiled.paths).toHaveLength(1);
    expect(thickCompiled.paths).toHaveLength(1);

    const basePath = baseCompiled.paths[0]!;
    const thickPath = thickCompiled.paths[0]!;

    expect(thickPath.outerContours).toBe(1);
    expect(thickPath.innerHoles).toBe(1);

    // Penebalan 1.0 mm di tiap sisi memperlebar tinggi dan lebar sebesar ~2.0 mm.
    expect(thickPath.boundsMm.width - basePath.boundsMm.width).toBeCloseTo(2.0, 0);
    expect(thickPath.boundsMm.height - basePath.boundsMm.height).toBeCloseTo(2.0, 0);

    // Karena huruf menebal ke dalam lubang juga, luas total terisi pada thickPath harus lebih besar.
    const baseArea = computeAbsAreaMm2(basePath.pathDataMm);
    const thickArea = computeAbsAreaMm2(thickPath.pathDataMm);
    expect(thickArea).toBeGreaterThan(baseArea + 50);

    const exportedSvg = exportBoardToSvg(thickBoard, registry);
    expect(exportedSvg.toLowerCase()).not.toContain('<text');
    expect(exportedSvg).toContain('<path d="');
  });

  it('mengatur titik mulai potong (Kiri Bawah & Kanan Atas) agar sesuai sterofoam sisaan', () => {
    const line = makeLine({
      id: 'remnant-line',
      text: 'ABOB',
      joinMode: 'bridge',
      letterHeightCm: 12,
    });

    const bottomLeftBoard = makeBoard([line], {
      widthCm: 100,
      heightCm: 50,
      originMarginMm: 10,
      nesting: {
        enabled: true,
        partGapMm: 6,
        allowRotation: false,
        straightenArcPieces: true,
        startCorner: 'bottom-left',
        startOffsetXCm: 0,
        startOffsetYCm: 0,
      },
    });
    const compiledBottomLeft = compileBoardGeometry(bottomLeftBoard, registry, {
      applyNesting: true,
    });
    expect(compiledBottomLeft.paths).toHaveLength(1);
    const blBounds = compiledBottomLeft.paths[0]!.boundsMm;
    expect(blBounds.x).toBeCloseTo(10, 1);
    expect(blBounds.y + blBounds.height).toBeCloseTo(490, 1);
    expect(compiledBottomLeft.paths[0]!.innerHoles).toBe(6);

    const topRightBoard = makeBoard([line], {
      widthCm: 100,
      heightCm: 50,
      originMarginMm: 10,
      nesting: {
        enabled: true,
        partGapMm: 6,
        allowRotation: false,
        straightenArcPieces: true,
        startCorner: 'top-right',
        startOffsetXCm: 0,
        startOffsetYCm: 0,
      },
    });
    const compiledTopRight = compileBoardGeometry(topRightBoard, registry, {
      applyNesting: true,
    });
    const trBounds = compiledTopRight.paths[0]!.boundsMm;
    expect(trBounds.y).toBeCloseTo(10, 1);
    expect(trBounds.x + trBounds.width).toBeCloseTo(990, 1);
  });

  it('menghormati offset sisaan (startOffsetXCm / startOffsetYCm) dan otomatis lanjut ke Lembar 2 saat penuh', () => {
    const offsetBoard = makeBoard(
      [
        makeLine({
          id: 'offset-line',
          text: 'AB',
          joinMode: 'bridge',
          letterHeightCm: 10,
        }),
      ],
      {
        widthCm: 100,
        heightCm: 50,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: false,
          straightenArcPieces: true,
          startCorner: 'bottom-right',
          startOffsetXCm: 25,
          startOffsetYCm: 15,
        },
      }
    );
    const compiledOffset = compileBoardGeometry(offsetBoard, registry, {
      applyNesting: true,
    });
    expect(compiledOffset.nestingStats!.fitsInSheet).toBe(true);
    const offBounds = compiledOffset.paths[0]!.boundsMm;
    expect(offBounds.x + offBounds.width).toBeCloseTo(740, 1);
    expect(offBounds.y + offBounds.height).toBeCloseTo(340, 1);

    // Offset vertikal 35 cm pada papan 50 cm hanya menyisakan ~13 cm tinggi efektif di Lembar 1.
    // Tiga kata setinggi 10 cm harus otomatis melimpah ke Lembar 2+ (area utuh tanpa offset sisaan).
    const overflowBoard = makeBoard(
      [
        makeLine({ id: 'ov1', text: 'ABOB TURUT', joinMode: 'bridge', letterHeightCm: 10 }),
        makeLine({ id: 'ov2', text: '8888 ABOB', joinMode: 'bridge', letterHeightCm: 10 }),
      ],
      {
        widthCm: 100,
        heightCm: 50,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: false,
          straightenArcPieces: true,
          startCorner: 'bottom-left',
          startOffsetXCm: 0,
          startOffsetYCm: 35,
        },
      }
    );
    const compiledOverflow = compileBoardGeometry(overflowBoard, registry, {
      applyNesting: true,
    });
    expect(compiledOverflow.nestingStats!.fitsInSheet).toBe(true);
    expect(compiledOverflow.nestingStats!.sheetCount).toBeGreaterThanOrEqual(2);
    const sheet0Paths = compiledOverflow.paths.filter((p) => p.sheetIndex === 0);
    const sheet1Paths = compiledOverflow.paths.filter((p) => p.sheetIndex >= 1);
    expect(sheet0Paths.length).toBeGreaterThanOrEqual(1);
    expect(sheet1Paths.length).toBeGreaterThanOrEqual(1);
    for (const p of sheet0Paths) {
      expect(p.boundsMm.y + p.boundsMm.height).toBeLessThanOrEqual(141);
    }
    // Lembar 2 memakai margin penuh (termasuk area bawah hingga 490mm).
    expect(Math.max(...sheet1Paths.map((p) => p.boundsMm.y + p.boundsMm.height))).toBeCloseTo(490, 1);
  });

  it('menghasilkan G-Code .tap kawat panas (Docado FCNC) kontinu dari kiri bawah dan kembali ke X0.00 Y0.00', () => {
    const board = makeBoard(
      [
        makeLine({
          id: 'hw-1',
          text: 'AB OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
        }),
      ],
      {
        widthCm: 100,
        heightCm: 50,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: false,
          straightenArcPieces: true,
          startCorner: 'bottom-left',
        },
      }
    );

    const tap = exportBoardToGCode(board, registry, {
      mode: 'hotwire',
      jobTitle: 'uji-docado.tap',
    });

    expect(tap).toContain("('uji-docado.tap'.");
    expect(tap).toContain('N00000 F500');
    expect(tap).toContain('N00010 M3 S300');
    expect(tap).toContain('(EOF)');
    expect(tap).not.toContain('G0 ');
    expect(tap).not.toContain(' Z');

    const moveRegex = /^N\d+\s+G1\s+X(-?\d+\.\d+)\s+Y(-?\d+\.\d+)$/;
    const coords: Array<{ x: number; y: number }> = [];
    for (const line of tap.split(/\r?\n/)) {
      const m = line.trim().match(moveRegex);
      if (m) {
        coords.push({ x: Number(m[1]), y: Number(m[2]) });
      }
    }

    expect(coords.length).toBeGreaterThan(20);
    // Titik potong pertama dekat origin kiri-bawah (margin ~10 mm dari X=0, Y=0).
    expect(coords[0]!.x).toBeLessThan(60);
    expect(coords[0]!.y).toBeLessThan(60);
    // Titik terakhir wajib kembali ke asal kiri-bawah (0.00, 0.00).
    const last = coords[coords.length - 1]!;
    expect(last.x).toBeCloseTo(0, 2);
    expect(last.y).toBeCloseTo(0, 2);

    // Pastikan ada segmen jembatan masuk & keluar yang persis berlawanan arah (menembus masuk lubang & menyeberang kata lalu balik).
    const directedEdges = new Set<string>();
    let reverseBridgeCount = 0;
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1]!;
      const b = coords[i]!;
      const fwd = `${a.x.toFixed(2)},${a.y.toFixed(2)}->${b.x.toFixed(2)},${b.y.toFixed(2)}`;
      const rev = `${b.x.toFixed(2)},${b.y.toFixed(2)}->${a.x.toFixed(2)},${a.y.toFixed(2)}`;
      if (directedEdges.has(rev)) {
        reverseBridgeCount++;
      } else {
        directedEdges.add(fwd);
      }
    }
    // Minimal 1 jembatan antar kata ("AB" <-> "OB") + jembatan lubang dalam ('A','B','O','B').
    expect(reverseBridgeCount).toBeGreaterThanOrEqual(4);
  });

  it('menggunakan format .tap DOCADO PathEdit 3.40 sebagai default agar menu Edit (Mirror H & Auto Join Objects) aktif', () => {
    const board = makeBoard([
      makeLine({
        id: 'pe-1',
        text: 'AB OB',
        joinMode: 'bridge',
        letterHeightCm: 10,
      }),
    ]);

    const defaultTap = exportBoardToGCode(board, registry);
    expect(defaultTap).toContain('G21');
    expect(defaultTap).toContain('G90');
    expect(defaultTap).toContain('G17');
    expect(defaultTap).toContain('G0 X');
    expect(defaultTap).toContain('M5');
    expect(defaultTap).toContain('M30');
    expect(defaultTap).not.toContain('N00000 F500');
    expect(defaultTap).not.toContain('M3 S300');
  });

  it('menjaga teks berspasi tetap rapat secara visual seperti tanpa spasi namun tanpa bridge antar kata', () => {
    const sharedBridge = {
      thicknessMm: 4,
      lengthMm: 6,
      positionMode: 'bottom' as const,
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    };

    const joinedNoSpace = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'ns-1',
          text: 'ABOB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: sharedBridge,
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    const splitWithSpace = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'ws-1',
          text: 'AB OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: sharedBridge,
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    expect(joinedNoSpace.paths).toHaveLength(1);
    expect(joinedNoSpace.contentBoundsMm!.width).toBeCloseTo(800, 0);

    // Dengan spasi, tetap 2 potongan terpisah (tanpa bridge antara 'B' dan 'O'),
    // namun lebar total dan jarak antar kata tetap rapat (6 mm), bukan celah spasi lebar.
    expect(splitWithSpace.paths).toHaveLength(2);
    expect(splitWithSpace.contentBoundsMm!.width).toBeCloseTo(800, 0);

    const [word1, word2] = splitWithSpace.paths;
    const interWordGapMm = word2!.boundsMm.x - (word1!.boundsMm.x + word1!.boundsMm.width);
    expect(interWordGapMm).toBeCloseTo(6, 0.5);
  });

  it('tidak menghitung ekor koma (,) sebagai tinggi huruf sehingga tinggi huruf tetap akurat', () => {
    const sharedBridge = {
      thicknessMm: 4,
      lengthMm: 6,
      positionMode: 'bottom' as const,
      verticalRatioPercent: 10,
      overlapMm: 1.2,
    };

    const withoutComma = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'nc-1',
          text: 'AB OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: sharedBridge,
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    const withComma = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'wc-1',
          text: 'AB, OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: sharedBridge,
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    expect(withoutComma.paths).toHaveLength(2);
    expect(withComma.paths).toHaveLength(3);

    // Tinggi dan lebar kata pertama ("AB") dan kata kedua ("OB") tetap identik karena koma tidak menerima bridge.
    const obWithoutComma = withoutComma.paths[1]!.boundsMm.height;
    const obWidthWithoutComma = withoutComma.paths[1]!.boundsMm.width;
    const obWithComma = withComma.paths[2]!.boundsMm.height;
    expect(withComma.paths[0]!.boundsMm.width).toBeCloseTo(withoutComma.paths[0]!.boundsMm.width, 0);
    expect(obWithoutComma).toBeCloseTo(100, 0);
    expect(obWithComma).toBeCloseTo(obWithoutComma, 0);
    expect(withComma.paths[2]!.boundsMm.width).toBeCloseTo(obWidthWithoutComma, 0);

    // Cek juga mode Normal ("H," dengan targetWidthCm): huruf H tetap tepat 400 x 100 mm.
    const normalWithComma = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'norm-comma',
          text: 'H,',
          joinMode: 'normal',
          letterHeightCm: 10,
          targetWidthCm: 40,
        }),
      ]),
      registry,
      { applyNesting: false }
    );
    expect(normalWithComma.paths).toHaveLength(2);
    expect(normalWithComma.paths[0]!.boundsMm.height).toBeCloseTo(100, 0);
    expect(normalWithComma.paths[0]!.boundsMm.width).toBeCloseTo(400, 0);

    // Simbol lain seperti '&' juga tidak boleh mengecilkan tinggi maupun lebar huruf.
    const withAmpersand = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'amp-comma',
          text: 'AB & OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: sharedBridge,
        }),
      ]),
      registry,
      { applyNesting: false }
    );
    expect(withAmpersand.paths).toHaveLength(3);
    expect(withAmpersand.paths[2]!.boundsMm.height).toBeCloseTo(obWithoutComma, 0);
    expect(withAmpersand.paths[2]!.boundsMm.width).toBeCloseTo(obWidthWithoutComma, 0);

    const normalWithAmpersand = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'norm-amp',
          text: 'H&',
          joinMode: 'normal',
          letterHeightCm: 10,
          targetWidthCm: 40,
        }),
      ]),
      registry,
      { applyNesting: false }
    );
    expect(normalWithAmpersand.paths).toHaveLength(2);
    expect(normalWithAmpersand.paths[0]!.boundsMm.height).toBeCloseTo(100, 0);
    expect(normalWithAmpersand.paths[0]!.boundsMm.width).toBeCloseTo(400, 0);
  });

  it('memilih posisi bridge terdekat pada mode auto (lebih singkat dari bawah mutlak)', () => {
    const autoCompiled = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'auto-tb',
          text: 'TB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          letterSpacingMm: 5,
          bridge: {
            thicknessMm: 4,
            positionMode: 'auto',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    const bottomCompiled = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'bottom-tb',
          text: 'TB',
          joinMode: 'bridge',
          letterHeightCm: 10,
          letterSpacingMm: 5,
          bridge: {
            thicknessMm: 4,
            positionMode: 'bottom',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    expect(autoCompiled.paths).toHaveLength(1);
    expect(autoCompiled.paths[0]!.outerContours).toBe(1);
    expect(autoCompiled.paths[0]!.innerHoles).toBe(2);

    // Pada pasangan "TB", celah atas di palang T jauh lebih rapat dibanding batang T di bawah.
    const autoArea = computeAbsAreaMm2(autoCompiled.paths[0]!.pathDataMm);
    const bottomArea = computeAbsAreaMm2(bottomCompiled.paths[0]!.pathDataMm);
    expect(autoArea).toBeLessThan(bottomArea - 20);
  });

  it('tidak mengecilkan tinggi huruf saat ada huruf descender (g, y) yang turun di bawah baseline', () => {
    const withDescenders = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'desc-bridge',
          text: 'AB gy',
          joinMode: 'bridge',
          letterHeightCm: 10,
          targetWidthCm: 80,
          bridge: {
            thicknessMm: 4,
            lengthMm: 6,
            positionMode: 'auto',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
        }),
      ]),
      registry,
      { applyNesting: false }
    );

    expect(withDescenders.paths).toHaveLength(2);
    expect(withDescenders.paths[0]!.boundsMm.height).toBeCloseTo(100, 0);

    const normalWithG = compileBoardGeometry(
      makeBoard([
        makeLine({
          id: 'desc-normal',
          text: 'Hg',
          joinMode: 'normal',
          letterHeightCm: 10,
          targetWidthCm: 40,
        }),
      ]),
      registry,
      { applyNesting: false }
    );
    expect(normalWithG.paths).toHaveLength(2);
    expect(normalWithG.paths[0]!.boundsMm.height).toBeCloseTo(100, 0);
  });

  it('menggeser potongan secara presisi pada Pola Potong lewat nesting.pieceOffsets', () => {
    const baseBoard = makeBoard(
      [
        makeLine({
          id: 'po-1',
          text: 'AB OB',
          joinMode: 'bridge',
          letterHeightCm: 10,
        }),
      ],
      {
        widthCm: 100,
        heightCm: 50,
        originMarginMm: 10,
        nesting: {
          enabled: true,
          partGapMm: 6,
          allowRotation: false,
          straightenArcPieces: true,
          startCorner: 'bottom-left',
        },
      }
    );

    const baseCompiled = compileBoardGeometry(baseBoard, registry, { applyNesting: true });
    expect(baseCompiled.paths).toHaveLength(2);
    const targetPieceKey = baseCompiled.paths[1]!.pieceKey!;
    expect(targetPieceKey).toBeTruthy();

    const shiftedBoard = makeBoard(baseBoard.lines, {
      ...baseBoard,
      nesting: {
        ...baseBoard.nesting!,
        pieceOffsets: {
          [targetPieceKey]: { dxMm: 35, dyMm: -22 },
        },
      },
    });
    const shiftedCompiled = compileBoardGeometry(shiftedBoard, registry, { applyNesting: true });
    expect(shiftedCompiled.paths[1]!.boundsMm.x).toBeCloseTo(
      baseCompiled.paths[1]!.boundsMm.x + 35,
      1
    );
    expect(shiftedCompiled.paths[1]!.boundsMm.y).toBeCloseTo(
      baseCompiled.paths[1]!.boundsMm.y - 22,
      1
    );

    const svg = exportBoardToSvg(shiftedBoard, registry, { applyNesting: true });
    expect(svg).toContain('<path d="');
    const tap = exportBoardToGCode(shiftedBoard, registry);
    expect(tap).toContain('G21');
  });

  it('mode auto bridge selalu menghindari bagian bawah mentok serta menyamakan tinggi bridge dalam satu kata', () => {
    const scope = createHeadlessPaperScope();
    try {
      const hhBoard = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'auto-hh',
            text: 'HH',
            joinMode: 'bridge',
            letterHeightCm: 10,
            letterSpacingMm: 8,
            bridge: {
              thicknessMm: 4,
              positionMode: 'auto',
              verticalRatioPercent: 10,
              overlapMm: 1.2,
            },
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(hhBoard.paths).toHaveLength(1);
      const hhBounds = hhBoard.paths[0]!.boundsMm;
      const hhItem = new scope.CompoundPath(hhBoard.paths[0]!.pathDataMm);
      const hhGapX = hhBounds.x + hhBounds.width * 0.5;
      const hhRay = new scope.Path.Line({
        from: [hhGapX, hhBounds.y - 5],
        to: [hhGapX, hhBounds.y + hhBounds.height + 5],
        insert: false,
      });
      const hhHits = hhItem.getIntersections(hhRay);
      expect(hhHits.length).toBeGreaterThanOrEqual(2);
      const bridgeBottomY = Math.max(...hhHits.map((h) => h.point.y));
      const clearanceFromBottomMm = hhBounds.y + hhBounds.height - bridgeBottomY;
      // Tidak boleh di bagian bawah mentok (harus minimal 12 mm di atas tepi dasar huruf).
      expect(clearanceFromBottomMm).toBeGreaterThanOrEqual(12);

      // Uji kata "HUT": celah terdekat U-T ada di palang atas T,
      // maka bridge H-U dan U-T harus sejajar sama rata di ketinggian atas tersebut.
      const normalHut = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'norm-hut',
            text: 'HUT',
            joinMode: 'normal',
            letterHeightCm: 10,
            letterSpacingMm: 6,
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(normalHut.paths).toHaveLength(3);
      const hBox = normalHut.paths[0]!.boundsMm;
      const uBox = normalHut.paths[1]!.boundsMm;
      const tBox = normalHut.paths[2]!.boundsMm;
      const gap1MidX = (hBox.x + hBox.width + uBox.x) * 0.5;
      const gap2MidX = (uBox.x + uBox.width + tBox.x) * 0.5;

      const bridgedHut = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'auto-hut',
            text: 'HUT',
            joinMode: 'bridge',
            letterHeightCm: 10,
            letterSpacingMm: 6,
            bridge: {
              thicknessMm: 4,
              positionMode: 'auto',
              verticalRatioPercent: 10,
              overlapMm: 1.2,
            },
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(bridgedHut.paths).toHaveLength(1);
      expect(bridgedHut.paths[0]!.outerContours).toBe(1);
      const hutItem = new scope.CompoundPath(bridgedHut.paths[0]!.pathDataMm);
      const hutBounds = bridgedHut.paths[0]!.boundsMm;

      const ray1 = new scope.Path.Line({
        from: [gap1MidX, hutBounds.y - 5],
        to: [gap1MidX, hutBounds.y + hutBounds.height + 5],
        insert: false,
      });
      const ray2 = new scope.Path.Line({
        from: [gap2MidX, hutBounds.y - 5],
        to: [gap2MidX, hutBounds.y + hutBounds.height + 5],
        insert: false,
      });
      const hits1 = hutItem.getIntersections(ray1);
      const hits2 = hutItem.getIntersections(ray2);
      expect(hits1.length).toBeGreaterThanOrEqual(2);
      expect(hits2.length).toBeGreaterThanOrEqual(2);

      const yCenter1 = (hits1[0]!.point.y + hits1[hits1.length - 1]!.point.y) * 0.5;
      const yCenter2 = (hits2[0]!.point.y + hits2[hits2.length - 1]!.point.y) * 0.5;
      // Kedua bridge wajib sama rata (selisih vertikal <= 3 mm) dan berada di area palang atas T.
      expect(Math.abs(yCenter1 - yCenter2)).toBeLessThanOrEqual(3);
      expect(yCenter1).toBeLessThan(hutBounds.y + 30);
    } finally {
      scope.project.clear();
    }
  });

  it('tidak memberi bridge pada simbol dan tanda baca meskipun berdempetan dengan huruf', () => {
    const abCommaOb = compileBoardGeometry(
      makeBoard([makeLine({ id: 'sym-comma', text: 'AB,OB', joinMode: 'bridge', letterSpacingMm: 6 })]),
      registry,
      { applyNesting: false, applyAutoAlignOrigin: false }
    );
    expect(abCommaOb.paths).toHaveLength(3);

    const abDotOb = compileBoardGeometry(
      makeBoard([makeLine({ id: 'sym-dot', text: 'AB.OB', joinMode: 'bridge', letterSpacingMm: 6 })]),
      registry,
      { applyNesting: false, applyAutoAlignOrigin: false }
    );
    expect(abDotOb.paths).toHaveLength(3);

    const abAmpOb = compileBoardGeometry(
      makeBoard([makeLine({ id: 'sym-amp', text: 'AB&OB', joinMode: 'bridge', letterSpacingMm: 6 })]),
      registry,
      { applyNesting: false, applyAutoAlignOrigin: false }
    );
    expect(abAmpOb.paths).toHaveLength(3);

    const hDot = compileBoardGeometry(
      makeBoard([makeLine({ id: 'sym-hdot', text: 'H.', joinMode: 'bridge', letterSpacingMm: 6 })]),
      registry,
      { applyNesting: false, applyAutoAlignOrigin: false }
    );
    expect(hDot.paths).toHaveLength(2);
    expect(hDot.paths[0]!.outerContours).toBe(1);
    expect(hDot.paths[1]!.outerContours).toBe(1);
  });

  it('menghubungkan titik pada huruf bertitik seperti i dan j dengan bridge tipis agar tidak terlepas', () => {
    const scope = createHeadlessPaperScope();
    try {
      const normalI = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'norm-i',
            text: 'i',
            joinMode: 'normal',
            letterHeightCm: 10,
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(normalI.paths).toHaveLength(1);
      expect(normalI.paths[0]!.outerContours).toBe(2);

      const bridgedI = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'bridge-i',
            text: 'i',
            joinMode: 'bridge',
            letterHeightCm: 10,
            bridge: {
              thicknessMm: 4,
              positionMode: 'auto',
              verticalRatioPercent: 50,
              overlapMm: 1.2,
            },
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(bridgedI.paths).toHaveLength(1);
      expect(bridgedI.paths[0]!.outerContours).toBe(1);
      expect(bridgedI.paths[0]!.innerHoles).toBe(0);

      // Uji lebar bridge tipis pada celah antara titik (y ~ 570..690 font unit) dan batang (y ~ 0..480 font unit).
      // Pada tinggi 10 cm (100 mm, capHeight 700 -> fontSize 142.86 mm), celah berada sekitar 25% dari atas huruf.
      const iItem = new scope.CompoundPath(bridgedI.paths[0]!.pathDataMm);
      const iBounds = bridgedI.paths[0]!.boundsMm;
      const gapY = iBounds.y + iBounds.height * 0.25;
      const ray = new scope.Path.Line({
        from: [iBounds.x - 5, gapY],
        to: [iBounds.x + iBounds.width + 5, gapY],
        insert: false,
      });
      const hits = iItem.getIntersections(ray).sort((a, b) => a.point.x - b.point.x);
      expect(hits.length).toBeGreaterThanOrEqual(2);
      const thinWidthMm = hits[hits.length - 1]!.point.x - hits[0]!.point.x;
      expect(thinWidthMm).toBeGreaterThanOrEqual(1.2);
      expect(thinWidthMm).toBeLessThanOrEqual(3.0);
      expect(thinWidthMm).toBeLessThan(4.0);
      expect(thinWidthMm).toBeLessThan(iBounds.width);

      // Pastikan 'j' tetap tersambung titiknya dan descender j tidak mengecilkan tinggi relatif terhadap 'H'.
      const bridgedHj = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'bridge-hj',
            text: 'Hj',
            joinMode: 'bridge',
            letterHeightCm: 10,
            letterSpacingMm: 6,
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(bridgedHj.paths).toHaveLength(1);
      expect(bridgedHj.paths[0]!.outerContours).toBe(1);
      expect(bridgedHj.paths[0]!.innerHoles).toBe(0);

      // Teks melengkung dengan huruf 'i' ("ki" arc +45 deg) tetap menyatu utuh.
      const arcKi = compileBoardGeometry(
        makeBoard([
          makeLine({
            id: 'arc-ki',
            text: 'ki',
            joinMode: 'bridge',
            letterHeightCm: 10,
            arcAngleDeg: 45,
          }),
        ]),
        registry,
        { applyNesting: false, applyAutoAlignOrigin: false }
      );
      expect(arcKi.paths).toHaveLength(1);
      expect(arcKi.paths[0]!.outerContours).toBe(1);
      expect(arcKi.paths[0]!.innerHoles).toBe(0);
    } finally {
      scope.project.clear();
    }
  });
});
