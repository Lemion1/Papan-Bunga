import { useCallback, useEffect, useState } from 'react';
import {
  DPI_PX_PER_MM,
  VECTOR_ENGINE_VERSION,
  type HealthCheckResponse,
} from '@styro/vector-engine';

type ThemeMode = 'light' | 'dark';

type FetchState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: HealthCheckResponse; checkedAt: string }
  | { kind: 'error'; message: string; checkedAt: string };

const THEME_STORAGE_KEY = 'styro_theme_mode';

function getInitialTheme(): ThemeMode {
  if (typeof window === 'undefined') {
    return 'light';
  }
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === 'dark' || saved === 'light') {
    return saved;
  }
  return 'light';
}

function formatTimeId(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return isoString;
  }
  return date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [healthState, setHealthState] = useState<FetchState>({ kind: 'loading' });
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const checkHealth = useCallback(async (manualTrigger = false) => {
    if (manualTrigger) {
      setIsRefreshing(true);
    } else {
      setHealthState({ kind: 'loading' });
    }

    try {
      const response = await fetch('/api/health', {
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`Respons server HTTP ${response.status}`);
      }

      const payload = (await response.json()) as HealthCheckResponse;
      setHealthState({
        kind: 'ready',
        data: payload,
        checkedAt: new Date().toISOString(),
      });
    } catch (err) {
      const detail =
        err instanceof Error ? err.message : 'Tidak dapat menghubungi endpoint /api/health';
      setHealthState({
        kind: 'error',
        message: detail,
        checkedAt: new Date().toISOString(),
      });
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void checkHealth(false);
  }, [checkHealth]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="border-b-2"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-panel)',
        }}
      >
        <div className="max-w-4xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
              Styro Board Studio
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Diagnostik kesiapan server workshop, database SQLite, dan modul vektor CNC
            </p>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-pressed={theme === 'dark'}
            className="btn-secondary min-h-[44px] px-4 py-2 rounded-md text-sm font-semibold"
          >
            {theme === 'light' ? 'Aktifkan Tema Gelap' : 'Aktifkan Tema Terang'}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 space-y-6">
        <section
          aria-labelledby="heading-status-utama"
          className="rounded-md border-2 p-5"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-panel)',
          }}
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-2">
              <h2 id="heading-status-utama" className="text-lg font-bold">
                Status Kesiapan Sistem
              </h2>

              {healthState.kind === 'loading' && (
                <p
                  role="status"
                  aria-live="polite"
                  className="text-base font-medium"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Memeriksa koneksi ke server API dan database SQLite...
                </p>
              )}

              {healthState.kind === 'ready' && (
                <div className="space-y-1.5">
                  <div
                    role="status"
                    aria-live="polite"
                    className="inline-block rounded px-3 py-1 text-sm font-bold border-2"
                    style={{
                      backgroundColor: 'var(--status-ok-bg)',
                      color: 'var(--status-ok-text)',
                      borderColor: 'var(--status-ok-border)',
                    }}
                  >
                    TERHUBUNG: Server &amp; Database Siap
                  </div>
                  <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                    Pemeriksaan terakhir pukul {formatTimeId(healthState.checkedAt)} WIB. Server
                    aktif selama {healthState.data.uptimeSeconds} detik.
                  </p>
                </div>
              )}

              {healthState.kind === 'error' && (
                <div
                  role="alert"
                  className="rounded p-3 border-2 space-y-1"
                  style={{
                    backgroundColor: 'var(--status-err-bg)',
                    color: 'var(--status-err-text)',
                    borderColor: 'var(--status-err-border)',
                  }}
                >
                  <p className="text-sm font-bold">
                    GAGAL TERHUBUNG: Backend server belum merespons ({healthState.message})
                  </p>
                  <p className="text-sm">
                    Pastikan proses backend berjalan di port 3001 dengan perintah{' '}
                    <code className="font-mono font-semibold">npm run dev</code> pada terminal root,
                    lalu tekan tombol Periksa Ulang Koneksi.
                  </p>
                </div>
              )}
            </div>

            <div className="shrink-0">
              <button
                type="button"
                onClick={() => void checkHealth(true)}
                disabled={healthState.kind === 'loading' || isRefreshing}
                className="btn-primary w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-md text-sm font-bold"
              >
                {isRefreshing || healthState.kind === 'loading'
                  ? 'Memeriksa...'
                  : 'Periksa Ulang Koneksi'}
              </button>
            </div>
          </div>
        </section>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section
            aria-labelledby="heading-rincian-db"
            className="rounded-md border-2 p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-panel)',
            }}
          >
            <h2 id="heading-rincian-db" className="text-base font-bold border-b pb-2" style={{ borderColor: 'var(--border-panel)' }}>
              Rincian Server &amp; Database SQLite
            </h2>

            {healthState.kind === 'loading' && (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Memuat parameter penyimpanan SQLite...
              </p>
            )}

            {healthState.kind === 'error' && (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Rincian SQLite belum dapat ditampilkan karena koneksi ke{' '}
                <code className="font-mono">/api/health</code> terputus.
              </p>
            )}

            {healthState.kind === 'ready' && (
              <dl className="space-y-3 text-sm">
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt style={{ color: 'var(--text-muted)' }}>Layanan API</dt>
                  <dd className="font-mono font-semibold">{healthState.data.service}</dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt style={{ color: 'var(--text-muted)' }}>Driver SQLite</dt>
                  <dd className="font-mono font-semibold">{healthState.data.database.driver}</dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt style={{ color: 'var(--text-muted)' }}>Mode Jurnal</dt>
                  <dd className="font-mono font-semibold uppercase">
                    {healthState.data.database.journalMode}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt style={{ color: 'var(--text-muted)' }}>Lokasi File Database</dt>
                  <dd className="font-mono font-semibold break-all">
                    {healthState.data.database.path}
                  </dd>
                </div>
                <div className="flex flex-col sm:flex-row sm:justify-between gap-1">
                  <dt style={{ color: 'var(--text-muted)' }}>Waktu Server</dt>
                  <dd className="font-mono">
                    {formatTimeId(healthState.data.timestamp)} WIB
                  </dd>
                </div>
              </dl>
            )}
          </section>

          <section
            aria-labelledby="heading-tabel-kalibrasi"
            className="rounded-md border-2 p-5 space-y-4"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: 'var(--border-panel)',
            }}
          >
            <h2 id="heading-tabel-kalibrasi" className="text-base font-bold border-b pb-2" style={{ borderColor: 'var(--border-panel)' }}>
              Tabel Produksi &amp; Kalibrasi DPI Inkscape
            </h2>

            {healthState.kind === 'loading' && (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Membaca jumlah baris tabel fonts dan jobs...
              </p>
            )}

            {healthState.kind === 'error' && (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                Status tabel produksi menunggu server aktif kembali.
              </p>
            )}

            {healthState.kind === 'ready' && (
              <div className="space-y-4 text-sm">
                <div
                  className="rounded p-3 space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div className="flex justify-between font-semibold">
                    <span>Tabel Koleksi Font (fonts)</span>
                    <span className="font-mono">
                      {healthState.data.database.tables.fontsCount} terdaftar
                    </span>
                  </div>
                  {healthState.data.database.tables.fontsCount === 0 && (
                    <p style={{ color: 'var(--text-muted)' }}>
                      Koleksi font masih kosong pada instalasi awal. Font bawaan dan unggahan{' '}
                      <code className="font-mono">.ttf/.otf</code> akan ditambahkan pada Fase 3.
                    </p>
                  )}
                </div>

                <div
                  className="rounded p-3 space-y-1"
                  style={{ backgroundColor: 'var(--bg-subtle)' }}
                >
                  <div className="flex justify-between font-semibold">
                    <span>Tabel Antrean Potong (jobs)</span>
                    <span className="font-mono">
                      {healthState.data.database.tables.jobsCount} total (
                      {healthState.data.database.tables.readyJobsCount} siap potong)
                    </span>
                  </div>
                  {healthState.data.database.tables.jobsCount === 0 && (
                    <p style={{ color: 'var(--text-muted)' }}>
                      Belum ada antrean desain papan bunga. Kiriman file{' '}
                      <code className="font-mono">.svg</code> dari editor HP akan masuk ke tabel
                      ini.
                    </p>
                  )}
                </div>
              </div>
            )}

            <div className="pt-2 border-t space-y-2 text-sm" style={{ borderColor: 'var(--border-panel)' }}>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Modul Shared Vector Engine</span>
                <span className="font-mono font-semibold">v{VECTOR_ENGINE_VERSION}</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Legacy Inkscape 90 DPI</span>
                <span className="font-mono">1 mm = {DPI_PX_PER_MM.inkscape_90} px</span>
              </div>
              <div className="flex justify-between">
                <span style={{ color: 'var(--text-muted)' }}>Modern Inkscape 96 DPI</span>
                <span className="font-mono">1 mm = {DPI_PX_PER_MM.inkscape_96} px</span>
              </div>
            </div>
          </section>
        </div>
      </main>

      <footer
        className="border-t py-4 px-4 text-xs"
        style={{
          borderColor: 'var(--border-panel)',
          color: 'var(--text-muted)',
        }}
      >
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row sm:justify-between gap-2">
          <span>Styro Board Studio Fase 1 (Monorepo &amp; SQLite Foundation)</span>
          <span>
            Status desain: Draft tanpa arahan visual (draft without direction) | Dial: ENERGY 1 /
            RHYTHM 1 / MOTION 1
          </span>
        </div>
      </footer>
    </div>
  );
}
