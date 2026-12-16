import { Capacitor } from '@capacitor/core';
import type {
  AppUpdateInfoDto,
  AuthStatusResponse,
  CreateJobRequest,
  FontCategory,
  FontDto,
  GCodeExporterConfig,
  HealthCheckResponse,
  JobDto,
  JobStatus,
  NestingStats,
  PurgeCutJobsResponse,
  UpdateJobRequest,
} from '@styro/vector-engine';

export const CLIENT_APP_VERSION =
  typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.1.1';
export const CLIENT_APP_VERSION_CODE =
  typeof __APP_VERSION_CODE__ === 'number' ? __APP_VERSION_CODE__ : 3;
export const CLIENT_APP_BUILD_TIMESTAMP =
  typeof __APP_BUILD_TIMESTAMP__ === 'number' ? __APP_BUILD_TIMESTAMP__ : 0;

const SERVER_URL_STORAGE_KEY = 'styro_server_base_url';
const WORKSHOP_TOKEN_STORAGE_KEY = 'styro_workshop_token';
const LEGACY_WORKSHOP_PIN_KEY = 'styro_workshop_pin';
export const PIN_REQUIRED_EVENT = 'styro:pin-required';

export function getWorkshopToken(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  return (window.localStorage.getItem(WORKSHOP_TOKEN_STORAGE_KEY) ?? '').trim();
}

export function setWorkshopToken(token: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.removeItem(LEGACY_WORKSHOP_PIN_KEY);
  const clean = token.trim();
  if (clean) {
    window.localStorage.setItem(WORKSHOP_TOKEN_STORAGE_KEY, clean);
  } else {
    window.localStorage.removeItem(WORKSHOP_TOKEN_STORAGE_KEY);
  }
}

export function clearWorkshopToken(): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.removeItem(WORKSHOP_TOKEN_STORAGE_KEY);
  window.localStorage.removeItem(LEGACY_WORKSHOP_PIN_KEY);
}

export function isNativeCapacitorApp(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function normalizeServerUrl(rawInput: string): string {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return '';
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(
      'Format URL tidak valid. Gunakan awalan http:// atau https:// (contoh: http://192.168.1.10:3001).'
    );
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Protokol URL harus http:// (LAN lokal) atau https:// (domain produksi).');
  }

  return `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '');
}

export function getApiBaseUrl(): string {
  if (typeof window !== 'undefined') {
    const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
    if (saved && saved.trim().length > 0) {
      return saved.trim().replace(/\/+$/, '');
    }
  }
  const envDefault = import.meta.env.VITE_API_BASE_URL;
  return envDefault ? envDefault.trim().replace(/\/+$/, '') : '';
}

export function setApiBaseUrl(rawUrl: string): string {
  const normalized = normalizeServerUrl(rawUrl);
  if (typeof window !== 'undefined') {
    if (normalized) {
      window.localStorage.setItem(SERVER_URL_STORAGE_KEY, normalized);
    } else {
      window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
    }
  }
  return normalized;
}

export function clearApiBaseUrl(): void {
  if (typeof window !== 'undefined') {
    window.localStorage.removeItem(SERVER_URL_STORAGE_KEY);
  }
}

export function resolveApiUrl(relativePath: string): string {
  const base = getApiBaseUrl();
  return `${base}${relativePath}`;
}

function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('ngrok-skip-browser-warning', 'true');
  const token = getWorkshopToken();
  if (token && !headers.has('authorization')) {
    headers.set('authorization', `Bearer ${token}`);
  }
  return fetch(url, { ...init, headers });
}

export async function testServerConnection(rawUrl: string): Promise<{
  normalizedUrl: string;
  health: HealthCheckResponse;
}> {
  const normalizedUrl = normalizeServerUrl(rawUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);

  try {
    const target = `${normalizedUrl}/api/health`;
    const res = await apiFetch(target, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    const health = await parseJsonOrThrow<HealthCheckResponse>(res);
    return { normalizedUrl, health };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        'Waktu koneksi habis (6 detik). Periksa IP LAN PC server, Wi-Fi yang sama, dan Windows Firewall port 3001.'
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json');

  if (!response.ok) {
    if (isJson) {
      const errBody = (await response.json()) as { error?: string; code?: string };
      if (response.status === 401 && errBody.code === 'PIN_REQUIRED' && typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(PIN_REQUIRED_EVENT));
      }
      throw new Error(errBody.error || `Permintaan gagal (HTTP ${response.status})`);
    }
    throw new Error(`Permintaan gagal (HTTP ${response.status})`);
  }

  if (!isJson) {
    throw new Error(
      `Server mengembalikan respons bukan JSON (${contentType || 'tidak dikenal'}). Pastikan URL server benar dan bukan halaman peringatan proxy.`
    );
  }

  return (await response.json()) as T;
}

export async function fetchHealth(): Promise<HealthCheckResponse> {
  const res = await apiFetch(resolveApiUrl('/api/health'), {
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<HealthCheckResponse>(res);
}

export async function fetchAppUpdateInfo(): Promise<AppUpdateInfoDto> {
  const res = await apiFetch(resolveApiUrl('/api/app/version'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return parseJsonOrThrow<AppUpdateInfoDto>(res);
}

export function isAppUpdateAvailable(info: AppUpdateInfoDto | null): boolean {
  if (!info) return false;
  if (info.latestVersionCode > CLIENT_APP_VERSION_CODE) {
    return true;
  }
  if (
    info.latestVersionCode === CLIENT_APP_VERSION_CODE &&
    info.latestVersion !== CLIENT_APP_VERSION
  ) {
    return true;
  }
  // Deteksi juga bila APK di server dibangun ulang lebih dari 2 menit setelah build aplikasi terpasang.
  if (isNativeCapacitorApp() && info.apkUpdatedAt && CLIENT_APP_BUILD_TIMESTAMP > 0) {
    const serverApkMs = Date.parse(info.apkUpdatedAt);
    if (Number.isFinite(serverApkMs) && serverApkMs - CLIENT_APP_BUILD_TIMESTAMP > 120_000) {
      return true;
    }
  }
  return false;
}

export function applyAppUpdate(info: AppUpdateInfoDto): void {
  if (isNativeCapacitorApp()) {
    if (!info.downloadApkUrl) {
      return;
    }
    const targetUrl = resolveApiUrl(info.downloadApkUrl);
    const link = document.createElement('a');
    link.href = targetUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }

  window.location.reload();
}

export async function fetchFonts(): Promise<FontDto[]> {
  const res = await apiFetch(resolveApiUrl('/api/fonts'), {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonOrThrow<{ fonts: FontDto[] }>(res);
  return data.fonts;
}

export async function fetchFontBinary(font: FontDto): Promise<ArrayBuffer> {
  const res = await apiFetch(resolveApiUrl(font.url));
  if (!res.ok) {
    throw new Error(`Gagal memuat biner font "${font.name}" (HTTP ${res.status})`);
  }
  return res.arrayBuffer();
}

export async function uploadFontFile(params: {
  file: File;
  name?: string;
  category: FontCategory;
}): Promise<FontDto> {
  const form = new FormData();
  form.append('font', params.file);
  if (params.name && params.name.trim()) {
    form.append('name', params.name.trim());
  }
  form.append('category', params.category);

  const res = await apiFetch(resolveApiUrl('/api/fonts'), {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonOrThrow<{ font: FontDto }>(res);
  return data.font;
}

export async function deleteCustomFont(fontId: string): Promise<void> {
  const res = await apiFetch(resolveApiUrl(`/api/fonts/${encodeURIComponent(fontId)}`), {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deletedId: string }>(res);
}

export interface CreateJobResponse {
  job: JobDto;
  compilationSummary: {
    pathCount: number;
    sheetCount: number;
    contentBoundsMm: { x: number; y: number; width: number; height: number } | null;
    autoAligned: boolean;
    nested?: boolean;
    nestingStats?: NestingStats | null;
  };
}

export async function createProductionJob(payload: CreateJobRequest): Promise<CreateJobResponse> {
  const res = await apiFetch(resolveApiUrl('/api/jobs'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  return parseJsonOrThrow<CreateJobResponse>(res);
}

export async function fetchJobs(status?: JobStatus): Promise<JobDto[]> {
  const query = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await apiFetch(resolveApiUrl(`/api/jobs${query}`), {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonOrThrow<{ jobs: JobDto[] }>(res);
  return data.jobs;
}

export async function updateProductionJob(
  jobId: string,
  payload: UpdateJobRequest
): Promise<JobDto> {
  const res = await apiFetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(payload),
  });
  const data = await parseJsonOrThrow<{ job: JobDto }>(res);
  return data.job;
}

export async function updateJobStatus(jobId: string, status: JobStatus): Promise<JobDto> {
  const res = await apiFetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}/status`), {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ status }),
  });
  const data = await parseJsonOrThrow<{ job: JobDto }>(res);
  return data.job;
}

export async function deleteProductionJob(jobId: string): Promise<void> {
  const res = await apiFetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}`), {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deletedId: string }>(res);
}

export interface GeneratedTapResponse {
  downloadFilename: string;
  lineCount: number;
  tapContent: string;
}

export async function generateJobTap(
  jobId: string,
  config: Partial<GCodeExporterConfig>,
  sheetNumber = 1
): Promise<GeneratedTapResponse> {
  const res = await apiFetch(
    resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}/tap?sheet=${sheetNumber}`),
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(config),
    }
  );
  return parseJsonOrThrow<GeneratedTapResponse>(res);
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  const res = await apiFetch(resolveApiUrl('/api/auth/status'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  return parseJsonOrThrow<AuthStatusResponse>(res);
}

export async function verifyWorkshopPin(
  pin: string
): Promise<{ token?: string; status: AuthStatusResponse }> {
  const res = await apiFetch(resolveApiUrl('/api/auth/verify'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ pin }),
  });
  const data = await parseJsonOrThrow<{
    ok: boolean;
    token?: string;
    status: AuthStatusResponse;
  }>(res);
  return { token: data.token, status: data.status };
}

export async function saveWorkshopPin(params: {
  currentPin?: string;
  newPin: string;
}): Promise<{ token?: string; status: AuthStatusResponse }> {
  const res = await apiFetch(resolveApiUrl('/api/auth/pin'), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(params),
  });
  const data = await parseJsonOrThrow<{ token?: string; status: AuthStatusResponse }>(res);
  return { token: data.token, status: data.status };
}

export async function disableWorkshopPin(currentPin: string): Promise<AuthStatusResponse> {
  const res = await apiFetch(resolveApiUrl('/api/auth/pin'), {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ currentPin }),
  });
  const data = await parseJsonOrThrow<{ status: AuthStatusResponse }>(res);
  return data.status;
}

export async function purgeCutJobs(olderThanDays: number): Promise<PurgeCutJobsResponse> {
  const res = await apiFetch(
    resolveApiUrl(`/api/jobs/cut?olderThanDays=${encodeURIComponent(String(olderThanDays))}`),
    {
      method: 'DELETE',
      headers: { Accept: 'application/json' },
    }
  );
  return parseJsonOrThrow<PurgeCutJobsResponse>(res);
}

export async function downloadDatabaseBackup(): Promise<string> {
  const res = await apiFetch(resolveApiUrl('/api/backup/export'), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) {
    await parseJsonOrThrow<unknown>(res);
  }
  const jsonText = await res.text();
  const dateStr = new Date().toISOString().slice(0, 10);
  const filename = `styro-board-studio-backup-${dateStr}.json`;
  triggerTextFileDownload(filename, jsonText, 'application/json;charset=utf-8');
  return filename;
}

export function getJobThumbnailUrl(
  jobId: string,
  sheetNumber = 1,
  cacheKey?: string
): string {
  const vParam = cacheKey ? `&v=${encodeURIComponent(cacheKey)}` : '';
  const token = getWorkshopToken();
  const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
  return resolveApiUrl(
    `/api/jobs/${encodeURIComponent(jobId)}/svg?dpi=90&preview=1&sheet=${sheetNumber}${vParam}${tokenParam}`
  );
}

export function getJobSvgDownloadUrl(jobId: string, dpi: '90' | '96', sheetNumber = 1): string {
  const token = getWorkshopToken();
  const tokenParam = token ? `&token=${encodeURIComponent(token)}` : '';
  return resolveApiUrl(
    `/api/jobs/${encodeURIComponent(jobId)}/svg?dpi=${dpi}&download=1&sheet=${sheetNumber}${tokenParam}`
  );
}

export function triggerTextFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/plain;charset=utf-8'
): void {
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(objectUrl);
}

