import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  BasicTapGCodeExporter,
  DEFAULT_NESTING_CONFIG,
  compileBoardGeometry,
  exportCompiledBoardToSvg,
  type BoardDesignSpec,
  type BoundingBoxMm,
  type CreateJobRequest,
  type DpiMode,
  type GCodeExporterConfig,
  type JobDto,
  type JobStatus,
  type NestingConfig,
  type NestingStartCorner,
  type NestingStats,
  type PurgeCutJobsResponse,
  type TemplateKey,
  type TextLineSpec,
  type UpdateJobRequest,
} from '@styro/vector-engine';
import type { ServerPathsConfig } from '../config.js';
import type { SqliteDatabase } from '../db/connection.js';
import { HttpError } from '../httpError.js';
import type { FontService } from './fontService.js';

interface JobRow {
  id: string;
  customer_name: string;
  event_date: string;
  template_key: TemplateKey;
  board_width_mm: number;
  board_height_mm: number;
  margin_mm: number;
  auto_align_origin: number;
  dpi_mode: DpiMode;
  design_json: string;
  svg_90_path: string | null;
  svg_96_path: string | null;
  status: JobStatus;
  cut_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface JobCompilationSummary {
  pathCount: number;
  sheetCount: number;
  contentBoundsMm: BoundingBoxMm | null;
  autoAligned: boolean;
  nested: boolean;
  nestingStats: NestingStats | null;
}

const VALID_TEMPLATES = new Set<TemplateKey>([
  'duka_cita',
  'selamat_sukses',
  'happy_wedding',
  'custom',
]);
const VALID_DPI_MODES = new Set<DpiMode>(['inkscape_90', 'inkscape_96']);
const VALID_STATUSES = new Set<JobStatus>(['ready', 'cut']);
const VALID_JOIN_MODES = new Set(['normal', 'bridge', 'weld']);
const VALID_BRIDGE_POS = new Set(['auto', 'bottom', 'middle', 'custom']);
const VALID_NESTING_CORNERS = new Set<NestingStartCorner>([
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]);
const MAX_LINES_PER_BOARD = 25;
const MAX_CHARS_PER_LINE = 120;
const MAX_TOTAL_CHARS_PER_BOARD = 500;

function slugifyForFilename(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return slug || 'papan-bunga';
}

function mapRowToDto(row: JobRow): JobDto {
  const design = JSON.parse(row.design_json) as BoardDesignSpec;
  const svg90File = row.svg_90_path ?? `${row.id}-90dpi.svg`;
  const svg96File = row.svg_96_path ?? `${row.id}-96dpi.svg`;

  return {
    id: row.id,
    customerName: row.customer_name,
    eventDate: row.event_date,
    templateKey: row.template_key,
    boardWidthCm: Number(row.board_width_mm) / 10,
    boardHeightCm: Number(row.board_height_mm) / 10,
    marginMm: Number(row.margin_mm),
    autoAlignOrigin: row.auto_align_origin === 1,
    dpiMode: row.dpi_mode,
    sheetCount: Math.max(1, Number((design as { sheetCount?: number }).sheetCount ?? 1)),
    status: row.status,
    cutAt: row.cut_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    svg90Url: `/storage/svgs/${encodeURIComponent(svg90File)}`,
    svg96Url: `/storage/svgs/${encodeURIComponent(svg96File)}`,
    downloadSvg90Url: `/api/jobs/${encodeURIComponent(row.id)}/svg?dpi=90&download=1`,
    downloadSvg96Url: `/api/jobs/${encodeURIComponent(row.id)}/svg?dpi=96&download=1`,
    downloadTapUrl: `/api/jobs/${encodeURIComponent(row.id)}/tap?download=1`,
    design,
  };
}

export class JobService {
  private readonly db: SqliteDatabase;
  private readonly cfg: ServerPathsConfig;
  private readonly fontService: FontService;
  private readonly gcodeExporter = new BasicTapGCodeExporter();

  constructor(db: SqliteDatabase, cfg: ServerPathsConfig, fontService: FontService) {
    this.db = db;
    this.cfg = cfg;
    this.fontService = fontService;
  }

  private normalizeAndValidateDesign(rawDesign: unknown): BoardDesignSpec {
    if (!rawDesign || typeof rawDesign !== 'object') {
      throw new HttpError(400, 'Objek "design" wajib disertakan.');
    }

    const d = rawDesign as Partial<BoardDesignSpec>;
    const widthCm = Number(d.widthCm);
    const heightCm = Number(d.heightCm);

    if (!Number.isFinite(widthCm) || widthCm <= 0 || widthCm > 1000) {
      throw new HttpError(400, 'Lebar papan (widthCm) harus berupa angka antara 1 hingga 1000 cm.');
    }
    if (!Number.isFinite(heightCm) || heightCm <= 0 || heightCm > 1000) {
      throw new HttpError(400, 'Tinggi papan (heightCm) harus berupa angka antara 1 hingga 1000 cm.');
    }

    const originMarginMm = d.originMarginMm === undefined ? 10 : Number(d.originMarginMm);
    if (!Number.isFinite(originMarginMm) || originMarginMm < 0 || originMarginMm > 200) {
      throw new HttpError(400, 'Margin origin harus antara 0 hingga 200 mm.');
    }

    const dpiMode: DpiMode =
      d.dpiMode && VALID_DPI_MODES.has(d.dpiMode) ? d.dpiMode : 'inkscape_90';
    const autoAlignOrigin = d.autoAlignOrigin !== undefined ? Boolean(d.autoAlignOrigin) : true;

    if (!Array.isArray(d.lines) || d.lines.length === 0) {
      throw new HttpError(400, 'Desain harus memiliki minimal 1 baris teks.');
    }
    if (d.lines.length > MAX_LINES_PER_BOARD) {
      throw new HttpError(400, `Jumlah maksimal baris per papan adalah ${MAX_LINES_PER_BOARD} baris.`);
    }

    const registry = this.fontService.getRegistry();
    let nonEmptyLines = 0;
    let totalCharCount = 0;

    const normalizedLines: TextLineSpec[] = d.lines.map((rawLine, index) => {
      if (!rawLine || typeof rawLine !== 'object') {
        throw new HttpError(400, `Baris teks ke-${index + 1} tidak valid.`);
      }
      const text = typeof rawLine.text === 'string' ? rawLine.text : '';
      if (text.length > MAX_CHARS_PER_LINE) {
        throw new HttpError(
          400,
          `Teks pada baris ke-${index + 1} terlalu panjang (maksimal ${MAX_CHARS_PER_LINE} karakter).`
        );
      }
      totalCharCount += text.trim().length;
      if (totalCharCount > MAX_TOTAL_CHARS_PER_BOARD) {
        throw new HttpError(
          400,
          `Total karakter dalam satu papan melebihi batas maksimal ${MAX_TOTAL_CHARS_PER_BOARD} karakter.`
        );
      }
      const fontId = typeof rawLine.fontId === 'string' ? rawLine.fontId.trim() : '';
      if (!fontId || !registry.has(fontId)) {
        throw new HttpError(400, `Font "${fontId || '(kosong)'}" pada baris ke-${index + 1} tidak tersedia di server.`);
      }

      const letterHeightCm = Number(rawLine.letterHeightCm);
      if (!Number.isFinite(letterHeightCm) || letterHeightCm <= 0 || letterHeightCm > 200) {
        throw new HttpError(400, `Tinggi kalimat pada baris ke-${index + 1} harus antara 0.5 hingga 200 cm.`);
      }

      let targetWidthCm: number | undefined;
      if (rawLine.targetWidthCm !== undefined && rawLine.targetWidthCm !== null) {
        const parsedWidth = Number(rawLine.targetWidthCm);
        if (!Number.isFinite(parsedWidth) || parsedWidth <= 0 || parsedWidth > 1000) {
          throw new HttpError(
            400,
            `Lebar kalimat pada baris ke-${index + 1} harus antara 1 hingga 1000 cm.`
          );
        }
        targetWidthCm = parsedWidth;
      }

      if (text.trim().length > 0) {
        nonEmptyLines++;
      }

      const joinMode = VALID_JOIN_MODES.has(rawLine.joinMode) ? rawLine.joinMode : 'normal';
      const bridgeRaw = rawLine.bridge ?? {
        thicknessMm: 4,
        positionMode: 'auto',
        verticalRatioPercent: 10,
        overlapMm: 1.2,
      };
      const positionMode = VALID_BRIDGE_POS.has(bridgeRaw.positionMode)
        ? bridgeRaw.positionMode
        : 'auto';

      return {
        id: typeof rawLine.id === 'string' && rawLine.id.trim() ? rawLine.id.trim() : `line-${index + 1}`,
        text,
        fontId,
        letterHeightCm,
        targetWidthCm,
        heightMetric: rawLine.heightMetric === 'emSize' ? 'emSize' : 'capHeight',
        letterSpacingMm: Number.isFinite(Number(rawLine.letterSpacingMm))
          ? Number(rawLine.letterSpacingMm)
          : 2,
        arcAngleDeg: Number.isFinite(Number(rawLine.arcAngleDeg))
          ? Math.max(-90, Math.min(90, Number(rawLine.arcAngleDeg)))
          : 0,
        joinMode,
        bridge: {
          thicknessMm: Number.isFinite(Number(bridgeRaw.thicknessMm))
            ? Math.max(0.8, Number(bridgeRaw.thicknessMm))
            : 4,
          lengthMm:
            bridgeRaw.lengthMm !== undefined && Number.isFinite(Number(bridgeRaw.lengthMm))
              ? Math.max(0, Math.min(100, Number(bridgeRaw.lengthMm)))
              : undefined,
          positionMode,
          verticalRatioPercent: Number.isFinite(Number(bridgeRaw.verticalRatioPercent))
            ? Math.max(0, Math.min(100, Number(bridgeRaw.verticalRatioPercent)))
            : 10,
          overlapMm: Number.isFinite(Number(bridgeRaw.overlapMm))
            ? Math.max(0.2, Number(bridgeRaw.overlapMm))
            : 1.2,
        },
        outlineOffsetMm:
          rawLine.outlineOffsetMm !== undefined && Number.isFinite(Number(rawLine.outlineOffsetMm))
            ? Math.max(0, Math.min(2.5, Number(rawLine.outlineOffsetMm)))
            : 0,
        xMm: Number.isFinite(Number(rawLine.xMm)) ? Number(rawLine.xMm) : 20,
        yMm: Number.isFinite(Number(rawLine.yMm)) ? Number(rawLine.yMm) : 40 + index * 140,
        alignCenter: rawLine.alignCenter !== undefined ? Boolean(rawLine.alignCenter) : false,
      };
    });

    if (nonEmptyLines === 0) {
      throw new HttpError(400, 'Isi minimal satu baris teks sebelum membuat file vektor.');
    }

    const rawNesting = d.nesting;
    const rawCorner = rawNesting?.startCorner;
    const maxOffsetXCm = Math.max(0, widthCm - 5);
    const maxOffsetYCm = Math.max(0, heightCm - 5);
    const maxPieceDeltaXMm = widthCm * 10;
    const maxPieceDeltaYMm = heightCm * 10;
    let pieceOffsets: NestingConfig['pieceOffsets'];
    if (
      rawNesting?.pieceOffsets &&
      typeof rawNesting.pieceOffsets === 'object' &&
      !Array.isArray(rawNesting.pieceOffsets)
    ) {
      const sanitized: Record<string, { dxMm: number; dyMm: number }> = {};
      let count = 0;
      for (const [rawKey, rawDelta] of Object.entries(rawNesting.pieceOffsets)) {
        if (count >= 200) break;
        const key = rawKey.trim();
        if (!key || key.length > 100 || !rawDelta || typeof rawDelta !== 'object') continue;
        const dx = Number(rawDelta.dxMm);
        const dy = Number(rawDelta.dyMm);
        if (!Number.isFinite(dx) || !Number.isFinite(dy)) continue;
        const clampedDx = Math.max(-maxPieceDeltaXMm, Math.min(maxPieceDeltaXMm, dx));
        const clampedDy = Math.max(-maxPieceDeltaYMm, Math.min(maxPieceDeltaYMm, dy));
        if (Math.abs(clampedDx) > 0.01 || Math.abs(clampedDy) > 0.01) {
          sanitized[key] = { dxMm: clampedDx, dyMm: clampedDy };
          count++;
        }
      }
      if (count > 0) {
        pieceOffsets = sanitized;
      }
    }

    const nesting: NestingConfig = {
      enabled: rawNesting?.enabled !== undefined ? Boolean(rawNesting.enabled) : DEFAULT_NESTING_CONFIG.enabled,
      partGapMm:
        rawNesting && Number.isFinite(Number(rawNesting.partGapMm))
          ? Math.max(1, Math.min(50, Number(rawNesting.partGapMm)))
          : DEFAULT_NESTING_CONFIG.partGapMm,
      allowRotation:
        rawNesting?.allowRotation !== undefined
          ? Boolean(rawNesting.allowRotation)
          : DEFAULT_NESTING_CONFIG.allowRotation,
      straightenArcPieces:
        rawNesting?.straightenArcPieces !== undefined
          ? Boolean(rawNesting.straightenArcPieces)
          : DEFAULT_NESTING_CONFIG.straightenArcPieces,
      startCorner:
        rawCorner && VALID_NESTING_CORNERS.has(rawCorner)
          ? rawCorner
          : DEFAULT_NESTING_CONFIG.startCorner ?? 'bottom-left',
      startOffsetXCm:
        rawNesting && Number.isFinite(Number(rawNesting.startOffsetXCm))
          ? Math.max(0, Math.min(maxOffsetXCm, Number(rawNesting.startOffsetXCm)))
          : DEFAULT_NESTING_CONFIG.startOffsetXCm ?? 0,
      startOffsetYCm:
        rawNesting && Number.isFinite(Number(rawNesting.startOffsetYCm))
          ? Math.max(0, Math.min(maxOffsetYCm, Number(rawNesting.startOffsetYCm)))
          : DEFAULT_NESTING_CONFIG.startOffsetYCm ?? 0,
      pieceOffsets,
    };

    return {
      widthCm,
      heightCm,
      autoAlignOrigin,
      originMarginMm,
      dpiMode,
      nesting,
      lines: normalizedLines,
    };
  }

  private generateAndPersistJobSvgs(
    jobId: string,
    design: BoardDesignSpec
  ): {
    svg90Filename: string;
    svg96Filename: string;
    summary: JobCompilationSummary;
  } {
    fs.mkdirSync(this.cfg.svgsDir, { recursive: true });

    const compiled = compileBoardGeometry(design, this.fontService.getRegistry(), {
      applyAutoAlignOrigin: design.autoAlignOrigin,
      applyNesting: design.nesting?.enabled ?? true,
    });

    (design as BoardDesignSpec & { sheetCount?: number }).sheetCount = compiled.sheetCount;

    this.removeAllJobSvgFiles(jobId);

    const svg90Filename = `${jobId}-90dpi.svg`;
    const svg96Filename = `${jobId}-96dpi.svg`;

    for (let s = 0; s < compiled.sheetCount; s++) {
      const svg90Content = exportCompiledBoardToSvg(compiled, {
        dpiMode: 'inkscape_90',
        sheetIndex: s,
      });
      const svg96Content = exportCompiledBoardToSvg(compiled, {
        dpiMode: 'inkscape_96',
        sheetIndex: s,
      });
      const file90 = s === 0 ? svg90Filename : `${jobId}-s${s + 1}-90dpi.svg`;
      const file96 = s === 0 ? svg96Filename : `${jobId}-s${s + 1}-96dpi.svg`;
      fs.writeFileSync(path.join(this.cfg.svgsDir, file90), svg90Content, 'utf8');
      fs.writeFileSync(path.join(this.cfg.svgsDir, file96), svg96Content, 'utf8');
    }

    return {
      svg90Filename,
      svg96Filename,
      summary: {
        pathCount: compiled.paths.length,
        sheetCount: compiled.sheetCount,
        contentBoundsMm: compiled.contentBoundsMm,
        autoAligned: compiled.autoAligned,
        nested: compiled.nested,
        nestingStats: compiled.nestingStats,
      },
    };
  }

  listJobs(options: { status?: string; limit?: number } = {}): JobDto[] {
    const limit = Math.max(1, Math.min(200, Number(options.limit) || 50));

    if (options.status && VALID_STATUSES.has(options.status as JobStatus)) {
      const rows = this.db
        .prepare<JobRow>(
          'SELECT * FROM jobs WHERE status = ? ORDER BY created_at DESC, rowid DESC LIMIT ?'
        )
        .all(options.status, limit);
      return rows.map(mapRowToDto);
    }

    const rows = this.db
      .prepare<JobRow>('SELECT * FROM jobs ORDER BY created_at DESC, rowid DESC LIMIT ?')
      .all(limit);
    return rows.map(mapRowToDto);
  }

  getJobById(id: string): JobDto | undefined {
    const row = this.db.prepare<JobRow>('SELECT * FROM jobs WHERE id = ?').get(id);
    return row ? mapRowToDto(row) : undefined;
  }

  createJob(input: CreateJobRequest): { job: JobDto; compilationSummary: JobCompilationSummary } {
    const customerName = typeof input.customerName === 'string' ? input.customerName.trim() : '';
    if (!customerName || customerName.length > 160) {
      throw new HttpError(400, 'Nama pemesan/papan wajib diisi (maksimal 160 karakter).');
    }

    const eventDate = typeof input.eventDate === 'string' ? input.eventDate.trim() : '';

    const templateKey: TemplateKey =
      input.templateKey && VALID_TEMPLATES.has(input.templateKey) ? input.templateKey : 'custom';

    const design = this.normalizeAndValidateDesign(input.design);
    const jobId = `job-${crypto.randomUUID()}`;

    const { svg90Filename, svg96Filename, summary } = this.generateAndPersistJobSvgs(jobId, design);

    this.db
      .prepare(
        `INSERT INTO jobs (
          id, customer_name, event_date, template_key,
          board_width_mm, board_height_mm, margin_mm, auto_align_origin, dpi_mode,
          design_json, svg_90_path, svg_96_path, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ready')`
      )
      .run(
        jobId,
        customerName,
        eventDate,
        templateKey,
        design.widthCm * 10,
        design.heightCm * 10,
        design.originMarginMm,
        design.autoAlignOrigin ? 1 : 0,
        design.dpiMode,
        JSON.stringify(design),
        svg90Filename,
        svg96Filename
      );

    const created = this.getJobById(jobId);
    if (!created) {
      throw new HttpError(500, 'Gagal membaca kembali antrean pekerjaan yang baru disimpan.');
    }

    return {
      job: created,
      compilationSummary: summary,
    };
  }

  updateJob(id: string, patch: UpdateJobRequest): JobDto {
    const existingRow = this.db.prepare<JobRow>('SELECT * FROM jobs WHERE id = ?').get(id);
    if (!existingRow) {
      throw new HttpError(404, 'Pekerjaan tidak ditemukan.');
    }

    const nextCustomerName =
      patch.customerName !== undefined ? patch.customerName.trim() : existingRow.customer_name;
    if (!nextCustomerName || nextCustomerName.length > 160) {
      throw new HttpError(400, 'Nama pemesan/papan wajib diisi (maksimal 160 karakter).');
    }

    const nextEventDate =
      patch.eventDate !== undefined ? patch.eventDate.trim() : existingRow.event_date;

    const nextTemplateKey: TemplateKey =
      patch.templateKey && VALID_TEMPLATES.has(patch.templateKey)
        ? patch.templateKey
        : existingRow.template_key;

    const nextStatus: JobStatus =
      patch.status !== undefined
        ? VALID_STATUSES.has(patch.status)
          ? patch.status
          : (() => {
              throw new HttpError(400, 'Status harus bernilai "ready" atau "cut".');
            })()
        : existingRow.status;

    let nextCutAt = existingRow.cut_at;
    if (patch.status === 'cut' && existingRow.status !== 'cut') {
      nextCutAt = new Date().toISOString();
    } else if (patch.status === 'ready') {
      nextCutAt = null;
    }

    let nextDesign = JSON.parse(existingRow.design_json) as BoardDesignSpec;
    let nextSvg90Path = existingRow.svg_90_path;
    let nextSvg96Path = existingRow.svg_96_path;

    if (patch.design !== undefined) {
      nextDesign = this.normalizeAndValidateDesign(patch.design);
      const generated = this.generateAndPersistJobSvgs(id, nextDesign);
      nextSvg90Path = generated.svg90Filename;
      nextSvg96Path = generated.svg96Filename;
    }

    this.db
      .prepare(
        `UPDATE jobs
         SET customer_name = ?,
             event_date = ?,
             template_key = ?,
             board_width_mm = ?,
             board_height_mm = ?,
             margin_mm = ?,
             auto_align_origin = ?,
             dpi_mode = ?,
             design_json = ?,
             svg_90_path = ?,
             svg_96_path = ?,
             status = ?,
             cut_at = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      )
      .run(
        nextCustomerName,
        nextEventDate,
        nextTemplateKey,
        nextDesign.widthCm * 10,
        nextDesign.heightCm * 10,
        nextDesign.originMarginMm,
        nextDesign.autoAlignOrigin ? 1 : 0,
        nextDesign.dpiMode,
        JSON.stringify(nextDesign),
        nextSvg90Path,
        nextSvg96Path,
        nextStatus,
        nextCutAt,
        id
      );

    const updated = this.getJobById(id);
    if (!updated) {
      throw new HttpError(500, 'Gagal memuat hasil pembaruan pekerjaan.');
    }
    return updated;
  }

  updateJobStatus(id: string, status: JobStatus): JobDto {
    if (!VALID_STATUSES.has(status)) {
      throw new HttpError(400, 'Status harus bernilai "ready" atau "cut".');
    }
    return this.updateJob(id, { status });
  }

  private removeAllJobSvgFiles(jobId: string): void {
    if (!fs.existsSync(this.cfg.svgsDir)) {
      return;
    }
    const prefix = `${jobId}-`;
    for (const file of fs.readdirSync(this.cfg.svgsDir)) {
      if (file.startsWith(prefix) && file.endsWith('.svg')) {
        fs.rmSync(path.join(this.cfg.svgsDir, file), { force: true });
      }
    }
  }

  deleteJob(id: string): void {
    const row = this.db.prepare<JobRow>('SELECT * FROM jobs WHERE id = ?').get(id);
    if (!row) {
      throw new HttpError(404, 'Pekerjaan tidak ditemukan.');
    }

    this.db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
    this.removeAllJobSvgFiles(id);
  }

  purgeCutJobs(olderThanDays = 0): PurgeCutJobsResponse {
    if (!Number.isFinite(olderThanDays) || olderThanDays < 0 || olderThanDays > 3650) {
      throw new HttpError(400, 'Rentang hari pembersihan harus antara 0 hingga 3650 hari.');
    }

    const days = Math.floor(olderThanDays);
    const rows = this.db
      .prepare<Pick<JobRow, 'id' | 'cut_at' | 'updated_at' | 'created_at'>>(
        "SELECT id, cut_at, updated_at, created_at FROM jobs WHERE status = 'cut'"
      )
      .all();

    const cutoffMs = Date.now() - days * 86_400_000;
    const toDeleteIds: string[] = [];

    for (const row of rows) {
      if (days === 0) {
        toDeleteIds.push(row.id);
        continue;
      }
      const rawTs = row.cut_at ?? row.updated_at ?? row.created_at;
      const isoNormalized = rawTs.includes('T')
        ? rawTs
        : `${rawTs.replace(' ', 'T')}Z`;
      const tsMs = Date.parse(isoNormalized);
      if (Number.isFinite(tsMs) && tsMs <= cutoffMs) {
        toDeleteIds.push(row.id);
      }
    }

    const delStmt = this.db.prepare('DELETE FROM jobs WHERE id = ?');
    for (const jobId of toDeleteIds) {
      delStmt.run(jobId);
      this.removeAllJobSvgFiles(jobId);
    }

    return {
      deletedCount: toDeleteIds.length,
      olderThanDays: days,
    };
  }

  getJobSvg(
    id: string,
    requestedDpi?: '90' | '96',
    sheetNumber = 1
  ): { svgContent: string; downloadFilename: string; dpiMode: DpiMode } {
    const row = this.db.prepare<JobRow>('SELECT * FROM jobs WHERE id = ?').get(id);
    if (!row) {
      throw new HttpError(404, 'Pekerjaan tidak ditemukan.');
    }

    const dpiMode: DpiMode =
      requestedDpi === '96'
        ? 'inkscape_96'
        : requestedDpi === '90'
          ? 'inkscape_90'
          : row.dpi_mode;

    const design = JSON.parse(row.design_json) as BoardDesignSpec & { sheetCount?: number };
    const totalSheets = Math.max(1, Number(design.sheetCount ?? 1));
    const parsedSheet = Math.floor(sheetNumber);
    if (!Number.isFinite(parsedSheet) || parsedSheet < 1 || parsedSheet > totalSheets) {
      throw new HttpError(
        404,
        `Lembar ke-${sheetNumber} tidak tersedia (total ${totalSheets} lembar).`
      );
    }

    const sheetIdx = parsedSheet - 1;
    const dpiSuffix = dpiMode === 'inkscape_96' ? '96' : '90';
    const storedRel = sheetIdx === 0
      ? (dpiMode === 'inkscape_96' ? row.svg_96_path : row.svg_90_path)
      : `${row.id}-s${sheetIdx + 1}-${dpiSuffix}dpi.svg`;
    const expectedFilename =
      storedRel ??
      (sheetIdx === 0
        ? `${row.id}-${dpiSuffix}dpi.svg`
        : `${row.id}-s${sheetIdx + 1}-${dpiSuffix}dpi.svg`);
    const fullPath = path.join(this.cfg.svgsDir, expectedFilename);

    let svgContent: string;
    if (fs.existsSync(fullPath)) {
      svgContent = fs.readFileSync(fullPath, 'utf8');
    } else {
      const compiled = compileBoardGeometry(design, this.fontService.getRegistry(), {
        applyAutoAlignOrigin: design.autoAlignOrigin,
        applyNesting: design.nesting?.enabled ?? true,
      });
      svgContent = exportCompiledBoardToSvg(compiled, { dpiMode, sheetIndex: sheetIdx });
      fs.mkdirSync(this.cfg.svgsDir, { recursive: true });
      fs.writeFileSync(fullPath, svgContent, 'utf8');
    }

    const dpiLabel = dpiMode === 'inkscape_96' ? '96dpi' : '90dpi';
    const sheetTag = sheetIdx > 0 ? `-lembar${sheetIdx + 1}` : '';
    const downloadFilename = `${slugifyForFilename(row.customer_name)}${sheetTag}-${dpiLabel}.svg`;

    return { svgContent, downloadFilename, dpiMode };
  }

  getJobTap(
    id: string,
    gcodeConfig: Partial<GCodeExporterConfig> = {},
    sheetNumber = 1
  ): { tapContent: string; downloadFilename: string } {
    const row = this.db.prepare<JobRow>('SELECT * FROM jobs WHERE id = ?').get(id);
    if (!row) {
      throw new HttpError(404, 'Pekerjaan tidak ditemukan.');
    }

    const design = JSON.parse(row.design_json) as BoardDesignSpec & { sheetCount?: number };
    const totalSheets = Math.max(1, Number(design.sheetCount ?? 1));
    const parsedSheet = Math.floor(sheetNumber);
    if (!Number.isFinite(parsedSheet) || parsedSheet < 1 || parsedSheet > totalSheets) {
      throw new HttpError(
        404,
        `Lembar ke-${sheetNumber} tidak tersedia (total ${totalSheets} lembar).`
      );
    }

    const sheetIdx = parsedSheet - 1;
    const compiled = compileBoardGeometry(design, this.fontService.getRegistry(), {
      applyAutoAlignOrigin: design.autoAlignOrigin,
      applyNesting: design.nesting?.enabled ?? true,
    });

    const sheetTag = sheetIdx > 0 ? `-lembar${sheetIdx + 1}` : '';
    const downloadFilename = `${slugifyForFilename(row.customer_name)}${sheetTag}.tap`;

    const tapContent = this.gcodeExporter.exportFromSvgPaths(
      compiled.paths.filter((p) => p.sheetIndex === sheetIdx).map((p) => p.pathDataMm),
      {
        boardHeightMm: compiled.boardHeightMm,
        jobTitle: downloadFilename,
        ...gcodeConfig,
      }
    );

    return { tapContent, downloadFilename };
  }
}
