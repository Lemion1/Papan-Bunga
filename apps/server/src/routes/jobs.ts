import { Router } from 'express';
import type {
  CreateJobRequest,
  CuttingMachineMode,
  GCodeExporterConfig,
  JobStatus,
  UpdateJobRequest,
} from '@styro/vector-engine';
import type { JobService } from '../services/jobService.js';

function parseOptionalNumber(val: unknown): number | undefined {
  if (typeof val !== 'string' || val.trim() === '') {
    return undefined;
  }
  const num = Number(val);
  return Number.isFinite(num) ? num : undefined;
}

export function createJobsRouter(jobService: JobService): Router {
  const router = Router();

  router.get('/', (req, res, next) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : undefined;
      const limit = parseOptionalNumber(req.query.limit);
      const jobs = jobService.listJobs({ status, limit });
      res.status(200).json({ jobs });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id', (req, res, next) => {
    try {
      const job = jobService.getJobById(req.params.id);
      if (!job) {
        res.status(404).json({ error: 'Pekerjaan tidak ditemukan.' });
        return;
      }
      res.status(200).json({ job });
    } catch (error) {
      next(error);
    }
  });

  router.post('/', (req, res, next) => {
    try {
      const body = req.body as CreateJobRequest;
      const result = jobService.createJob(body);
      res.status(201).json(result);
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id', (req, res, next) => {
    try {
      const body = req.body as UpdateJobRequest;
      const job = jobService.updateJob(req.params.id, body);
      res.status(200).json({ job });
    } catch (error) {
      next(error);
    }
  });

  router.patch('/:id/status', (req, res, next) => {
    try {
      const body = req.body as { status?: JobStatus } | undefined;
      const job = jobService.updateJobStatus(req.params.id, body?.status as JobStatus);
      res.status(200).json({ job });
    } catch (error) {
      next(error);
    }
  });

  router.delete('/:id', (req, res, next) => {
    try {
      jobService.deleteJob(req.params.id);
      res.status(200).json({ deletedId: req.params.id });
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/svg', (req, res, next) => {
    try {
      const dpiQuery = req.query.dpi === '96' ? '96' : req.query.dpi === '90' ? '90' : undefined;
      const isDownload = req.query.download === '1' || req.query.download === 'true';

      const { svgContent, downloadFilename } = jobService.getJobSvg(req.params.id, dpiQuery);
      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      }
      res.status(200).send(svgContent);
    } catch (error) {
      next(error);
    }
  });

  router.get('/:id/tap', (req, res, next) => {
    try {
      const isDownload = req.query.download === '1' || req.query.download === 'true';
      const modeQuery = req.query.mode === 'hotwire' ? 'hotwire' : req.query.mode === 'router' ? 'router' : undefined;

      const overrides: Partial<GCodeExporterConfig> = {};
      if (modeQuery) overrides.mode = modeQuery as CuttingMachineMode;

      const feedRate = parseOptionalNumber(req.query.feedRate);
      if (feedRate !== undefined) overrides.feedRate = feedRate;

      const zSafe = parseOptionalNumber(req.query.zSafe);
      if (zSafe !== undefined) overrides.zSafe = zSafe;

      const zCut = parseOptionalNumber(req.query.zCut);
      if (zCut !== undefined) overrides.zCut = zCut;

      const flattenToleranceMm = parseOptionalNumber(req.query.flattenToleranceMm);
      if (flattenToleranceMm !== undefined) overrides.flattenToleranceMm = flattenToleranceMm;

      if (req.query.flipY === '0' || req.query.flipY === 'false') {
        overrides.flipY = false;
      } else if (req.query.flipY === '1' || req.query.flipY === 'true') {
        overrides.flipY = true;
      }

      const { tapContent, downloadFilename } = jobService.getJobTap(req.params.id, overrides);
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      }
      res.status(200).send(tapContent);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
