import { Capacitor } from '@capacitor/core';
import type {
  CreateJobRequest,
  FontCategory,
  FontDto,
  GCodeExporterConfig,
  HealthCheckResponse,
  JobDto,
  JobStatus,
} from '@styro/vector-engine';

const SERVER_URL_STORAGE_KEY = 'styro_server_base_url';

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

export async function testServerConnection(rawUrl: string): Promise<{
  normalizedUrl: string;
  health: HealthCheckResponse;
}> {
  const normalizedUrl = normalizeServerUrl(rawUrl);
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 6000);

  try {
    const target = `${normalizedUrl}/api/health`;
    const res = await fetch(target, {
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
      const errBody = (await response.json()) as { error?: string };
      throw new Error(errBody.error || `Permintaan gagal (HTTP ${response.status})`);
    }
    throw new Error(`Permintaan gagal (HTTP ${response.status})`);
  }

  return (await response.json()) as T;
}

export async function fetchHealth(): Promise<HealthCheckResponse> {
  const res = await fetch(resolveApiUrl('/api/health'), {
    headers: { Accept: 'application/json' },
  });
  return parseJsonOrThrow<HealthCheckResponse>(res);
}

export async function fetchFonts(): Promise<FontDto[]> {
  const res = await fetch(resolveApiUrl('/api/fonts'), {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonOrThrow<{ fonts: FontDto[] }>(res);
  return data.fonts;
}

export async function fetchFontBinary(font: FontDto): Promise<ArrayBuffer> {
  const res = await fetch(resolveApiUrl(font.url));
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

  const res = await fetch(resolveApiUrl('/api/fonts'), {
    method: 'POST',
    body: form,
  });
  const data = await parseJsonOrThrow<{ font: FontDto }>(res);
  return data.font;
}

export async function deleteCustomFont(fontId: string): Promise<void> {
  const res = await fetch(resolveApiUrl(`/api/fonts/${encodeURIComponent(fontId)}`), {
    method: 'DELETE',
  });
  await parseJsonOrThrow<{ deletedId: string }>(res);
}

export interface CreateJobResponse {
  job: JobDto;
  compilationSummary: {
    pathCount: number;
    contentBoundsMm: { x: number; y: number; width: number; height: number } | null;
    autoAligned: boolean;
  };
}

export async function createProductionJob(payload: CreateJobRequest): Promise<CreateJobResponse> {
  const res = await fetch(resolveApiUrl('/api/jobs'), {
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
  const res = await fetch(resolveApiUrl(`/api/jobs${query}`), {
    headers: { Accept: 'application/json' },
  });
  const data = await parseJsonOrThrow<{ jobs: JobDto[] }>(res);
  return data.jobs;
}

export async function updateJobStatus(jobId: string, status: JobStatus): Promise<JobDto> {
  const res = await fetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}/status`), {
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
  const res = await fetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}`), {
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
  config: Partial<GCodeExporterConfig>
): Promise<GeneratedTapResponse> {
  const res = await fetch(resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}/tap`), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(config),
  });
  return parseJsonOrThrow<GeneratedTapResponse>(res);
}

export function getJobThumbnailUrl(jobId: string): string {
  return resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}/svg?dpi=90&preview=1`);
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

