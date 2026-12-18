import opentype from 'opentype.js';

function addRectContour(
  path: opentype.Path,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  clockwiseInFontUp = true
): void {
  if (clockwiseInFontUp) {
    path.moveTo(x1, y1);
    path.lineTo(x1, y2);
    path.lineTo(x2, y2);
    path.lineTo(x2, y1);
    path.close();
  } else {
    path.moveTo(x1, y1);
    path.lineTo(x2, y1);
    path.lineTo(x2, y2);
    path.lineTo(x1, y2);
    path.close();
  }
}

function addEllipseBezierContour(
  path: opentype.Path,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  counterClockwise = false
): void {
  const k = 0.5522847498;
  const ox = rx * k;
  const oy = ry * k;

  if (!counterClockwise) {
    path.moveTo(cx, cy + ry);
    path.curveTo(cx + ox, cy + ry, cx + rx, cy + oy, cx + rx, cy);
    path.curveTo(cx + rx, cy - oy, cx + ox, cy - ry, cx, cy - ry);
    path.curveTo(cx - ox, cy - ry, cx - rx, cy - oy, cx - rx, cy);
    path.curveTo(cx - rx, cy + oy, cx - ox, cy + ry, cx, cy + ry);
    path.close();
  } else {
    path.moveTo(cx, cy + ry);
    path.curveTo(cx - ox, cy + ry, cx - rx, cy + oy, cx - rx, cy);
    path.curveTo(cx - rx, cy - oy, cx - ox, cy - ry, cx, cy - ry);
    path.curveTo(cx + ox, cy - ry, cx + rx, cy - oy, cx + rx, cy);
    path.curveTo(cx + rx, cy + oy, cx + ox, cy + ry, cx, cy + ry);
    path.close();
  }
}

export function createWorkshopTestFontBuffer(): ArrayBuffer {
  const notdefGlyph = new opentype.Glyph({
    name: '.notdef',
    unicode: 0,
    advanceWidth: 500,
    path: new opentype.Path(),
  });

  const spaceGlyph = new opentype.Glyph({
    name: 'space',
    unicode: 32,
    advanceWidth: 300,
    path: new opentype.Path(),
  });

  // 'H': tinggi tepat 700 unit (capHeight referensi = 700 pada unitsPerEm = 1000).
  const hPath = new opentype.Path();
  addRectContour(hPath, 40, 0, 160, 700);
  addRectContour(hPath, 440, 0, 560, 700);
  addRectContour(hPath, 140, 290, 460, 410);
  const hGlyph = new opentype.Glyph({
    name: 'H',
    unicode: 'H'.charCodeAt(0),
    advanceWidth: 600,
    path: hPath,
  });

  // 'O': kurva Bezier murni dengan 1 lubang dalam.
  const oPath = new opentype.Path();
  addEllipseBezierContour(oPath, 310, 350, 270, 350, false);
  addEllipseBezierContour(oPath, 310, 350, 140, 220, true);
  const oGlyph = new opentype.Glyph({
    name: 'O',
    unicode: 'O'.charCodeAt(0),
    advanceWidth: 620,
    path: oPath,
  });

  // 'B': 1 kontur luar + 2 lubang dalam.
  const bPath = new opentype.Path();
  addRectContour(bPath, 40, 0, 560, 700, true);
  addRectContour(bPath, 170, 400, 430, 590, false);
  addRectContour(bPath, 170, 110, 430, 300, false);
  const bGlyph = new opentype.Glyph({
    name: 'B',
    unicode: 'B'.charCodeAt(0),
    advanceWidth: 600,
    path: bPath,
  });

  // '8': sengaja memakai winding lubang yang SAMA dengan kontur luar untuk menguji pemulihan font cacat.
  const eightPath = new opentype.Path();
  addRectContour(eightPath, 50, 0, 550, 700, true);
  addRectContour(eightPath, 170, 400, 430, 580, true);
  addRectContour(eightPath, 170, 120, 430, 300, true);
  const eightGlyph = new opentype.Glyph({
    name: 'eight',
    unicode: '8'.charCodeAt(0),
    advanceWidth: 600,
    path: eightPath,
  });

  // 'A': segitiga miring + 1 lubang segitiga.
  const aPath = new opentype.Path();
  aPath.moveTo(30, 0);
  aPath.lineTo(260, 700);
  aPath.lineTo(380, 700);
  aPath.lineTo(610, 0);
  aPath.lineTo(470, 0);
  aPath.lineTo(420, 170);
  aPath.lineTo(220, 170);
  aPath.lineTo(170, 0);
  aPath.close();

  aPath.moveTo(255, 290);
  aPath.lineTo(385, 290);
  aPath.lineTo(320, 530);
  aPath.close();

  const aGlyph = new opentype.Glyph({
    name: 'A',
    unicode: 'A'.charCodeAt(0),
    advanceWidth: 640,
    path: aPath,
  });

  // 'V': miring terbalik (lebar di atas, sempit di bawah) untuk uji sambung miring A-V.
  const vPath = new opentype.Path();
  vPath.moveTo(30, 700);
  vPath.lineTo(170, 700);
  vPath.lineTo(320, 180);
  vPath.lineTo(470, 700);
  vPath.lineTo(610, 700);
  vPath.lineTo(380, 0);
  vPath.lineTo(260, 0);
  vPath.close();
  const vGlyph = new opentype.Glyph({
    name: 'V',
    unicode: 'V'.charCodeAt(0),
    advanceWidth: 640,
    path: vPath,
  });

  // 'T': atap lebar (0..600) namun batang bawah di tengah (235..365) untuk uji overhang Auto-Bridge.
  const tPath = new opentype.Path();
  addRectContour(tPath, 235, 0, 365, 600);
  addRectContour(tPath, 20, 560, 580, 700);
  const tGlyph = new opentype.Glyph({
    name: 'T',
    unicode: 'T'.charCodeAt(0),
    advanceWidth: 600,
    path: tPath,
  });

  // 'U': huruf balok standar untuk uji kata melengkung "TURUT".
  const uCapPath = new opentype.Path();
  uCapPath.moveTo(40, 700);
  uCapPath.lineTo(170, 700);
  uCapPath.lineTo(170, 130);
  uCapPath.lineTo(430, 130);
  uCapPath.lineTo(430, 700);
  uCapPath.lineTo(560, 700);
  uCapPath.lineTo(560, 0);
  uCapPath.lineTo(40, 0);
  uCapPath.close();
  const uCapGlyph = new opentype.Glyph({
    name: 'U',
    unicode: 'U'.charCodeAt(0),
    advanceWidth: 600,
    path: uCapPath,
  });

  // 'R': huruf dengan 1 lubang dalam untuk kata "TURUT".
  const rPath = new opentype.Path();
  addRectContour(rPath, 40, 0, 540, 700, true);
  addRectContour(rPath, 170, 410, 410, 580, false);
  addRectContour(rPath, 190, 0, 390, 260, false);
  // Koreksi: lubang bawah yang memotong tepi tidak boleh tertutup di dalam; kita bentuk R utuh 1 lubang atas.
  const rCleanPath = new opentype.Path();
  rCleanPath.moveTo(40, 0);
  rCleanPath.lineTo(40, 700);
  rCleanPath.lineTo(540, 700);
  rCleanPath.lineTo(540, 340);
  rCleanPath.lineTo(390, 340);
  rCleanPath.lineTo(550, 0);
  rCleanPath.lineTo(400, 0);
  rCleanPath.lineTo(250, 340);
  rCleanPath.lineTo(170, 340);
  rCleanPath.lineTo(170, 0);
  rCleanPath.close();
  addRectContour(rCleanPath, 170, 440, 410, 590, false);
  const rGlyph = new opentype.Glyph({
    name: 'R',
    unicode: 'R'.charCodeAt(0),
    advanceWidth: 590,
    path: rCleanPath,
  });

  // 'X': disusun dari 2 kontur batang silang yang saling bertumpuk (gaya variable font).
  const xPath = new opentype.Path();
  xPath.moveTo(40, 0);
  xPath.lineTo(440, 700);
  xPath.lineTo(560, 700);
  xPath.lineTo(160, 0);
  xPath.close();

  xPath.moveTo(40, 700);
  xPath.lineTo(160, 700);
  xPath.lineTo(560, 0);
  xPath.lineTo(440, 0);
  xPath.close();
  const xGlyph = new opentype.Glyph({
    name: 'X',
    unicode: 'X'.charCodeAt(0),
    advanceWidth: 600,
    path: xPath,
  });

  // Huruf kecil 'k', 'u', 'i', 'a', 'e' untuk uji Auto-Bridge "Aku", titik 'i', dan Weld Script.
  const kPath = new opentype.Path();
  addRectContour(kPath, 40, 0, 160, 700);
  kPath.moveTo(140, 240);
  kPath.lineTo(390, 480);
  kPath.lineTo(500, 480);
  kPath.lineTo(250, 240);
  kPath.lineTo(510, 0);
  kPath.lineTo(380, 0);
  kPath.close();
  const kGlyph = new opentype.Glyph({
    name: 'k',
    unicode: 'k'.charCodeAt(0),
    advanceWidth: 540,
    path: kPath,
  });

  const uLowPath = new opentype.Path();
  uLowPath.moveTo(40, 480);
  uLowPath.lineTo(160, 480);
  uLowPath.lineTo(160, 110);
  uLowPath.lineTo(360, 110);
  uLowPath.lineTo(360, 480);
  uLowPath.lineTo(480, 480);
  uLowPath.lineTo(480, 0);
  uLowPath.lineTo(40, 0);
  uLowPath.close();
  const uLowGlyph = new opentype.Glyph({
    name: 'u',
    unicode: 'u'.charCodeAt(0),
    advanceWidth: 520,
    path: uLowPath,
  });

  const iPath = new opentype.Path();
  addRectContour(iPath, 60, 0, 180, 480);
  addRectContour(iPath, 60, 570, 180, 690);
  const iGlyph = new opentype.Glyph({
    name: 'i',
    unicode: 'i'.charCodeAt(0),
    advanceWidth: 240,
    path: iPath,
  });

  // 'a' dan 'e' memiliki ekor sambung kanan untuk menguji mode Weld Script.
  const aLowPath = new opentype.Path();
  addRectContour(aLowPath, 30, 0, 450, 480, true);
  addRectContour(aLowPath, 140, 110, 330, 360, false);
  addRectContour(aLowPath, 430, 40, 540, 150, true);
  const aLowGlyph = new opentype.Glyph({
    name: 'a',
    unicode: 'a'.charCodeAt(0),
    advanceWidth: 500,
    path: aLowPath,
  });

  const eLowPath = new opentype.Path();
  addRectContour(eLowPath, 20, 0, 440, 480, true);
  addRectContour(eLowPath, 130, 250, 330, 380, false);
  addRectContour(eLowPath, 420, 40, 530, 150, true);
  const eLowGlyph = new opentype.Glyph({
    name: 'e',
    unicode: 'e'.charCodeAt(0),
    advanceWidth: 490,
    path: eLowPath,
  });

  // ',': tanda baca koma yang menggantung di bawah baseline (descender -180..140).
  const commaPath = new opentype.Path();
  commaPath.moveTo(60, 140);
  commaPath.lineTo(180, 140);
  commaPath.lineTo(180, 0);
  commaPath.lineTo(90, -180);
  commaPath.lineTo(30, -180);
  commaPath.lineTo(80, 0);
  commaPath.lineTo(60, 0);
  commaPath.close();
  const commaGlyph = new opentype.Glyph({
    name: 'comma',
    unicode: ','.charCodeAt(0),
    advanceWidth: 240,
    path: commaPath,
  });

  // '&': simbol yang menjulang melewati cap-height sekaligus turun di bawah baseline (-150..760).
  const ampPath = new opentype.Path();
  addRectContour(ampPath, 60, -150, 440, 760, true);
  addRectContour(ampPath, 160, 430, 340, 620, false);
  addRectContour(ampPath, 160, 40, 340, 260, false);
  const ampersandGlyph = new opentype.Glyph({
    name: 'ampersand',
    unicode: '&'.charCodeAt(0),
    advanceWidth: 500,
    path: ampPath,
  });

  // 'g' dan 'y': huruf kecil ber-ekor descender (-200..480) untuk uji tinggi huruf agar tidak mengecil.
  const gLowPath = new opentype.Path();
  addRectContour(gLowPath, 40, 80, 440, 480, true);
  addRectContour(gLowPath, 150, 180, 330, 380, false);
  addRectContour(gLowPath, 330, -200, 440, 160, true);
  addRectContour(gLowPath, 80, -200, 440, -110, true);
  const gLowGlyph = new opentype.Glyph({
    name: 'g',
    unicode: 'g'.charCodeAt(0),
    advanceWidth: 500,
    path: gLowPath,
  });

  const yLowPath = new opentype.Path();
  addRectContour(yLowPath, 40, 80, 160, 480, true);
  addRectContour(yLowPath, 330, -200, 450, 480, true);
  addRectContour(yLowPath, 40, 80, 450, 180, true);
  addRectContour(yLowPath, 80, -200, 450, -110, true);
  const yLowGlyph = new opentype.Glyph({
    name: 'y',
    unicode: 'y'.charCodeAt(0),
    advanceWidth: 500,
    path: yLowPath,
  });

  // '.': tanda baca titik di baseline (0..120).
  const periodPath = new opentype.Path();
  addRectContour(periodPath, 60, 0, 180, 120, true);
  const periodGlyph = new opentype.Glyph({
    name: 'period',
    unicode: '.'.charCodeAt(0),
    advanceWidth: 240,
    path: periodPath,
  });

  // 'j': huruf kecil dengan titik terpisah di atas dan ekor descender di bawah baseline (-200..480, titik 570..690).
  const jLowPath = new opentype.Path();
  addRectContour(jLowPath, 60, -200, 180, 480, true);
  addRectContour(jLowPath, 60, 570, 180, 690, true);
  const jLowGlyph = new opentype.Glyph({
    name: 'j',
    unicode: 'j'.charCodeAt(0),
    advanceWidth: 240,
    path: jLowPath,
  });

  const font = new opentype.Font({
    familyName: 'StyroWorkshopTest',
    styleName: 'Regular',
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      notdefGlyph,
      spaceGlyph,
      hGlyph,
      oGlyph,
      bGlyph,
      eightGlyph,
      aGlyph,
      vGlyph,
      tGlyph,
      uCapGlyph,
      rGlyph,
      xGlyph,
      kGlyph,
      uLowGlyph,
      iGlyph,
      aLowGlyph,
      eLowGlyph,
      commaGlyph,
      ampersandGlyph,
      gLowGlyph,
      yLowGlyph,
      periodGlyph,
      jLowGlyph,
    ],
  });

  return font.toArrayBuffer();
}
