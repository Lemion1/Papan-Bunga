import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  FontRegistry,
  parseFontBuffer,
  type FontCategory,
  type FontDto,
  type FontFormat,
} from '@styro/vector-engine';
import type { ServerPathsConfig } from '../config.js';
import type { SqliteDatabase } from '../db/connection.js';
import { HttpError } from '../httpError.js';

interface FontRow {
  id: string;
  name: string;
  family: string;
  category: FontCategory;
  filename: string;
  original_name: string;
  format: FontFormat;
  is_builtin: number;
  file_size: number;
  created_at: string;
}

interface BuiltinFontSpec {
  id: string;
  name: string;
  category: FontCategory;
  filename: string;
  format: FontFormat;
}

export const BUILTIN_FONTS: BuiltinFontSpec[] = [
  {
    id: 'builtin-playbill',
    name: 'Playbill',
    category: 'serif',
    filename: 'Playbill.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-bernard-mt',
    name: 'Bernard MT Condensed',
    category: 'serif',
    filename: 'BernardMTCondensed.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-franklin-heavy',
    name: 'Franklin Gothic Heavy',
    category: 'block',
    filename: 'FranklinGothicHeavy.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-libre-franklin',
    name: 'Libre Franklin Black',
    category: 'block',
    filename: 'LibreFranklin-Black.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-sandler',
    name: 'Sandler',
    category: 'script',
    filename: 'Sandler.otf',
    format: 'otf',
  },
];

const VALID_CATEGORIES = new Set<FontCategory>(['block', 'script', 'serif', 'custom']);

function mapRowToDto(row: FontRow): FontDto {
  return {
    id: row.id,
    name: row.name,
    family: row.family,
    category: row.category,
    filename: row.filename,
    originalName: row.original_name,
    format: row.format,
    isBuiltin: row.is_builtin === 1,
    fileSize: Number(row.file_size),
    url: `/storage/fonts/${encodeURIComponent(row.filename)}`,
    createdAt: row.created_at,
  };
}

function sanitizeBaseName(originalName: string): string {
  const base = path.basename(originalName, path.extname(originalName));
  return base.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'font';
}

export class FontService {
  private readonly db: SqliteDatabase;
  private readonly cfg: ServerPathsConfig;
  private registry = new FontRegistry();

  constructor(db: SqliteDatabase, cfg: ServerPathsConfig) {
    this.db = db;
    this.cfg = cfg;
  }

  seedBuiltinFonts(): void {
    fs.mkdirSync(this.cfg.fontsDir, { recursive: true });

    // Bersihkan font bawaan yang sudah tidak terdaftar di BUILTIN_FONTS dari database lokal.
    const activeBuiltinIds = new Set(BUILTIN_FONTS.map((b) => b.id));
    const existingBuiltins = this.db
      .prepare<FontRow>('SELECT * FROM fonts WHERE is_builtin = 1')
      .all();
    for (const row of existingBuiltins) {
      if (!activeBuiltinIds.has(row.id)) {
        this.db.prepare('DELETE FROM fonts WHERE id = ?').run(row.id);
        fs.rmSync(path.join(this.cfg.fontsDir, row.filename), { force: true });
      }
    }

    for (const spec of BUILTIN_FONTS) {
      const sourcePath = path.join(this.cfg.builtinFontsDir, spec.filename);
      if (!fs.existsSync(sourcePath)) {
        continue;
      }

      const targetPath = path.join(this.cfg.fontsDir, spec.filename);
      if (!fs.existsSync(targetPath)) {
        fs.copyFileSync(sourcePath, targetPath);
      }

      const buffer = fs.readFileSync(targetPath);
      const parsed = parseFontBuffer(spec.id, buffer, spec.name);
      const familyName = parsed.font.names?.fontFamily?.en || spec.name;

      this.db
        .prepare(
          `INSERT INTO fonts
            (id, name, family, category, filename, original_name, format, is_builtin, file_size)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
           ON CONFLICT(id) DO UPDATE SET
             name = excluded.name,
             family = excluded.family,
             category = excluded.category,
             filename = excluded.filename,
             original_name = excluded.original_name,
             format = excluded.format,
             file_size = excluded.file_size`
        )
        .run(
          spec.id,
          spec.name,
          familyName,
          spec.category,
          spec.filename,
          spec.filename,
          spec.format,
          buffer.byteLength
        );
    }

    // Auto-scan file .ttf/.otf tambahan yang disalin manual oleh pengguna ke assets/builtin-fonts/.
    if (fs.existsSync(this.cfg.builtinFontsDir)) {
      const knownFiles = new Set(BUILTIN_FONTS.map((b) => b.filename.toLowerCase()));
      const entries = fs.readdirSync(this.cfg.builtinFontsDir);
      for (const entry of entries) {
        const ext = path.extname(entry).toLowerCase();
        if ((ext !== '.ttf' && ext !== '.otf') || knownFiles.has(entry.toLowerCase())) {
          continue;
        }
        const sourcePath = path.join(this.cfg.builtinFontsDir, entry);
        const targetPath = path.join(this.cfg.fontsDir, entry);
        if (!fs.existsSync(targetPath)) {
          fs.copyFileSync(sourcePath, targetPath);
        }
        try {
          const buffer = fs.readFileSync(targetPath);
          const slug = sanitizeBaseName(entry).toLowerCase();
          const autoId = `builtin-${slug}`;
          const parsed = parseFontBuffer(autoId, buffer);
          const familyName = parsed.font.names?.fontFamily?.en || sanitizeBaseName(entry);
          const fullName = parsed.font.names?.fullName?.en || familyName;
          const format: FontFormat = ext === '.otf' ? 'otf' : 'ttf';

          this.db
            .prepare(
              `INSERT OR IGNORE INTO fonts
                (id, name, family, category, filename, original_name, format, is_builtin, file_size)
               VALUES (?, ?, ?, 'custom', ?, ?, ?, 1, ?)`
            )
            .run(autoId, fullName, familyName, entry, entry, format, buffer.byteLength);
        } catch {
          // Lewati file font tidak valid di folder builtin-fonts.
        }
      }
    }

    this.reloadRegistry();
  }

  reloadRegistry(): void {
    const nextRegistry = new FontRegistry();
    const rows = this.db
      .prepare<FontRow>('SELECT * FROM fonts ORDER BY is_builtin DESC, category ASC, name ASC')
      .all();

    for (const row of rows) {
      const fullPath = path.join(this.cfg.fontsDir, row.filename);
      if (!fs.existsSync(fullPath)) {
        continue;
      }
      try {
        const buffer = fs.readFileSync(fullPath);
        nextRegistry.registerFromBuffer(row.id, buffer, row.name);
      } catch {
        // Lewati file font rusak agar font lain tetap dapat digunakan.
      }
    }

    this.registry = nextRegistry;
  }

  getRegistry(): FontRegistry {
    return this.registry;
  }

  listFonts(): FontDto[] {
    const rows = this.db
      .prepare<FontRow>('SELECT * FROM fonts ORDER BY is_builtin DESC, category ASC, name ASC')
      .all();
    return rows.map(mapRowToDto);
  }

  getFontById(id: string): FontDto | undefined {
    const row = this.db.prepare<FontRow>('SELECT * FROM fonts WHERE id = ?').get(id);
    return row ? mapRowToDto(row) : undefined;
  }

  getFontFileInfo(
    id: string
  ): { filePath: string; format: FontFormat; originalName: string } | undefined {
    const row = this.db.prepare<FontRow>('SELECT * FROM fonts WHERE id = ?').get(id);
    if (!row) {
      return undefined;
    }
    const filePath = path.join(this.cfg.fontsDir, row.filename);
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    return {
      filePath,
      format: row.format,
      originalName: row.original_name,
    };
  }

  registerUploadedFont(input: {
    tempFilePath: string;
    originalName: string;
    name?: string;
    category?: string;
  }): FontDto {
    const ext = path.extname(input.originalName).toLowerCase();
    if (ext !== '.ttf' && ext !== '.otf') {
      fs.rmSync(input.tempFilePath, { force: true });
      throw new HttpError(400, 'Format font tidak didukung. Unggah file .ttf atau .otf.');
    }

    const format: FontFormat = ext === '.otf' ? 'otf' : 'ttf';
    const categoryRaw = (input.category ?? 'custom').trim().toLowerCase() as FontCategory;
    const category: FontCategory = VALID_CATEGORIES.has(categoryRaw) ? categoryRaw : 'custom';

    let buffer: Buffer;
    let parsedFamily: string;
    let parsedFullName: string;
    const fontId = `font-${crypto.randomUUID()}`;

    try {
      buffer = fs.readFileSync(input.tempFilePath);
      const parsed = parseFontBuffer(fontId, buffer);
      parsedFamily = parsed.font.names?.fontFamily?.en || sanitizeBaseName(input.originalName);
      parsedFullName = parsed.font.names?.fullName?.en || parsedFamily;
    } catch {
      fs.rmSync(input.tempFilePath, { force: true });
      throw new HttpError(
        400,
        'File font tidak valid atau rusak. Pastikan file adalah TrueType (.ttf) atau OpenType (.otf) yang sah.'
      );
    }

    const safeSlug = sanitizeBaseName(input.originalName);
    const storedFilename = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}-${safeSlug}${ext}`;
    const finalPath = path.join(this.cfg.fontsDir, storedFilename);
    fs.mkdirSync(this.cfg.fontsDir, { recursive: true });
    fs.renameSync(input.tempFilePath, finalPath);

    const displayName = (input.name ?? '').trim() || parsedFullName;

    this.db
      .prepare(
        `INSERT INTO fonts
          (id, name, family, category, filename, original_name, format, is_builtin, file_size)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        fontId,
        displayName,
        parsedFamily,
        category,
        storedFilename,
        input.originalName,
        format,
        buffer.byteLength
      );

    this.registry.registerFromBuffer(fontId, buffer, displayName);

    const created = this.getFontById(fontId);
    if (!created) {
      throw new HttpError(500, 'Gagal menyimpan metadata font ke database.');
    }
    return created;
  }

  deleteFont(id: string): void {
    const row = this.db.prepare<FontRow>('SELECT * FROM fonts WHERE id = ?').get(id);
    if (!row) {
      throw new HttpError(404, 'Font tidak ditemukan.');
    }
    if (row.is_builtin === 1) {
      throw new HttpError(400, 'Font bawaan workshop tidak dapat dihapus.');
    }

    const readyJobs = this.db
      .prepare<{ customer_name: string; design_json: string }>(
        "SELECT customer_name, design_json FROM jobs WHERE status = 'ready'"
      )
      .all();

    const referencingJobs: string[] = [];
    for (const jobRow of readyJobs) {
      try {
        const parsed = JSON.parse(jobRow.design_json) as { lines?: Array<{ fontId?: string }> };
        if (parsed.lines?.some((line) => line.fontId === id)) {
          referencingJobs.push(jobRow.customer_name);
        }
      } catch {
        // Lewati JSON job yang tidak bisa dibaca.
      }
    }

    if (referencingJobs.length > 0) {
      const previewList = referencingJobs.slice(0, 3).join(', ');
      throw new HttpError(
        409,
        `Font "${row.name}" masih dipakai oleh antrean Siap Potong (${previewList}). Tandai sudah dipotong atau hapus antrean tersebut terlebih dahulu.`
      );
    }

    this.db.prepare('DELETE FROM fonts WHERE id = ?').run(id);
    const filePath = path.join(this.cfg.fontsDir, row.filename);
    fs.rmSync(filePath, { force: true });
    this.reloadRegistry();
  }
}
