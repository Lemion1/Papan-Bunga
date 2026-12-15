import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const serverRootDir = path.resolve(currentDir, '..');

export interface ServerPathsConfig {
  host: string;
  port: number;
  serverRootDir: string;
  clientDistDir: string;
  clientPackageJsonPath: string;
  apkSearchPaths: string[];
  dataDir: string;
  sqlitePath: string;
  builtinFontsDir: string;
  fontsDir: string;
  svgsDir: string;
}

export const serverConfig: ServerPathsConfig = {
  host: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 3001),
  serverRootDir,
  clientDistDir: process.env.CLIENT_DIST_DIR ?? path.resolve(serverRootDir, '..', 'client', 'dist'),
  clientPackageJsonPath: path.resolve(serverRootDir, '..', 'client', 'package.json'),
  apkSearchPaths: [
    ...(process.env.APK_FILE_PATH ? [process.env.APK_FILE_PATH] : []),
    path.join(serverRootDir, 'storage', 'apk', 'styro-board-studio.apk'),
    path.resolve(
      serverRootDir,
      '..',
      'client',
      'android',
      'app',
      'build',
      'outputs',
      'apk',
      'debug',
      'app-debug.apk'
    ),
  ],
  dataDir: path.join(serverRootDir, 'data'),
  sqlitePath: process.env.SQLITE_PATH ?? path.join(serverRootDir, 'data', 'styro-studio.db'),
  builtinFontsDir: path.join(serverRootDir, 'assets', 'builtin-fonts'),
  fontsDir: process.env.FONTS_DIR ?? path.join(serverRootDir, 'storage', 'fonts'),
  svgsDir: process.env.SVGS_DIR ?? path.join(serverRootDir, 'storage', 'svgs'),
};

export function ensureServerDirectories(cfg: ServerPathsConfig = serverConfig): void {
  fs.mkdirSync(path.dirname(cfg.sqlitePath), { recursive: true });
  fs.mkdirSync(cfg.fontsDir, { recursive: true });
  fs.mkdirSync(cfg.svgsDir, { recursive: true });
}
