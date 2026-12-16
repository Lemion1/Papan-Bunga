import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(currentDir, '..');
const androidDir = path.join(rootDir, 'apps', 'client', 'android');
const debugApkPath = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk'
);
const targetApkPath = path.join(
  rootDir,
  'apps',
  'server',
  'storage',
  'apk',
  'styro-board-studio.apk'
);

function runOrFail(cmd, args, cwd, extraEnv = {}) {
  const result = spawnSync(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function resolveJavaHome() {
  if (process.env.JAVA_HOME && fs.existsSync(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }
  const androidStudioJbr = 'C:\\Program Files\\Android\\Android Studio\\jbr';
  if (process.platform === 'win32' && fs.existsSync(androidStudioJbr)) {
    return androidStudioJbr;
  }
  return undefined;
}

console.log('[release:apk] 1/3 Sinkronisasi web & vector-engine ke Capacitor Android...');
runOrFail('npm', ['run', 'android:sync'], rootDir);

console.log('[release:apk] 2/3 Membangun app-debug.apk dengan Gradle...');
const javaHome = resolveJavaHome();
const gradleCmd = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';
runOrFail(gradleCmd, ['assembleDebug'], androidDir, javaHome ? { JAVA_HOME: javaHome } : {});

if (!fs.existsSync(debugApkPath)) {
  console.error(`[release:apk] File APK hasil build tidak ditemukan di: ${debugApkPath}`);
  process.exit(1);
}

console.log('[release:apk] 3/3 Menyalin APK ke folder distribusi server...');
fs.mkdirSync(path.dirname(targetApkPath), { recursive: true });
fs.copyFileSync(debugApkPath, targetApkPath);

const stat = fs.statSync(targetApkPath);
console.log(
  `[release:apk] Selesai! ${targetApkPath} (${(stat.size / (1024 * 1024)).toFixed(2)} MB)`
);
