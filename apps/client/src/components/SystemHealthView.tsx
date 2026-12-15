import { useCallback, useEffect, useState } from 'react';
import {
  DPI_PX_PER_MM,
  VECTOR_ENGINE_VERSION,
  type HealthCheckResponse,
} from '@styro/vector-engine';
import { fetchHealth } from '../api/clientApi';

type FetchState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: HealthCheckResponse; checkedAt: string }
  | { kind: 'error'; message: string; checkedAt: string };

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

export function SystemHealthView() {
  const [healthState, setHealthState] = useState<FetchState>({ kind: 'loading' });
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);

  const checkHealth = useCallback(async (manualTrigger = false) => {
    if (manualTrigger) {
      setIsRefreshing(true);
    } else {
      setHealthState({ kind: 'loading' });
    }

    try {
      const payload = await fetchHealth();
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

  return (
    <div className="space-y-6">
      <section aria-labelledby="heading-status-utama" className="surface-card p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-2">
            <h2 id="heading-status-utama" className="text-lg font-bold">
              Status Kesiapan Sistem
            </h2>

            {healthState.kind === 'loading' && (
              <p
                role="status"
                aria-live="polite"
                className="text-sm font-medium"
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
                  className="inline-block rounded-md px-3 py-1 text-sm font-bold border"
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
                className="rounded-lg p-3 border space-y-1"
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
                  <code className="font-mono font-semibold">npm run dev</code>, lalu tekan Periksa
                  Ulang Koneksi.
                </p>
              </div>
            )}
          </div>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => void checkHealth(true)}
              disabled={healthState.kind === 'loading' || isRefreshing}
              className="btn-primary w-full sm:w-auto px-5 py-2.5 text-sm font-bold"
            >
              {isRefreshing || healthState.kind === 'loading'
                ? 'Memeriksa...'
                : 'Periksa Ulang Koneksi'}
            </button>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section aria-labelledby="heading-rincian-db" className="surface-card p-5 space-y-4">
          <h2
            id="heading-rincian-db"
            className="text-base font-bold border-b pb-2"
            style={{ borderColor: 'var(--border-panel)' }}
          >
            Rincian Server &amp; Database SQLite
          </h2>

          {healthState.kind === 'loading' && (
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Memuat parameter penyimpanan SQLite...
            </p>
          )}

          {healthState.kind === 'error' && (
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Rincian SQLite menunggu server aktif kembali.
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
            </dl>
          )}
        </section>

        <section
          aria-labelledby="heading-tabel-kalibrasi"
          className="surface-card p-5 space-y-4"
        >
          <h2
            id="heading-tabel-kalibrasi"
            className="text-base font-bold border-b pb-2"
            style={{ borderColor: 'var(--border-panel)' }}
          >
            Tabel Produksi &amp; Kalibrasi DPI Inkscape
          </h2>

          {healthState.kind === 'ready' && (
            <div className="space-y-3 text-sm">
              <div
                className="rounded-lg p-3 flex justify-between font-semibold"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <span>Koleksi Font (fonts)</span>
                <span className="font-mono">
                  {healthState.data.database.tables.fontsCount} terdaftar
                </span>
              </div>

              <div
                className="rounded-lg p-3 space-y-1"
                style={{ backgroundColor: 'var(--bg-subtle)' }}
              >
                <div className="flex justify-between font-semibold">
                  <span>Antrean Potong (jobs)</span>
                  <span className="font-mono">
                    {healthState.data.database.tables.jobsCount} total (
                    {healthState.data.database.tables.readyJobsCount} siap potong)
                  </span>
                </div>
                {healthState.data.database.tables.jobsCount === 0 && (
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Belum ada antrean potong tersimpan. Kirim desain dari tab Editor Papan.
                  </p>
                )}
              </div>
            </div>
          )}

          <div
            className="pt-2 border-t space-y-2 text-sm"
            style={{ borderColor: 'var(--border-panel)' }}
          >
            <div className="flex justify-between">
              <span style={{ color: 'var(--text-muted)' }}>Vector Engine</span>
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
    </div>
  );
}
