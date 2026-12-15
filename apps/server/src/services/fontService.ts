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
    id: 'builtin-anton',
    name: 'Anton (Balok Tebal)',
    category: 'block',
    filename: 'Anton-Regular.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-bebas-neue',
    name: 'Bebas Neue (Balok Tinggi)',
    category: 'block',
    filename: 'BebasNeue-Regular.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-poppins-bold',
    name: 'Poppins Bold (Balok Besar/Kecil)',
    category: 'block',
    filename: 'Poppins-Bold.ttf',
    format: 'ttf',
  },
  {
    id: 'builtin-pacifico',
    name: 'Pacifico (Script Sambung)',
    category: 'script',
    filename: 'Pacifico-Regular.ttf',
    format: 'ttf',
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
          `INSERT OR IGNORE INTO fonts
            (id, name, family, category, filename, original_name, format, is_builtin, file_size)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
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

    this.db.prepare('DELETE FROM fonts WHERE id = ?').run(id);
    const filePath = path.join(this.cfg.fontsDir, row.filename);
    fs.rmSync(filePath, { force: true });
    this.reloadRegistry();
  }
}
