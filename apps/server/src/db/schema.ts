import type { SqliteDatabase } from './connection.js';

export function initializeSchema(db: SqliteDatabase): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS fonts (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      family TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'block' CHECK (category IN ('block', 'script', 'serif', 'custom')),
      filename TEXT NOT NULL UNIQUE,
      original_name TEXT NOT NULL,
      format TEXT NOT NULL CHECK (format IN ('ttf', 'otf')),
      is_builtin INTEGER NOT NULL DEFAULT 0 CHECK (is_builtin IN (0, 1)),
      file_size INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_fonts_category_name
      ON fonts(category, name ASC);

    CREATE TABLE IF NOT EXISTS jobs (
      id TEXT PRIMARY KEY,
      customer_name TEXT NOT NULL,
      event_date TEXT NOT NULL DEFAULT '',
      template_key TEXT NOT NULL DEFAULT 'custom' CHECK (template_key IN ('duka_cita', 'selamat_sukses', 'happy_wedding', 'custom')),
      board_width_mm REAL NOT NULL CHECK (board_width_mm > 0),
      board_height_mm REAL NOT NULL CHECK (board_height_mm > 0),
      margin_mm REAL NOT NULL DEFAULT 10 CHECK (margin_mm >= 0),
      auto_align_origin INTEGER NOT NULL DEFAULT 1 CHECK (auto_align_origin IN (0, 1)),
      dpi_mode TEXT NOT NULL DEFAULT 'inkscape_90' CHECK (dpi_mode IN ('inkscape_90', 'inkscape_96')),
      design_json TEXT NOT NULL,
      svg_90_path TEXT,
      svg_96_path TEXT,
      status TEXT NOT NULL DEFAULT 'ready' CHECK (status IN ('ready', 'cut')),
      cut_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_jobs_status_created
      ON jobs(status, created_at DESC);

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}
