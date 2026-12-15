import { createRequire } from 'node:module';
import { ensureServerDirectories, serverConfig } from '../config.js';

export interface SqliteStatement<TRow = Record<string, unknown>> {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): TRow | undefined;
  all(...params: unknown[]): TRow[];
}

export interface SqliteDatabase {
  readonly driverName: string;
  readonly dbPath: string;
  exec(sql: string): void;
  prepare<TRow = Record<string, unknown>>(sql: string): SqliteStatement<TRow>;
  getJournalMode(): string;
  close(): void;
}

const requireModule = createRequire(import.meta.url);

function openWithBetterSqlite3(dbPath: string): SqliteDatabase {
  const BetterSqlite3 = requireModule('better-sqlite3') as new (
    filename: string
  ) => {
    exec(sql: string): void;
    pragma(sql: string, options?: { simple?: boolean }): unknown;
    prepare(sql: string): {
      run(...params: unknown[]): { changes: number; lastInsertRowid: number | bigint };
      get(...params: unknown[]): unknown;
      all(...params: unknown[]): unknown[];
    };
    close(): void;
  };

  const raw = new BetterSqlite3(dbPath);
  raw.pragma('journal_mode = WAL');
  raw.pragma('foreign_keys = ON');

  return {
    driverName: 'better-sqlite3',
    dbPath,
    exec(sql: string) {
      raw.exec(sql);
    },
    prepare<TRow = Record<string, unknown>>(sql: string): SqliteStatement<TRow> {
      const stmt = raw.prepare(sql);
      return {
        run: (...params: unknown[]) => stmt.run(...params),
        get: (...params: unknown[]) => stmt.get(...params) as TRow | undefined,
        all: (...params: unknown[]) => stmt.all(...params) as TRow[],
      };
    },
    getJournalMode(): string {
      return String(raw.pragma('journal_mode', { simple: true }) ?? 'unknown');
    },
    close() {
      raw.close();
    },
  };
}

function openWithNodeBuiltinSqlite(dbPath: string): SqliteDatabase {
  // Fallback ke node:sqlite (DatabaseSync) bila prebuild better-sqlite3 belum tersedia untuk ABI Node terbaru.
  const nodeSqlite = requireModule('node:sqlite') as {
    DatabaseSync: new (filename: string) => {
      exec(sql: string): void;
      prepare(sql: string): {
        run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
        get(...params: unknown[]): Record<string, unknown> | undefined;
        all(...params: unknown[]): Record<string, unknown>[];
      };
      close(): void;
    };
  };

  const raw = new nodeSqlite.DatabaseSync(dbPath);
  raw.exec('PRAGMA journal_mode = WAL;');
  raw.exec('PRAGMA foreign_keys = ON;');

  return {
    driverName: 'node:sqlite',
    dbPath,
    exec(sql: string) {
      raw.exec(sql);
    },
    prepare<TRow = Record<string, unknown>>(sql: string): SqliteStatement<TRow> {
      const stmt = raw.prepare(sql);
      return {
        run: (...params: unknown[]) => stmt.run(...params),
        get: (...params: unknown[]) => {
          const row = stmt.get(...params);
          return row ? ({ ...row } as TRow) : undefined;
        },
        all: (...params: unknown[]) => stmt.all(...params).map((row) => ({ ...row }) as TRow),
      };
    },
    getJournalMode(): string {
      const row = raw.prepare('PRAGMA journal_mode;').get();
      return row && typeof row.journal_mode === 'string' ? row.journal_mode : 'unknown';
    },
    close() {
      raw.close();
    },
  };
}

let sharedDb: SqliteDatabase | null = null;

export function createSqliteConnection(dbPath: string = serverConfig.sqlitePath): SqliteDatabase {
  ensureServerDirectories();
  try {
    return openWithBetterSqlite3(dbPath);
  } catch {
    return openWithNodeBuiltinSqlite(dbPath);
  }
}

export function getDatabase(): SqliteDatabase {
  if (!sharedDb) {
    sharedDb = createSqliteConnection();
  }
  return sharedDb;
}
