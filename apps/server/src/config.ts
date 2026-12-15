import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const serverRootDir = path.resolve(currentDir, '..');

export const serverConfig = {
  host: process.env.HOST ?? '0.0.0.0',
  port: Number(process.env.PORT ?? 3001),
  serverRootDir,
  dataDir: path.join(serverRootDir, 'data'),
  sqlitePath: process.env.SQLITE_PATH ?? path.join(serverRootDir, 'data', 'styro-studio.db'),
  fontsDir: path.join(serverRootDir, 'storage', 'fonts'),
  svgsDir: path.join(serverRootDir, 'storage', 'svgs'),
};

export function ensureServerDirectories(): void {
  fs.mkdirSync(path.dirname(serverConfig.sqlitePath), { recursive: true });
  fs.mkdirSync(serverConfig.fontsDir, { recursive: true });
  fs.mkdirSync(serverConfig.svgsDir, { recursive: true });
}
