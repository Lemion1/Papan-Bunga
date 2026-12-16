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

  router.delete('/cut', (req, res, next) => {
    try {
      const olderThanDays = parseOptionalNumber(req.query.olderThanDays) ?? 0;
      const result = jobService.purgeCutJobs(olderThanDays);
      res.status(200).json(result);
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
      const isPreview = req.query.preview === '1' || req.query.preview === 'true';
      const sheetNum = parseOptionalNumber(req.query.sheet) ?? 1;

      const { svgContent, downloadFilename } = jobService.getJobSvg(
        req.params.id,
        dpiQuery,
        sheetNum
      );
      // Pada thumbnail kecil, garis 0.2mm di papan 2000mm nyaris tak terlihat; non-scaling-stroke menjaganya tetap tajam saat preview.
      const outputSvg = isPreview
        ? svgContent.replace(
            /stroke="#000000" stroke-width="0\.2mm"/g,
            'stroke="#0f172a" stroke-width="1.6" vector-effect="non-scaling-stroke"'
          )
        : svgContent;

      res.setHeader('Content-Type', 'image/svg+xml; charset=utf-8');
      if (isDownload) {
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
      }
      res.status(200).send(outputSvg);
    } catch (error) {
      next(error);
    }
  });

  router.post('/:id/tap', (req, res, next) => {
    try {
      const isDownload = req.query.download === '1' || req.query.download === 'true';
      const body = (req.body ?? {}) as Partial<GCodeExporterConfig>;
      const overrides: Partial<GCodeExporterConfig> = {};

      if (body.mode === 'router' || body.mode === 'hotwire') {
        overrides.mode = body.mode;
      }
      if (typeof body.feedRate === 'number' && Number.isFinite(body.feedRate)) {
        overrides.feedRate = body.feedRate;
      }
      if (typeof body.plungeRate === 'number' && Number.isFinite(body.plungeRate)) {
        overrides.plungeRate = body.plungeRate;
      }
      if (typeof body.zSafe === 'number' && Number.isFinite(body.zSafe)) {
        overrides.zSafe = body.zSafe;
      }
      if (typeof body.zCut === 'number' && Number.isFinite(body.zCut)) {
        overrides.zCut = body.zCut;
      }
      if (
        typeof body.flattenToleranceMm === 'number' &&
        Number.isFinite(body.flattenToleranceMm)
      ) {
        overrides.flattenToleranceMm = body.flattenToleranceMm;
      }
      if (typeof body.flipY === 'boolean') {
        overrides.flipY = body.flipY;
      }
      if (typeof body.hotwirePower === 'number' && Number.isFinite(body.hotwirePower)) {
        overrides.hotwirePower = Math.max(0, Math.min(1000, Math.round(body.hotwirePower)));
      }
      if (typeof body.returnToOrigin === 'boolean') {
        overrides.returnToOrigin = body.returnToOrigin;
      }
      if (typeof body.useLineNumbers === 'boolean') {
        overrides.useLineNumbers = body.useLineNumbers;
      }
      if (Array.isArray(body.header)) {
        overrides.header = body.header
          .map((line) => String(line).trim())
          .filter((line) => line.length > 0);
      }
      if (Array.isArray(body.footer)) {
        overrides.footer = body.footer
          .map((line) => String(line).trim())
          .filter((line) => line.length > 0);
      }

      const sheetNum = parseOptionalNumber(req.query.sheet) ?? 1;
      const { tapContent, downloadFilename } = jobService.getJobTap(
        req.params.id,
        overrides,
        sheetNum
      );

      if (isDownload) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="${downloadFilename}"`);
        res.status(200).send(tapContent);
        return;
      }

      res.status(200).json({
        downloadFilename,
        lineCount: tapContent.split('\n').filter((l) => l.trim().length > 0).length,
        tapContent,
      });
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

      const hotwirePower = parseOptionalNumber(req.query.hotwirePower);
      if (hotwirePower !== undefined) {
        overrides.hotwirePower = Math.max(0, Math.min(1000, Math.round(hotwirePower)));
      }

      if (req.query.returnToOrigin === '0' || req.query.returnToOrigin === 'false') {
        overrides.returnToOrigin = false;
      } else if (req.query.returnToOrigin === '1' || req.query.returnToOrigin === 'true') {
        overrides.returnToOrigin = true;
      }

      if (req.query.useLineNumbers === '0' || req.query.useLineNumbers === 'false') {
        overrides.useLineNumbers = false;
      } else if (req.query.useLineNumbers === '1' || req.query.useLineNumbers === 'true') {
        overrides.useLineNumbers = true;
      }

      const sheetNum = parseOptionalNumber(req.query.sheet) ?? 1;
      const { tapContent, downloadFilename } = jobService.getJobTap(
        req.params.id,
        overrides,
        sheetNum
      );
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
