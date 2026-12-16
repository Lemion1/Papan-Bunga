import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import multer from 'multer';
import { serverConfig, type ServerPathsConfig } from './config.js';
import type { SqliteDatabase } from './db/connection.js';
import { HttpError } from './httpError.js';
import { createAppUpdateRouter } from './routes/appUpdate.js';
import { createAuthRouter } from './routes/auth.js';
import { createFontsRouter } from './routes/fonts.js';
import { createHealthRouter } from './routes/health.js';
import { createJobsRouter } from './routes/jobs.js';
import { AuthService, createPinAuthMiddleware } from './services/authService.js';
import { FontService } from './services/fontService.js';
import { JobService } from './services/jobService.js';

export interface AppServices {
  authService: AuthService;
  fontService: FontService;
  jobService: JobService;
}

export function createApp(
  db: SqliteDatabase,
  cfg: ServerPathsConfig = serverConfig
): { app: Express; services: AppServices } {
  const app = express();

  const authService = new AuthService(db);
  const pinAuth = createPinAuthMiddleware(authService);
  const fontService = new FontService(db, cfg);
  fontService.seedBuiltinFonts();
  const jobService = new JobService(db, cfg, fontService);

  app.use(cors());
  app.use(express.json({ limit: '10mb' }));

  app.use('/api/app', createAppUpdateRouter(cfg));
  app.get('/apk', (_req, res) => {
    res.redirect(302, '/api/app/apk');
  });
  app.use('/api/auth', createAuthRouter(authService));
  app.use('/api/health', createHealthRouter(db));

  app.use('/storage/fonts', pinAuth, express.static(cfg.fontsDir));
  app.use('/storage/svgs', pinAuth, express.static(cfg.svgsDir));
  app.use('/api/fonts', pinAuth, createFontsRouter(fontService, cfg));
  app.use('/api/jobs', pinAuth, createJobsRouter(jobService));

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({
      error: 'Endpoint tidak ditemukan',
    });
  });

  // Sajikan hasil build React (apps/client/dist) pada port yang sama agar Home Hosting cukup 1 perintah & 1 port.
  const clientIndexHtml = path.join(cfg.clientDistDir, 'index.html');
  if (fs.existsSync(clientIndexHtml)) {
    app.use(express.static(cfg.clientDistDir));
    app.get('*', (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/storage')) {
        next();
        return;
      }
      res.sendFile(clientIndexHtml);
    });
  }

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
    services: { authService, fontService, jobService },
  };
}
