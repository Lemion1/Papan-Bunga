import fs from 'node:fs';
import { Router } from 'express';
import type { ServerPathsConfig } from '../config.js';
import type { FontService } from '../services/fontService.js';
import type { JobService } from '../services/jobService.js';

function readAppVersion(cfg: ServerPathsConfig): string {
  try {
    if (fs.existsSync(cfg.clientPackageJsonPath)) {
      const pkg = JSON.parse(fs.readFileSync(cfg.clientPackageJsonPath, 'utf8')) as {
        version?: string;
      };
      if (pkg.version) {
        return pkg.version;
      }
    }
  } catch {
    // Abaikan kegagalan baca package.json client.
  }
  return '1.3.0';
}

export function createBackupRouter(
  cfg: ServerPathsConfig,
  fontService: FontService,
  jobService: JobService
): Router {
  const router = Router();

  router.get('/export', (_req, res, next) => {
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const payload = {
        exportedAt: new Date().toISOString(),
        appVersion: readAppVersion(cfg),
        fonts: fontService.listFonts(),
        jobs: jobService.listJobs({ limit: 500 }),
      };

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="styro-board-studio-backup-${dateStr}.json"`
      );
      res.status(200).send(JSON.stringify(payload, null, 2));
    } catch (error) {
      next(error);
    }
  });

  return router;
}
