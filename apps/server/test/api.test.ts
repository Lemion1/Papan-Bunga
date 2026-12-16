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

  it('melakukan seeding 5 font workshop pilihan pengguna dan menyajikannya lewat /api/fonts dan /api/health', async () => {
    const fontsRes = await request(app).get('/api/fonts').expect(200);
    expect(fontsRes.body.fonts).toHaveLength(5);

    const fontIds = (fontsRes.body.fonts as Array<{ id: string }>).map((f) => f.id);
    expect(fontIds).toContain('builtin-playbill');
    expect(fontIds).toContain('builtin-bernard-mt');
    expect(fontIds).toContain('builtin-franklin-heavy');
    expect(fontIds).toContain('builtin-libre-franklin');
    expect(fontIds).toContain('builtin-sandler');

    const healthRes = await request(app).get('/api/health').expect(200);
    expect(healthRes.body.database.tables.fontsCount).toBe(5);

    const fileRes = await request(app).get('/api/fonts/builtin-franklin-heavy/file').expect(200);
    expect(fileRes.headers['content-type']).toContain('font/ttf');
    expect(fileRes.body.length).toBeGreaterThan(50_000);
  });

  it('mengunggah font .ttf kustom, menolak file rusak/ekstensi salah, melindungi font bawaan, dan menghapus font kustom', async () => {
    const sampleFontPath = path.join(testCfg.builtinFontsDir, 'BernardMTCondensed.ttf');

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
    await request(app).delete('/api/fonts/builtin-franklin-heavy').expect(400);

    // Hapus font kustom dan pastikan file fisik ikut terhapus.
    await request(app).delete(`/api/fonts/${uploadedId}`).expect(200);
    expect(fs.existsSync(path.join(testCfg.fontsDir, uploadedFilename))).toBe(false);
  });

  it('membuat antrean job papan bunga, menyimpan SVG 90/96 DPI & TAP, memperbarui status potong, dan menghapus file saat delete', async () => {
    const createPayload = {
      customerName: 'Keluarga Besar PT Nusantara',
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
            fontId: 'builtin-franklin-heavy',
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
            fontId: 'builtin-sandler',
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
            fontId: 'builtin-bernard-mt',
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
    expect(createRes.body.compilationSummary.nested).toBe(true);
    expect(createRes.body.compilationSummary.nestingStats.savedHeightPercent).toBeGreaterThan(20);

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
    expect(svg90Res.headers['content-disposition']).toContain('keluarga-besar-pt-nusantara-90dpi.svg');
    expect(svg90Res.headers['content-disposition']).not.toMatch(/\d{4}-\d{2}-\d{2}/);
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
    expect(tapRes.headers['content-disposition']).toContain('keluarga-besar-pt-nusantara.tap');
    expect(tapRes.headers['content-disposition']).not.toMatch(/\d{4}-\d{2}-\d{2}/);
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
    expect(customTapRes.body.downloadFilename).toBe('keluarga-besar-pt-nusantara.tap');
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
    const fakeApkPath = path.join(tmpRoot, 'styro-test.apk');
    const customApp = createApp(db, {
      ...testCfg,
      apkSearchPaths: [fakeApkPath],
    }).app;

    // Saat file APK belum ada, apkAvailable harus false dan /api/app/apk mengembalikan 404.
    const noApkVer = await request(customApp).get('/api/app/version').expect(200);
    expect(noApkVer.body.apkAvailable).toBe(false);
    expect(noApkVer.body.latestVersionCode).toBeGreaterThanOrEqual(2);
    await request(customApp).get('/api/app/apk').expect(404);

    // Saat file APK tersedia, /api/app/version dan /api/app/apk menyajikan file APK untuk update Android.
    fs.writeFileSync(fakeApkPath, Buffer.from('PK-DUMMY-APK-BYTES'));
    const hasApkVer = await request(customApp).get('/api/app/version').expect(200);
    expect(hasApkVer.body.apkAvailable).toBe(true);
    expect(hasApkVer.body.downloadApkUrl).toBe('/api/app/apk');

    const apkRes = await request(customApp).get('/api/app/apk').expect(200);
    expect(apkRes.headers['content-type']).toContain('application/vnd.android.package-archive');
    expect(apkRes.headers['content-disposition']).toContain('.apk');
  });

  it('mengamankan endpoint dengan PIN bengkel dan membersihkan pekerjaan yang sudah dipotong', async () => {
    const sampleDesign = {
      widthCm: 100,
      heightCm: 50,
      autoAlignOrigin: true,
      originMarginMm: 10,
      dpiMode: 'inkscape_90',
      lines: [
        {
          id: 'l1',
          text: 'UJI BERSIH',
          fontId: 'builtin-franklin-heavy',
          letterHeightCm: 10,
          letterSpacingMm: 2,
          arcAngleDeg: 0,
          joinMode: 'bridge',
          bridge: {
            thicknessMm: 4,
            positionMode: 'bottom',
            verticalRatioPercent: 10,
            overlapMm: 1.2,
          },
          outlineOffsetMm: 0.6,
          xMm: 20,
          yMm: 40,
          alignCenter: false,
        },
      ],
    };

    // Buat 2 pekerjaan: 1 ready, 1 cut.
    const jobReadyRes = await request(app)
      .post('/api/jobs')
      .send({
        customerName: 'Masih Siap Potong',
        eventDate: '2026-12-21',
        design: sampleDesign,
      })
      .expect(201);
    const readyId = jobReadyRes.body.job.id as string;

    const jobCutRes = await request(app)
      .post('/api/jobs')
      .send({
        customerName: 'Sudah Dipotong Lama',
        eventDate: '2026-12-20',
        design: sampleDesign,
      })
      .expect(201);
    const cutId = jobCutRes.body.job.id as string;
    await request(app).patch(`/api/jobs/${cutId}/status`).send({ status: 'cut' }).expect(200);

    // Aktifkan PIN 123456.
    const statusBefore = await request(app).get('/api/auth/status').expect(200);
    expect(statusBefore.body.pinEnabled).toBe(false);

    const setPinRes = await request(app)
      .put('/api/auth/pin')
      .send({ newPin: '123456' })
      .expect(200);
    expect(setPinRes.body.status.pinEnabled).toBe(true);
    expect(setPinRes.body.status.pinSource).toBe('db');
    expect(typeof setPinRes.body.token).toBe('string');

    // /api/health menyembunyikan path & URL saat belum login; /api/jobs & /api/fonts wajib PIN/token.
    const unauthHealth = await request(app).get('/api/health').expect(200);
    expect(unauthHealth.body.database.path).toBe('protected');
    expect(unauthHealth.body.networkUrls).toBeUndefined();

    const unauthRes = await request(app).get('/api/jobs').expect(401);
    expect(unauthRes.body.code).toBe('PIN_REQUIRED');
    await request(app).get('/api/fonts').expect(401);
    await request(app).get(`/api/jobs/${readyId}/svg?dpi=90`).expect(401);

    // Verifikasi PIN salah vs benar -> terbitkan session token HMAC.
    await request(app).post('/api/auth/verify').send({ pin: '0000' }).expect(401);
    const verifyRes = await request(app).post('/api/auth/verify').send({ pin: '123456' }).expect(200);
    const sessionToken = verifyRes.body.token as string;
    expect(typeof sessionToken).toBe('string');
    expect(sessionToken.startsWith('s1.')).toBe(true);

    // Akses lewat Bearer session token & ?token=, serta backward-compatible x-workshop-pin.
    const authHealth = await request(app)
      .get('/api/health')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);
    expect(authHealth.body.database.path).not.toBe('protected');

    await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);
    await request(app).get(`/api/jobs/${readyId}/svg?dpi=90&token=${sessionToken}`).expect(200);
    await request(app).get('/api/jobs').set('x-workshop-pin', '123456').expect(200);

    // Nomor lembar di luar rentang harus ditolak 404.
    await request(app)
      .get(`/api/jobs/${readyId}/svg?dpi=90&sheet=99`)
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(404);

    // Ekspor backup JSON berisi font dan antrean.
    const backupRes = await request(app)
      .get('/api/backup/export')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);
    const backupParsed = JSON.parse(backupRes.text) as { fonts: unknown[]; jobs: unknown[] };
    expect(backupParsed.fonts.length).toBeGreaterThanOrEqual(5);
    expect(backupParsed.jobs).toHaveLength(2);

    // Hapus semua job berstatus 'cut' via DELETE /api/jobs/cut?olderThanDays=0.
    const purgeRes = await request(app)
      .delete('/api/jobs/cut?olderThanDays=0')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);
    expect(purgeRes.body.deletedCount).toBe(1);

    const remainingJobs = await request(app)
      .get('/api/jobs')
      .set('Authorization', `Bearer ${sessionToken}`)
      .expect(200);
    expect(remainingJobs.body.jobs).toHaveLength(1);
    expect(remainingJobs.body.jobs[0].id).toBe(readyId);

    // Mengganti PIN otomatis membatalkan token sesi lama.
    const rotatedRes = await request(app)
      .put('/api/auth/pin')
      .send({ currentPin: '123456', newPin: '654321' })
      .expect(200);
    const newToken = rotatedRes.body.token as string;
    await request(app).get('/api/jobs').set('Authorization', `Bearer ${sessionToken}`).expect(401);
    await request(app).get('/api/jobs').set('Authorization', `Bearer ${newToken}`).expect(200);

    // Matikan PIN dan bersihkan job uji.
    await request(app).delete('/api/auth/pin').send({ currentPin: '9999' }).expect(401);
    const disableRes = await request(app)
      .delete('/api/auth/pin')
      .send({ currentPin: '654321' })
      .expect(200);
    expect(disableRes.body.status.pinEnabled).toBe(false);

    await request(app).delete(`/api/jobs/${readyId}`).expect(200);
  });

  it('membatasi brute-force PIN (429), menolak desain > 25 baris, dan melindungi font yang sedang dipakai job ready', async () => {
    const sampleFontPath = path.join(testCfg.builtinFontsDir, 'BernardMTCondensed.ttf');
    const uploadedFont = await request(app)
      .post('/api/fonts')
      .field('name', 'Font Aktif Uji')
      .field('category', 'serif')
      .attach('font', sampleFontPath)
      .expect(201);
    const customFontId = uploadedFont.body.font.id as string;

    const activeJobRes = await request(app)
      .post('/api/jobs')
      .send({
        customerName: 'Uji Proteksi Font',
        eventDate: '2026-12-22',
        design: {
          widthCm: 100,
          heightCm: 50,
          autoAlignOrigin: true,
          originMarginMm: 10,
          dpiMode: 'inkscape_90',
          lines: [
            {
              id: 'b1',
              text: 'TES',
              fontId: customFontId,
              letterHeightCm: 10,
              letterSpacingMm: 2,
              arcAngleDeg: 0,
              joinMode: 'normal',
              bridge: {
                thicknessMm: 4,
                positionMode: 'bottom',
                verticalRatioPercent: 10,
                overlapMm: 1.2,
              },
              xMm: 20,
              yMm: 40,
              alignCenter: false,
            },
          ],
        },
      })
      .expect(201);
    const activeJobId = activeJobRes.body.job.id as string;

    // Font tidak boleh dihapus selama masih dipakai job berstatus 'ready'.
    await request(app).delete(`/api/fonts/${customFontId}`).expect(409);

    // Setelah job selesai ('cut'), font boleh dihapus.
    await request(app).patch(`/api/jobs/${activeJobId}/status`).send({ status: 'cut' }).expect(200);
    await request(app).delete(`/api/fonts/${customFontId}`).expect(200);
    await request(app).delete(`/api/jobs/${activeJobId}`).expect(200);

    // Tolak desain > 25 baris.
    const tooManyLines = Array.from({ length: 26 }, (_, idx) => ({
      id: `l-${idx}`,
      text: 'A',
      fontId: 'builtin-playbill',
      letterHeightCm: 10,
      letterSpacingMm: 2,
      arcAngleDeg: 0,
      joinMode: 'normal',
      bridge: { thicknessMm: 4, positionMode: 'bottom', verticalRatioPercent: 10, overlapMm: 1 },
      xMm: 20,
      yMm: 40,
      alignCenter: false,
    }));
    await request(app)
      .post('/api/jobs')
      .send({
        customerName: 'Terlalu Banyak Baris',
        eventDate: '2026-12-22',
        design: {
          widthCm: 100,
          heightCm: 50,
          autoAlignOrigin: true,
          originMarginMm: 10,
          dpiMode: 'inkscape_90',
          lines: tooManyLines,
        },
      })
      .expect(400);

    // Uji rate limiter 429 pada instance app terpisah.
    const isolatedApp = createApp(db, testCfg).app;
    await request(isolatedApp).put('/api/auth/pin').send({ newPin: '2468' }).expect(200);
    for (let i = 0; i < 5; i++) {
      await request(isolatedApp).post('/api/auth/verify').send({ pin: '0000' }).expect(401);
    }
    const lockedRes = await request(isolatedApp)
      .post('/api/auth/verify')
      .send({ pin: '2468' })
      .expect(429);
    expect(lockedRes.body.code).toBe('RATE_LIMITED');
  });
});
