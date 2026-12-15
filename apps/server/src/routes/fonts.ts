import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import type { ServerPathsConfig } from '../config.js';
import { HttpError } from '../httpError.js';
import type { FontService } from '../services/fontService.js';

const MAX_FONT_SIZE_BYTES = 10 * 1024 * 1024;

export function createFontsRouter(fontService: FontService, cfg: ServerPathsConfig): Router {
  const router = Router();
  const tempUploadDir = path.join(cfg.fontsDir, '.tmp');
  fs.mkdirSync(tempUploadDir, { recursive: true });

  const upload = multer({
    dest: tempUploadDir,
    limits: {
      fileSize: MAX_FONT_SIZE_BYTES,
      files: 1,
    },
  });

  router.get('/', (_req, res) => {
    res.status(200).json({
      fonts: fontService.listFonts(),
    });
  });

  router.get('/:id/file', (req, res, next) => {
    try {
      const info = fontService.getFontFileInfo(req.params.id);
      if (!info) {
        throw new HttpError(404, 'File font tidak ditemukan.');
      }
      const mime = info.format === 'otf' ? 'font/otf' : 'font/ttf';
      res.setHeader('Content-Type', mime);
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(info.filePath);
    } catch (error) {
      next(error);
    }
  });

  router.post('/', upload.single('font'), (req, res, next) => {
    try {
      if (!req.file) {
        throw new HttpError(400, 'File font (.ttf atau .otf) wajib dilampirkan pada field "font".');
      }

      const body = req.body as { name?: string; category?: string } | undefined;
      const font = fontService.registerUploadedFont({
        tempFilePath: req.file.path,
        originalName: req.file.originalname,
        name: body?.name,
        category: body?.category,
      });

      res.status(201).json({ font });
    } catch (error) {
      if (req.file && fs.existsSync(req.file.path)) {
        fs.rmSync(req.file.path, { force: true });
      }
      next(error);
    }
  });

  router.delete('/:id', (req, res, next) => {
    try {
      fontService.deleteFont(req.params.id);
      res.status(200).json({ deletedId: req.params.id });
    } catch (error) {
      next(error);
    }
  });

  return router;
}
