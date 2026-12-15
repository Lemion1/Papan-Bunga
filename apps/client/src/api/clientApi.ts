import type {
  CreateJobRequest,
  FontCategory,
  FontDto,
  HealthCheckResponse,
  JobDto,
} from '@styro/vector-engine';

const SERVER_URL_STORAGE_KEY = 'styro_server_base_url';

export function getApiBaseUrl(): string {
  if (typeof window === 'undefined') {
    return '';
  }
  const saved = window.localStorage.getItem(SERVER_URL_STORAGE_KEY);
  return saved ? saved.replace(/\/+$/, '') : '';
}

export function resolveApiUrl(relativePath: string): string {
  const base = getApiBaseUrl();
  return `${base}${relativePath}`;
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
