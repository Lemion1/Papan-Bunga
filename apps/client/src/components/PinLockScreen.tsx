import { useState, type FormEvent } from 'react';
import type { AppUpdateInfoDto } from '@styro/vector-engine';
import {
  getApiBaseUrl,
  isNativeCapacitorApp,
  resolveApiUrl,
  setApiBaseUrl,
  setWorkshopToken,
  testServerConnection,
  verifyWorkshopPin,
} from '../api/clientApi';

interface PinLockScreenProps {
  updateInfo?: AppUpdateInfoDto | null;
  onUnlocked: () => void;
  onServerUrlUpdated: () => void;
}

export function PinLockScreen({
  updateInfo,
  onUnlocked,
  onServerUrlUpdated,
}: PinLockScreenProps) {
  const [pinInput, setPinInput] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [showServerConfig, setShowServerConfig] = useState<boolean>(false);
  const [serverUrlInput, setServerUrlInput] = useState<string>(() => getApiBaseUrl());
  const [testingUrl, setTestingUrl] = useState<boolean>(false);
  const [urlFeedback, setUrlFeedback] = useState<string | null>(null);

  const handleSubmitPin = async (event: FormEvent) => {
    event.preventDefault();
    const cleaned = pinInput.trim();
    if (!/^\d{4,6}$/.test(cleaned)) {
      setErrorMessage('Masukkan 4 hingga 6 angka PIN bengkel.');
      return;
    }

    setVerifying(true);
    setErrorMessage(null);
    try {
      const result = await verifyWorkshopPin(cleaned);
      if (result.token) {
        setWorkshopToken(result.token);
      }
      setPinInput('');
      onUnlocked();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'PIN bengkel salah.');
    } finally {
      setVerifying(false);
    }
  };

  const handleSaveUrl = async (event: FormEvent) => {
    event.preventDefault();
    setTestingUrl(true);
    setUrlFeedback(null);
    setErrorMessage(null);
    try {
      const { normalizedUrl } = await testServerConnection(serverUrlInput);
      setApiBaseUrl(normalizedUrl);
      setServerUrlInput(normalizedUrl);
      setUrlFeedback(`Terhubung ke ${normalizedUrl || 'server lokal'}.`);
      onServerUrlUpdated();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Gagal menghubungi server tersebut.');
    } finally {
      setTestingUrl(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8">
      <section
        aria-labelledby="heading-pin-lock"
        className="surface-card w-full max-w-md p-6 space-y-5"
      >
        <div className="flex items-start gap-3">
          <span className="brand-badge" aria-hidden="true">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.1"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <rect x="4" y="11" width="16" height="9" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          </span>
          <div className="space-y-1">
            <h1 id="heading-pin-lock" className="text-xl font-bold">
              PIN Keamanan Bengkel
            </h1>
            <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
              Masukkan PIN bengkel (4-6 angka) untuk mengakses Editor Papan, Antrean PC, dan
              koleksi font.
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmitPin(e)} className="space-y-3" noValidate>
          <div>
            <label htmlFor="workshop-pin-input" className="block text-sm font-semibold mb-1">
              PIN Bengkel
            </label>
            <input
              id="workshop-pin-input"
              type="password"
              inputMode="numeric"
              autoComplete="current-password"
              maxLength={6}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="Contoh: 123456"
              className="field-input font-mono text-lg tracking-widest text-center"
            />
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg border px-3 py-2 text-sm font-medium"
              style={{
                backgroundColor: 'var(--status-err-bg)',
                color: 'var(--status-err-text)',
                borderColor: 'var(--status-err-border)',
              }}
            >
              {errorMessage}
            </div>
          )}

          {urlFeedback && (
            <div
              role="status"
              className="rounded-lg border px-3 py-2 text-xs font-medium"
              style={{
                backgroundColor: 'var(--status-ok-bg)',
                color: 'var(--status-ok-text)',
                borderColor: 'var(--status-ok-border)',
              }}
            >
              {urlFeedback}
            </div>
          )}

          <button
            type="submit"
            disabled={verifying}
            className="btn-primary w-full px-5 py-2.5 text-sm font-bold"
          >
            {verifying ? 'Memeriksa PIN...' : 'Buka Akses Bengkel'}
          </button>
        </form>

        {!isNativeCapacitorApp() && updateInfo?.apkAvailable && updateInfo.downloadApkUrl && (
          <div className="pt-3 border-t space-y-2" style={{ borderColor: 'var(--border-panel)' }}>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold">Unduh Aplikasi Android (.apk)</span>
              <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                v{updateInfo.latestVersion}
                {updateInfo.apkSizeBytes
                  ? ` | ${(updateInfo.apkSizeBytes / (1024 * 1024)).toFixed(2)} MB`
                  : ''}
              </span>
            </div>
            <a
              href={resolveApiUrl(updateInfo.downloadApkUrl)}
              download={updateInfo.apkFilename ?? 'styro-board-studio.apk'}
              className="btn-primary w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold no-underline"
            >
              Download APK Android
            </a>
          </div>
        )}

        <div className="pt-3 border-t space-y-3" style={{ borderColor: 'var(--border-panel)' }}>
          <button
            type="button"
            onClick={() => setShowServerConfig((prev) => !prev)}
            className="btn-secondary w-full px-3 py-2 text-xs font-semibold"
          >
            {showServerConfig ? 'Tutup Pengaturan URL Server' : 'Ubah URL Server'}
          </button>

          {showServerConfig && (
            <form onSubmit={(e) => void handleSaveUrl(e)} className="space-y-2" noValidate>
              <label htmlFor="lock-server-url" className="block text-xs font-semibold">
                Alamat Server (Kosongkan untuk domain/proxy saat ini)
              </label>
              <input
                id="lock-server-url"
                type="url"
                value={serverUrlInput}
                onChange={(e) => setServerUrlInput(e.target.value)}
                placeholder="https://domain-bengkel.com atau http://192.168.1.13:3001"
                className="field-input font-mono text-xs"
              />
              <button
                type="submit"
                disabled={testingUrl}
                className="btn-secondary w-full px-3 py-2 text-xs font-semibold"
              >
                {testingUrl ? 'Menghubungkan...' : 'Simpan & Tes Koneksi'}
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
