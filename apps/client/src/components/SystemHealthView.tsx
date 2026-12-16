import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  DPI_PX_PER_MM,
  VECTOR_ENGINE_VERSION,
  type AppUpdateInfoDto,
  type HealthCheckResponse,
} from '@styro/vector-engine';
import {
  CLIENT_APP_VERSION,
  CLIENT_APP_VERSION_CODE,
  applyAppUpdate,
  clearApiBaseUrl,
  downloadDatabaseBackup,
  fetchAppUpdateInfo,
  fetchHealth,
  getApiBaseUrl,
  isAppUpdateAvailable,
  isNativeCapacitorApp,
  resolveApiUrl,
  setApiBaseUrl,
  testServerConnection,
} from '../api/clientApi';

type FetchState =
  | { kind: 'loading' }
  | { kind: 'ready'; data: HealthCheckResponse; checkedAt: string }
  | { kind: 'error'; message: string; checkedAt: string };

interface SystemHealthViewProps {
  onServerUrlChanged?: () => void;
  updateInfo?: AppUpdateInfoDto | null;
  onUpdateInfoRefreshed?: (info: AppUpdateInfoDto) => void;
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

export function SystemHealthView({
  onServerUrlChanged,
  updateInfo: externalUpdateInfo,
  onUpdateInfoRefreshed,
}: SystemHealthViewProps) {
  const [healthState, setHealthState] = useState<FetchState>({ kind: 'loading' });
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [serverUrlInput, setServerUrlInput] = useState<string>(() => getApiBaseUrl());
  const [activeServerUrl, setActiveServerUrl] = useState<string>(() => getApiBaseUrl());
  const [savingUrl, setSavingUrl] = useState<boolean>(false);
  const [urlFeedback, setUrlFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const [localUpdateInfo, setLocalUpdateInfo] = useState<AppUpdateInfoDto | null>(
    externalUpdateInfo ?? null
  );
  const [checkingUpdate, setCheckingUpdate] = useState<boolean>(false);
  const [updateCheckError, setUpdateCheckError] = useState<string | null>(null);
  const [backingUp, setBackingUp] = useState<boolean>(false);
  const [backupFeedback, setBackupFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );

  const effectiveUpdateInfo = externalUpdateInfo ?? localUpdateInfo;
  const hasNewUpdate = isAppUpdateAvailable(effectiveUpdateInfo);

  const isNative = isNativeCapacitorApp();

  const handleDownloadBackup = async () => {
    setBackingUp(true);
    setBackupFeedback(null);
    try {
      const filename = await downloadDatabaseBackup();
      setBackupFeedback({
        kind: 'ok',
        text: `Cadangan data berhasil diunduh (${filename}).`,
      });
    } catch (err) {
      setBackupFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengunduh cadangan data.',
      });
    } finally {
      setBackingUp(false);
    }
  };

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateCheckError(null);
    try {
      const info = await fetchAppUpdateInfo();
      setLocalUpdateInfo(info);
      onUpdateInfoRefreshed?.(info);
    } catch (err) {
      setUpdateCheckError(
        err instanceof Error ? err.message : 'Gagal memeriksa pembaruan dari server.'
      );
    } finally {
      setCheckingUpdate(false);
    }
  }, [onUpdateInfoRefreshed]);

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

  const handleSaveServerUrl = async (event: FormEvent) => {
    event.preventDefault();
    setUrlFeedback(null);
    setSavingUrl(true);

    try {
      const { normalizedUrl, health } = await testServerConnection(serverUrlInput);
      setApiBaseUrl(normalizedUrl);
      setActiveServerUrl(normalizedUrl);
      setServerUrlInput(normalizedUrl);
      setHealthState({
        kind: 'ready',
        data: health,
        checkedAt: new Date().toISOString(),
      });
      setUrlFeedback({
        kind: 'ok',
        text: normalizedUrl
          ? `Tersimpan dan terhubung ke ${normalizedUrl}. Koleksi font workshop sedang disinkronkan.`
          : 'Kembali ke mode proxy lokal browser dan terhubung ke server.',
      });
      onServerUrlChanged?.();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menghubungi URL server tersebut.';
      setUrlFeedback({
        kind: 'error',
        text: msg,
      });
    } finally {
      setSavingUrl(false);
    }
  };

  const handleResetToLocalProxy = () => {
    clearApiBaseUrl();
    setServerUrlInput('');
    setActiveServerUrl('');
    setUrlFeedback({
      kind: 'ok',
      text: 'URL server direset ke proxy lokal browser (/api).',
    });
    void checkHealth(true);
    onServerUrlChanged?.();
  };

  const handleCopyLanUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl(null), 2000);
    } catch {
      setCopiedUrl(null);
    }
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="heading-pengaturan-server" className="surface-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id="heading-pengaturan-server" className="text-lg font-bold">
              Pengaturan URL Server Workshop (Android LAN / Domain)
            </h2>
            <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Pada aplikasi Android (.apk), masukkan alamat IP LAN komputer produksi (contoh:{' '}
              <code className="font-mono">http://192.168.1.13:3001</code>) atau domain HTTPS server
              Anda.
            </p>
          </div>

          <span
            className="rounded-md px-2.5 py-1 text-xs font-semibold"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {isNative ? 'Platform: Aplikasi Android (Capacitor)' : 'Platform: Browser Web'}
          </span>
        </div>

        <form onSubmit={(e) => void handleSaveServerUrl(e)} className="space-y-3" noValidate>
          <div>
            <label htmlFor="server-url-input" className="block text-sm font-semibold mb-1">
              Alamat Server Backend (Kosongkan untuk proxy lokal di browser PC)
            </label>
            <input
              id="server-url-input"
              type="url"
              value={serverUrlInput}
              onChange={(e) => setServerUrlInput(e.target.value)}
              placeholder="http://192.168.1.13:3001 atau https://studio.domain-anda.com"
              className="field-input font-mono text-sm"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              disabled={savingUrl}
              className="btn-primary px-4 py-2 text-sm font-bold"
            >
              {savingUrl ? 'Menguji Koneksi...' : 'Simpan & Uji Koneksi'}
            </button>

            <button
              type="button"
              onClick={() => setServerUrlInput('http://10.0.2.2:3001')}
              className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
            >
              Isi Emulator Android (10.0.2.2:3001)
            </button>

            <button
              type="button"
              onClick={handleResetToLocalProxy}
              className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
            >
              Reset ke Proxy Lokal
            </button>
          </div>
        </form>

        <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
          Target API aktif saat ini: {activeServerUrl || '(Proxy Lokal /api)'}
        </p>

        {urlFeedback && (
          <div
            role={urlFeedback.kind === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className="rounded-lg border px-3.5 py-2.5 text-sm font-medium"
            style={
              urlFeedback.kind === 'ok'
                ? {
                    backgroundColor: 'var(--status-ok-bg)',
                    color: 'var(--status-ok-text)',
                    borderColor: 'var(--status-ok-border)',
                  }
                : {
                    backgroundColor: 'var(--status-err-bg)',
                    color: 'var(--status-err-text)',
                    borderColor: 'var(--status-err-border)',
                  }
            }
          >
            {urlFeedback.text}
          </div>
        )}
      </section>

      <section aria-labelledby="heading-update-aplikasi" className="surface-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 id="heading-update-aplikasi" className="text-lg font-bold">
              Versi Aplikasi &amp; Pembaruan
            </h2>
            <p className="text-sm mt-0.5 font-mono" style={{ color: 'var(--text-muted)' }}>
              Terpasang: v{CLIENT_APP_VERSION} (Build {CLIENT_APP_VERSION_CODE})
              {effectiveUpdateInfo
                ? ` | Terbaru di server: v${effectiveUpdateInfo.latestVersion} (Build ${effectiveUpdateInfo.latestVersionCode})`
                : ''}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={checkingUpdate}
              onClick={() => void handleCheckUpdate()}
              className="btn-secondary px-4 py-2 text-xs sm:text-sm font-semibold"
            >
              {checkingUpdate ? 'Memeriksa...' : 'Cek Pembaruan'}
            </button>

            {!isNative &&
              effectiveUpdateInfo?.apkAvailable &&
              effectiveUpdateInfo.downloadApkUrl && (
                <a
                  href={resolveApiUrl(effectiveUpdateInfo.downloadApkUrl)}
                  download={effectiveUpdateInfo.apkFilename ?? 'styro-board-studio.apk'}
                  className="btn-primary inline-flex items-center px-4 py-2 text-xs sm:text-sm font-bold no-underline"
                >
                  Download APK (v{effectiveUpdateInfo.latestVersion})
                </a>
              )}

            {hasNewUpdate && effectiveUpdateInfo && isNative && effectiveUpdateInfo.apkAvailable && (
              <button
                type="button"
                onClick={() => applyAppUpdate(effectiveUpdateInfo)}
                className="btn-primary px-4 py-2 text-xs sm:text-sm font-bold"
              >
                Update Aplikasi (v{effectiveUpdateInfo.latestVersion})
              </button>
            )}
          </div>
        </div>

        {updateCheckError && (
          <div
            role="alert"
            className="rounded-lg border px-3 py-2 text-sm"
            style={{
              backgroundColor: 'var(--status-err-bg)',
              color: 'var(--status-err-text)',
              borderColor: 'var(--status-err-border)',
            }}
          >
            {updateCheckError}
          </div>
        )}

        {!updateCheckError && effectiveUpdateInfo && hasNewUpdate && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border p-3.5 text-sm space-y-1"
            style={{
              backgroundColor: 'var(--status-warn-bg)',
              color: 'var(--status-warn-text)',
              borderColor: 'var(--status-warn-border)',
            }}
          >
            <p className="font-bold">
              Pembaruan v{effectiveUpdateInfo.latestVersion} tersedia
              {effectiveUpdateInfo.apkSizeBytes
                ? ` (${(effectiveUpdateInfo.apkSizeBytes / (1024 * 1024)).toFixed(2)} MB)`
                : ''}
            </p>
            <p className="text-xs">{effectiveUpdateInfo.releaseNotes}</p>
            {isNative && !effectiveUpdateInfo.apkAvailable && (
              <p className="text-xs font-semibold">
                File .apk terbaru belum dibangun di komputer server.
              </p>
            )}
          </div>
        )}

        {!updateCheckError && effectiveUpdateInfo && !hasNewUpdate && (
          <div
            role="status"
            className="rounded-lg border px-3 py-2 text-sm font-medium"
            style={{
              backgroundColor: 'var(--status-ok-bg)',
              color: 'var(--status-ok-text)',
              borderColor: 'var(--status-ok-border)',
            }}
          >
            Aplikasi sudah menggunakan versi terbaru (v{CLIENT_APP_VERSION}).
          </div>
        )}

        <div
          className="pt-3 border-t flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          style={{ borderColor: 'var(--border-panel)' }}
        >
          <div>
            <h3 className="text-sm font-bold">Cadangan Data Bengkel (Backup JSON)</h3>
            <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Unduh salinan daftar font dan seluruh riwayat antrean pekerjaan untuk arsip atau
              pindah server.
            </p>
          </div>
          <button
            type="button"
            disabled={backingUp}
            onClick={() => void handleDownloadBackup()}
            className="btn-secondary px-4 py-2 text-xs sm:text-sm font-semibold shrink-0"
          >
            {backingUp ? 'Menyiapkan...' : 'Unduh Cadangan Data'}
          </button>
        </div>

        {backupFeedback && (
          <div
            role={backupFeedback.kind === 'error' ? 'alert' : 'status'}
            className="rounded-lg border px-3 py-2 text-xs font-medium"
            style={
              backupFeedback.kind === 'ok'
                ? {
                    backgroundColor: 'var(--status-ok-bg)',
                    color: 'var(--status-ok-text)',
                    borderColor: 'var(--status-ok-border)',
                  }
                : {
                    backgroundColor: 'var(--status-err-bg)',
                    color: 'var(--status-err-text)',
                    borderColor: 'var(--status-err-border)',
                  }
            }
          >
            {backupFeedback.text}
          </div>
        )}
      </section>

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
                  Pastikan server berjalan di port 3001 dengan perintah{' '}
                  <code className="font-mono font-semibold">npm run dev</code> dan alamat URL server
                  di atas sudah sesuai, lalu tekan Periksa Ulang Koneksi.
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
            Rincian Server, Alamat LAN, &amp; Database SQLite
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
            <div className="space-y-4 text-sm">
              <dl className="space-y-3">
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

              {healthState.data.networkUrls && healthState.data.networkUrls.length > 0 && (
                <div
                  className="pt-3 border-t space-y-2"
                  style={{ borderColor: 'var(--border-panel)' }}
                >
                  <p className="text-xs font-bold">
                    Alamat LAN Server (salin ke Aplikasi Android):
                  </p>
                  <ul className="space-y-2">
                    {healthState.data.networkUrls.map((url) => (
                      <li
                        key={url}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-lg p-2"
                        style={{ backgroundColor: 'var(--bg-subtle)' }}
                      >
                        <code className="font-mono text-xs break-all">{url}</code>
                        <button
                          type="button"
                          onClick={() => void handleCopyLanUrl(url)}
                          className="btn-secondary px-3 py-1 text-xs font-semibold"
                        >
                          {copiedUrl === url ? 'Tersalin' : 'Salin IP'}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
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
