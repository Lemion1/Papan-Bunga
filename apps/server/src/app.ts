import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import { serverConfig, type ServerPathsConfig } from './config.js';
import type { SqliteDatabase } from './db/connection.js';
import { HttpError } from './httpError.js';
import { createFontsRouter } from './routes/fonts.js';
import { createHealthRouter } from './routes/health.js';
import { createJobsRouter } from './routes/jobs.js';
import { FontService } from './services/fontService.js';
import { JobService } from './services/jobService.js';

export interface AppServices {
  fontService: FontService;
  jobService: JobService;
}

export function createApp(
  db: SqliteDatabase,
  cfg: ServerPathsConfig = serverConfig
): { app: Express; services: AppServices } {
  const app = express();

  const fontService = new FontService(db, cfg);
  fontService.seedBuiltinFonts();
  const jobService = new JobService(db, cfg, fontService);

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.use('/storage/fonts', express.static(cfg.fontsDir));
  app.use('/storage/svgs', express.static(cfg.svgsDir));

  app.use('/api/health', createHealthRouter(db));
  app.use('/api/fonts', createFontsRouter(fontService, cfg));
  app.use('/api/jobs', createJobsRouter(jobService));

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint tidak ditemukan',
    });
  });

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof HttpError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }

    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: 'Ukuran file font maksimal 10 MB.' });
        return;
      }
      res.status(400).json({ error: `Gagal mengunggah file: ${err.message}` });
      return;
    }

    const message = err instanceof Error ? err.message : 'Terjadi kesalahan pada server';
    res.status(500).json({
      error: message,
    });
  });

  return {
    app,
    services: { fontService, jobService },
  };
}
