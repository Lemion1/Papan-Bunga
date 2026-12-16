import fs from 'node:fs';
import { Router } from 'express';
import type { AppUpdateInfoDto } from '@styro/vector-engine';
import type { ServerPathsConfig } from '../config.js';
import { HttpError } from '../httpError.js';

interface ClientPkgMeta {
  version?: string;
  versionCode?: number;
  releaseNotes?: string;
}

function readLatestVersionMeta(cfg: ServerPathsConfig): {
  latestVersion: string;
  latestVersionCode: number;
  releaseNotes: string;
} {
  let pkg: ClientPkgMeta = {};
  if (fs.existsSync(cfg.clientPackageJsonPath)) {
    try {
      pkg = JSON.parse(fs.readFileSync(cfg.clientPackageJsonPath, 'utf8')) as ClientPkgMeta;
    } catch {
      pkg = {};
    }
  }

  const latestVersion =
    process.env.APP_LATEST_VERSION?.trim() || pkg.version?.trim() || '1.0.0';

  const envCode = Number(process.env.APP_LATEST_VERSION_CODE);
  const latestVersionCode =
    Number.isFinite(envCode) && envCode > 0
      ? Math.floor(envCode)
      : typeof pkg.versionCode === 'number' && pkg.versionCode > 0
        ? Math.floor(pkg.versionCode)
        : 1;

  const releaseNotes =
    process.env.APP_RELEASE_NOTES?.trim() ||
    pkg.releaseNotes?.trim() ||
    'Pembaruan aplikasi Styro Board Studio tersedia.';

  return { latestVersion, latestVersionCode, releaseNotes };
}

function findAvailableApk(cfg: ServerPathsConfig): {
  filePath: string;
  sizeBytes: number;
  updatedAt: string;
} | null {
  for (const candidate of cfg.apkSearchPaths) {
    if (candidate && fs.existsSync(candidate)) {
      const stat = fs.statSync(candidate);
      if (stat.isFile() && stat.size > 0) {
        return {
          filePath: candidate,
          sizeBytes: stat.size,
          updatedAt: stat.mtime.toISOString(),
        };
      }
    }
  }
  return null;
}

function getExternalApkUrl(): string | null {
  const raw = process.env.APK_DOWNLOAD_URL?.trim();
  if (!raw) return null;
  if (raw.startsWith('https://') || raw.startsWith('http://')) {
    return raw;
  }
  return null;
}

export function createAppUpdateRouter(cfg: ServerPathsConfig): Router {
  const router = Router();

  router.get('/version', (_req, res) => {
    const meta = readLatestVersionMeta(cfg);
    const apk = findAvailableApk(cfg);
    const externalUrl = getExternalApkUrl();
    const hasApk = Boolean(apk || externalUrl);
    const safeVersion = meta.latestVersion.replace(/[^a-zA-Z0-9._-]+/g, '-');
    const apkFilename = hasApk ? `styro-board-studio-v${safeVersion}.apk` : null;

    const payload: AppUpdateInfoDto = {
      latestVersion: meta.latestVersion,
      latestVersionCode: meta.latestVersionCode,
      releaseNotes: meta.releaseNotes,
      apkAvailable: hasApk,
      apkFilename,
      apkSizeBytes: apk ? apk.sizeBytes : null,
      apkUpdatedAt: apk ? apk.updatedAt : null,
      downloadApkUrl: hasApk ? '/api/app/apk' : null,
    };

    res.status(200).json(payload);
  });

  router.get('/apk', (_req, res, next) => {
    try {
      const externalUrl = getExternalApkUrl();
      if (externalUrl) {
        res.redirect(302, externalUrl);
        return;
      }

      const meta = readLatestVersionMeta(cfg);
      const apk = findAvailableApk(cfg);
      if (!apk) {
        throw new HttpError(
          404,
          'File APK terbaru belum tersedia di server. Jalankan build Android terlebih dahulu.'
        );
      }

      const safeVersion = meta.latestVersion.replace(/[^a-zA-Z0-9._-]+/g, '-');
      const downloadName = `styro-board-studio-v${safeVersion}.apk`;

      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(apk.filePath);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
