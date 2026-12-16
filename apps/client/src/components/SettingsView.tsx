import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { AppUpdateInfoDto, AuthStatusResponse, FontDto } from '@styro/vector-engine';
import {
  clearWorkshopToken,
  disableWorkshopPin,
  fetchAuthStatus,
  saveWorkshopPin,
  setWorkshopToken,
} from '../api/clientApi';
import { FontManagerView } from './FontManagerView';
import { SystemHealthView } from './SystemHealthView';

export type SettingsSubTab = 'fonts' | 'security' | 'server';

interface SettingsViewProps {
  initialSubTab?: SettingsSubTab;
  fonts: FontDto[];
  fontsStatus: 'loading' | 'ready' | 'error';
  fontsError: string | null;
  onRefreshFonts: () => Promise<FontDto[]>;
  updateInfo: AppUpdateInfoDto | null;
  onUpdateInfoRefreshed: (info: AppUpdateInfoDto) => void;
  onServerUrlChanged: () => void;
  onLockNow: () => void;
}

export function SettingsView({
  initialSubTab = 'fonts',
  fonts,
  fontsStatus,
  fontsError,
  onRefreshFonts,
  updateInfo,
  onUpdateInfoRefreshed,
  onServerUrlChanged,
  onLockNow,
}: SettingsViewProps) {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(false);
  const [currentPin, setCurrentPin] = useState<string>('');
  const [newPin, setNewPin] = useState<string>('');
  const [disablePinInput, setDisablePinInput] = useState<string>('');
  const [pinSaving, setPinSaving] = useState<boolean>(false);
  const [pinFeedback, setPinFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(
    null
  );

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const loadAuthStatus = useCallback(async () => {
    setAuthLoading(true);
    try {
      const status = await fetchAuthStatus();
      setAuthStatus(status);
    } catch {
      setAuthStatus(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'security') {
      void loadAuthStatus();
    }
  }, [subTab, loadAuthStatus]);

  const handleSavePin = async (event: FormEvent) => {
    event.preventDefault();
    setPinFeedback(null);
    if (!/^\d{4,6}$/.test(newPin.trim())) {
      setPinFeedback({ kind: 'error', text: 'PIN baru harus berupa 4 hingga 6 angka.' });
      return;
    }

    setPinSaving(true);
    try {
      const result = await saveWorkshopPin({
        currentPin: authStatus?.pinEnabled ? currentPin.trim() : undefined,
        newPin: newPin.trim(),
      });
      if (result.token) {
        setWorkshopToken(result.token);
      }
      setAuthStatus(result.status);
      setCurrentPin('');
      setNewPin('');
      setPinFeedback({
        kind: 'ok',
        text: 'PIN bengkel berhasil disimpan. Perangkat lain wajib memasukkan PIN ini saat membuka aplikasi.',
      });
    } catch (err) {
      setPinFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan PIN bengkel.',
      });
    } finally {
      setPinSaving(false);
    }
  };

  const handleDisablePin = async (event: FormEvent) => {
    event.preventDefault();
    setPinFeedback(null);
    setPinSaving(true);
    try {
      const updated = await disableWorkshopPin(disablePinInput.trim());
      clearWorkshopToken();
      setAuthStatus(updated);
      setDisablePinInput('');
      setPinFeedback({
        kind: 'ok',
        text: 'PIN bengkel dimatikan. Semua akses kembali terbuka tanpa PIN.',
      });
    } catch (err) {
      setPinFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal mematikan PIN bengkel.',
      });
    } finally {
      setPinSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <section className="surface-card p-3 sm:p-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Menu pengaturan">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'fonts'}
            onClick={() => setSubTab('fonts')}
            className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
          >
            Koleksi Font ({fonts.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'security'}
            onClick={() => setSubTab('security')}
            className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
          >
            Keamanan PIN
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'server'}
            onClick={() => setSubTab('server')}
            className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
          >
            Server &amp; Update
          </button>
        </div>
      </section>

      {subTab === 'fonts' && (
        <FontManagerView
          fonts={fonts}
          status={fontsStatus}
          errorMessage={fontsError}
          onRefreshFonts={onRefreshFonts}
        />
      )}

      {subTab === 'security' && (
        <section aria-labelledby="heading-keamanan-pin" className="surface-card p-5 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="heading-keamanan-pin" className="text-lg font-bold">
                PIN Keamanan Bengkel
              </h2>
              <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Kunci Editor, Antrean PC, dan upload font dengan PIN 4-6 angka agar hosting online
                tidak bisa dibuka atau dihapus orang luar.
              </p>
            </div>

            <span
              className="rounded-md px-2.5 py-1 text-xs font-bold border"
              style={
                authStatus?.pinEnabled
                  ? {
                      backgroundColor: 'var(--status-ok-bg)',
                      color: 'var(--status-ok-text)',
                      borderColor: 'var(--status-ok-border)',
                    }
                  : {
                      backgroundColor: 'var(--bg-subtle)',
                      color: 'var(--text-primary)',
                      borderColor: 'var(--border-panel)',
                    }
              }
            >
              {authLoading
                ? 'Memeriksa...'
                : authStatus?.pinEnabled
                  ? authStatus.pinSource === 'env'
                    ? 'PIN Aktif (Environment Server)'
                    : 'PIN Aktif'
                  : 'PIN Belum Diaktifkan'}
            </span>
          </div>

          {typeof window !== 'undefined' &&
            window.location.protocol === 'https:' &&
            authStatus &&
            !authStatus.pinEnabled && (
              <div
                role="status"
                className="rounded-lg border px-3.5 py-2.5 text-xs font-medium"
                style={{
                  backgroundColor: 'var(--status-warn-bg)',
                  color: 'var(--status-warn-text)',
                  borderColor: 'var(--status-warn-border)',
                }}
              >
                Peringatan hosting publik: Aplikasi berjalan lewat HTTPS tanpa PIN aktif. Aktifkan
                PIN di bawah (atau atur <code className="font-mono">WORKSHOP_PIN</code> di server)
                agar antrean bengkel tidak dapat dibuka atau diubah pihak luar.
              </div>
            )}

          {pinFeedback && (
            <div
              role={pinFeedback.kind === 'error' ? 'alert' : 'status'}
              className="rounded-lg border px-3.5 py-2.5 text-sm font-medium"
              style={
                pinFeedback.kind === 'ok'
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
              {pinFeedback.text}
            </div>
          )}

          {authStatus?.pinSource === 'env' ? (
            <div
              className="rounded-lg border p-3.5 text-sm space-y-2"
              style={{
                backgroundColor: 'var(--bg-subtle)',
                borderColor: 'var(--border-panel)',
              }}
            >
              <p>
                PIN saat ini dikunci lewat variabel environment server (<code className="font-mono">WORKSHOP_PIN</code>).
              </p>
              <button
                type="button"
                onClick={onLockNow}
                className="btn-secondary px-4 py-2 text-xs font-semibold"
              >
                Kunci Perangkat Ini Sekarang
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <form
                onSubmit={(e) => void handleSavePin(e)}
                className="rounded-xl border p-4 space-y-3"
                style={{ borderColor: 'var(--border-panel)' }}
                noValidate
              >
                <h3 className="text-sm font-bold">
                  {authStatus?.pinEnabled ? 'Ganti PIN Bengkel' : 'Aktifkan PIN Bengkel'}
                </h3>

                {authStatus?.pinEnabled && (
                  <div>
                    <label htmlFor="pin-current-input" className="block text-xs font-semibold mb-1">
                      PIN Saat Ini
                    </label>
                    <input
                      id="pin-current-input"
                      type="password"
                      inputMode="numeric"
                      maxLength={6}
                      value={currentPin}
                      onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="Masukkan PIN lama"
                      className="field-input font-mono"
                    />
                  </div>
                )}

                <div>
                  <label htmlFor="pin-new-input" className="block text-xs font-semibold mb-1">
                    PIN Baru (4-6 Angka)
                  </label>
                  <input
                    id="pin-new-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={6}
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Contoh: 123456"
                    className="field-input font-mono"
                  />
                </div>

                <button
                  type="submit"
                  disabled={pinSaving}
                  className="btn-primary px-4 py-2 text-xs sm:text-sm font-bold"
                >
                  {pinSaving ? 'Menyimpan...' : authStatus?.pinEnabled ? 'Simpan PIN Baru' : 'Aktifkan PIN'}
                </button>
              </form>

              {authStatus?.pinEnabled && (
                <form
                  onSubmit={(e) => void handleDisablePin(e)}
                  className="rounded-xl border p-4 space-y-3 flex flex-col justify-between"
                  style={{ borderColor: 'var(--border-panel)' }}
                  noValidate
                >
                  <div className="space-y-3">
                    <h3 className="text-sm font-bold">Matikan PIN atau Kunci Sesi</h3>
                    <div>
                      <label
                        htmlFor="pin-disable-input"
                        className="block text-xs font-semibold mb-1"
                      >
                        Konfirmasi PIN Saat Ini untuk Mematikan
                      </label>
                      <input
                        id="pin-disable-input"
                        type="password"
                        inputMode="numeric"
                        maxLength={6}
                        value={disablePinInput}
                        onChange={(e) =>
                          setDisablePinInput(e.target.value.replace(/\D/g, '').slice(0, 6))
                        }
                        placeholder="Masukkan PIN saat ini"
                        className="field-input font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="submit"
                      disabled={pinSaving}
                      className="btn-danger px-4 py-2 text-xs font-bold"
                    >
                      Matikan PIN
                    </button>
                    <button
                      type="button"
                      onClick={onLockNow}
                      className="btn-secondary px-4 py-2 text-xs font-semibold"
                    >
                      Kunci Layar Sekarang
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}
        </section>
      )}

      {subTab === 'server' && (
        <SystemHealthView
          updateInfo={updateInfo}
          onUpdateInfoRefreshed={onUpdateInfoRefreshed}
          onServerUrlChanged={onServerUrlChanged}
        />
      )}
    </div>
  );
}
