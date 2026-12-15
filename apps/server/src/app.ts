import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { serverConfig } from './config.js';
import type { SqliteDatabase } from './db/connection.js';
import { createHealthRouter } from './routes/health.js';

export function createApp(db: SqliteDatabase): Express {
  const app = express();

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.use('/storage/fonts', express.static(serverConfig.fontsDir));
  app.use('/storage/svgs', express.static(serverConfig.svgsDir));

  app.use('/api/health', createHealthRouter(db));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint tidak ditemukan',
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server';
    res.status(500).json({
      error: message,
    });
  });

  return app;
}
