import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { createApp } from '../src/app.js';
import { ensureServerDirectories, serverConfig, type ServerPathsConfig } from '../src/config.js';
import { createSqliteConnection, type SqliteDatabase } from '../src/db/connection.js';
import { initializeSchema } from '../src/db/schema.js';

describe('@styro/server API integration', () => {
  let tmpRoot: string;
  let testCfg: ServerPathsConfig;
  let db: SqliteDatabase;
  let app: Express;

  beforeAll(() => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'styro-server-test-'));
    testCfg = {
      ...serverConfig,
      dataDir: path.join(tmpRoot, 'data'),
      sqlitePath: path.join(tmpRoot, 'data', 'test.db'),
      fontsDir: path.join(tmpRoot, 'storage', 'fonts'),
      svgsDir: path.join(tmpRoot, 'storage', 'svgs'),
    };
    ensureServerDirectories(testCfg);
    db = createSqliteConnection(testCfg.sqlitePath);
    initializeSchema(db);
    app = createApp(db, testCfg).app;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  });

  it('melakukan seeding 4 font bawaan SIL OFL dan menyajikannya lewat /api/fonts dan /api/health', async () => {
    const fontsRes = await request(app).get('/api/fonts').expect(200);
    expect(fontsRes.body.fonts).toHaveLength(4);

    const fontIds = (fontsRes.body.fonts as Array<{ id: string }>).map((f) => f.id);
    expect(fontIds).toContain('builtin-anton');
    expect(fontIds).toContain('builtin-bebas-neue');
    expect(fontIds).toContain('builtin-poppins-bold');
    expect(fontIds).toContain('builtin-pacifico');

    const healthRes = await request(app).get('/api/health').expect(200);
    expect(healthRes.body.database.tables.fontsCount).toBe(4);

    const fileRes = await request(app).get('/api/fonts/builtin-anton/file').expect(200);
    expect(fileRes.headers['content-type']).toContain('font/ttf');
    expect(fileRes.body.length).toBeGreaterThan(50_000);
  });

  it('mengunggah font .ttf kustom, menolak file rusak/ekstensi salah, melindungi font bawaan, dan menghapus font kustom', async () => {
    const sampleFontPath = path.join(testCfg.builtinFontsDir, 'BebasNeue-Regular.ttf');

    // Tolak file ekstensi non-font.
    await request(app)
      .post('/api/fonts')
      .attach('font', Buffer.from('bukan font'), 'catatan.txt')
      .expect(400);

    // Tolak file .ttf dengan isi biner rusak.
    await request(app)
      .post('/api/fonts')
      .attach('font', Buffer.from('corrupt-binary-data'), 'rusak.ttf')
      .expect(400);

    // Unggah file .ttf asli.
    const uploadRes = await request(app)
      .post('/api/fonts')
      .field('name', 'Font Bengkel Khusus')
      .field('category', 'block')
      .attach('font', sampleFontPath)
      .expect(201);

    const uploadedId = uploadRes.body.font.id as string;
    const uploadedFilename = uploadRes.body.font.filename as string;
    expect(uploadRes.body.font.name).toBe('Font Bengkel Khusus');
    expect(uploadRes.body.font.isBuiltin).toBe(false);
    expect(fs.existsSync(path.join(testCfg.fontsDir, uploadedFilename))).toBe(true);

    // Font bawaan tidak boleh dihapus.
    await request(app).delete('/api/fonts/builtin-anton').expect(400);

    // Hapus font kustom dan pastikan file fisik ikut terhapus.
    await request(app).delete(`/api/fonts/${uploadedId}`).expect(200);
    expect(fs.existsSync(path.join(testCfg.fontsDir, uploadedFilename))).toBe(false);
  });

  it('membuat antrean job papan bunga, menyimpan SVG 90/96 DPI & TAP, memperbarui status potong, dan menghapus file saat delete', async () => {
    const createPayload = {
      customerName: 'Keluarga Besar PT Nusantara',
      eventDate: '2026-12-20',
      templateKey: 'duka_cita',
      design: {
        widthCm: 200,
        heightCm: 100,
        autoAlignOrigin: true,
        originMarginMm: 10,
        dpiMode: 'inkscape_90',
        lines: [
          {
            id: 'baris-1',
            text: 'TURUT BERDUKA CITA',
            fontId: 'builtin-anton',
            letterHeightCm: 10,
            letterSpacingMm: 3,
            arcAngleDeg: 35,
            joinMode: 'bridge',
            bridge: {
              thicknessMm: 4,
              positionMode: 'bottom',
              verticalRatioPercent: 10,
              overlapMm: 1.2,
            },
            xMm: 0,
            yMm: 50,
            alignCenter: true,
          },
          {
            id: 'baris-2',
            text: 'Atas Meninggalnya',
            fontId: 'builtin-pacifico',
            letterHeightCm: 7,
            letterSpacingMm: -1,
            arcAngleDeg: 0,
            joinMode: 'weld',
            bridge: {
              thicknessMm: 4,
              positionMode: 'bottom',
              verticalRatioPercent: 10,
              overlapMm: 1,
            },
            xMm: 0,
            yMm: 220,
            alignCenter: true,
          },
          {
            id: 'baris-3',
            text: 'Bpk. H. Santoso',
            fontId: 'builtin-poppins-bold',
            letterHeightCm: 11,
            letterSpacingMm: 4,
            arcAngleDeg: 0,
            joinMode: 'bridge',
            bridge: {
              thicknessMm: 4,
              positionMode: 'middle',
              verticalRatioPercent: 50,
              overlapMm: 1.2,
            },
            xMm: 0,
            yMm: 360,
            alignCenter: true,
          },
        ],
      },
    };

    const createRes = await request(app).post('/api/jobs').send(createPayload).expect(201);
    const jobId = createRes.body.job.id as string;

    expect(createRes.body.job.status).toBe('ready');
    expect(createRes.body.job.boardWidthCm).toBe(200);
    expect(createRes.body.job.boardHeightCm).toBe(100);
    expect(createRes.body.compilationSummary.pathCount).toBeGreaterThan(5);

    const svg90DiskPath = path.join(testCfg.svgsDir, `${jobId}-90dpi.svg`);
    const svg96DiskPath = path.join(testCfg.svgsDir, `${jobId}-96dpi.svg`);
    expect(fs.existsSync(svg90DiskPath)).toBe(true);
    expect(fs.existsSync(svg96DiskPath)).toBe(true);

    // Unduh SVG 90 DPI (Inkscape <= 0.91).
    const svg90Res = await request(app)
      .get(`/api/jobs/${jobId}/svg?dpi=90&download=1`)
      .expect(200);
    const svg90Text = Buffer.isBuffer(svg90Res.body)
      ? svg90Res.body.toString('utf8')
      : String(svg90Res.text ?? '');
    expect(svg90Res.headers['content-type']).toContain('image/svg+xml');
    expect(svg90Res.headers['content-disposition']).toContain('attachment;');
    expect(svg90Res.headers['content-disposition']).toContain('-90dpi.svg');
    expect(svg90Text).toContain('width="2000mm" height="1000mm"');
    expect(svg90Text).toContain('viewBox="0 0 7086.614 3543.307"');
    expect(svg90Text).toContain('stroke-width="0.2mm"');
    expect(svg90Text.toLowerCase()).not.toContain('<text');

    // Unduh SVG 96 DPI (Inkscape >= 0.92).
    const svg96Res = await request(app)
      .get(`/api/jobs/${jobId}/svg?dpi=96&download=1`)
      .expect(200);
    const svg96Text = Buffer.isBuffer(svg96Res.body)
      ? svg96Res.body.toString('utf8')
      : String(svg96Res.text ?? '');
    expect(svg96Res.headers['content-disposition']).toContain('-96dpi.svg');
    expect(svg96Text).toContain('viewBox="0 0 7559.056 3779.528"');

    // Unduh file G-Code .tap Beta (GET) dan pratinjau/unduh G-Code kustom (POST) + thumbnail preview SVG.
    const previewRes = await request(app)
      .get(`/api/jobs/${jobId}/svg?dpi=90&preview=1`)
      .expect(200);
    const previewText = Buffer.isBuffer(previewRes.body)
      ? previewRes.body.toString('utf8')
      : String(previewRes.text ?? '');
    expect(previewText).toContain('vector-effect="non-scaling-stroke"');

    const tapRes = await request(app)
      .get(`/api/jobs/${jobId}/tap?mode=router&feedRate=1400&download=1`)
      .expect(200);
    expect(tapRes.headers['content-disposition']).toContain('.tap');
    expect(tapRes.text).toContain('G21');
    expect(tapRes.text).toContain('F1400');

    const customTapRes = await request(app)
      .post(`/api/jobs/${jobId}/tap`)
      .send({
        mode: 'hotwire',
        feedRate: 950,
        flattenToleranceMm: 0.2,
        header: ['G21', 'G90', 'M3 S12000'],
        footer: ['M5', 'M30'],
      })
      .expect(200);
    expect(customTapRes.body.downloadFilename).toContain('.tap');
    expect(customTapRes.body.tapContent).toContain('M3 S12000');
    expect(customTapRes.body.tapContent).toContain('F950');
    expect(customTapRes.body.tapContent).not.toContain(' Z');

    // Filter status ready -> tandai sudah dipotong -> filter status cut.
    const listReady = await request(app).get('/api/jobs?status=ready').expect(200);
    expect(listReady.body.jobs).toHaveLength(1);

    const markCutRes = await request(app)
      .patch(`/api/jobs/${jobId}/status`)
      .send({ status: 'cut' })
      .expect(200);
    expect(markCutRes.body.job.status).toBe('cut');
    expect(markCutRes.body.job.cutAt).toBeTruthy();

    const healthAfterCut = await request(app).get('/api/health').expect(200);
    expect(healthAfterCut.body.database.tables.jobsCount).toBe(1);
    expect(healthAfterCut.body.database.tables.readyJobsCount).toBe(0);

    // Hapus job dan pastikan kedua file SVG ikut dibersihkan dari disk.
    await request(app).delete(`/api/jobs/${jobId}`).expect(200);
    expect(fs.existsSync(svg90DiskPath)).toBe(false);
    expect(fs.existsSync(svg96DiskPath)).toBe(false);
  });

  it('menolak payload pembuatan job yang tidak lengkap atau memakai font tidak dikenal', async () => {
    await request(app)
      .post('/api/jobs')
      .send({
        customerName: '',
        eventDate: '2026-12-20',
        design: { widthCm: 200, heightCm: 100, lines: [] },
      })
      .expect(400);

    await request(app)
      .post('/api/jobs')
      .send({
        customerName: 'Uji Font Hilang',
        eventDate: '2026-12-20',
        design: {
          widthCm: 200,
          heightCm: 100,
          autoAlignOrigin: true,
          originMarginMm: 10,
          dpiMode: 'inkscape_90',
          lines: [
            {
              id: '1',
              text: 'HALO',
              fontId: 'font-tidak-ada',
              letterHeightCm: 10,
              letterSpacingMm: 2,
              arcAngleDeg: 0,
              joinMode: 'normal',
              bridge: {
                thicknessMm: 4,
                positionMode: 'bottom',
                verticalRatioPercent: 10,
                overlapMm: 1,
              },
              xMm: 0,
              yMm: 50,
              alignCenter: true,
            },
          ],
        },
      })
      .expect(400);
  });
});
