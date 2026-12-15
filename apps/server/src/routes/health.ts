import path from 'node:path';
import { Router } from 'express';
import {
  DPI_PX_PER_MM,
  VECTOR_ENGINE_VERSION,
  type HealthCheckResponse,
} from '@styro/vector-engine';
import { serverConfig } from '../config.js';
import type { SqliteDatabase } from '../db/connection.js';
import { getLanServerUrls } from '../networkInfo.js';

interface CountRow {
  total: number;
}

export function createHealthRouter(db: SqliteDatabase): Router {
  const router = Router();

  router.get('/', (_req, res) => {
    try {
      const fontsRow = db.prepare<CountRow>('SELECT COUNT(*) AS total FROM fonts').get();
      const jobsRow = db.prepare<CountRow>('SELECT COUNT(*) AS total FROM jobs').get();
      const readyJobsRow = db
        .prepare<CountRow>("SELECT COUNT(*) AS total FROM jobs WHERE status = 'ready'")
        .get();

      const payload: HealthCheckResponse = {
        status: 'ok',
        service: '@styro/server',
        timestamp: new Date().toISOString(),
        uptimeSeconds: Math.floor(process.uptime()),
        networkUrls: getLanServerUrls(serverConfig.port),
        vectorEngine: {
          version: VECTOR_ENGINE_VERSION,
          dpiModes: DPI_PX_PER_MM,
        },
        database: {
          connected: true,
          driver: db.driverName,
          journalMode: db.getJournalMode(),
          path: path.relative(serverConfig.serverRootDir, db.dbPath).replace(/\\/g, '/'),
          tables: {
            fontsCount: Number(fontsRow?.total ?? 0),
            jobsCount: Number(jobsRow?.total ?? 0),
            readyJobsCount: Number(readyJobsRow?.total ?? 0),
          },
        },
      };

      res.status(200).json(payload);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Gagal membaca status database';
      res.status(503).json({
        status: 'degraded',
        service: '@styro/server',
        timestamp: new Date().toISOString(),
        error: message,
      });
    }
  });

  return router;
}
