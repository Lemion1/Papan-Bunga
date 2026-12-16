import { useCallback, useEffect, useMemo, useState } from 'react';
import type { GCodeExporterConfig, JobDto, JobStatus } from '@styro/vector-engine';
import {
  deleteProductionJob,
  fetchJobs,
  generateJobTap,
  getJobSvgDownloadUrl,
  getJobThumbnailUrl,
  purgeCutJobs,
  triggerTextFileDownload,
  updateJobStatus,
} from '../api/clientApi';
import {
  GCodeSettingsPanel,
  loadSavedGCodeConfig,
  saveGCodeConfig,
} from './GCodeSettingsPanel';
import { TapPreviewModal } from './TapPreviewModal';

type FilterTab = 'all' | 'ready' | 'cut';
type PcDpiPreference = '90' | '96';

const PC_DPI_STORAGE_KEY = 'styro_pc_default_dpi_v1';
const PC_SHOW_TAP_STORAGE_KEY = 'styro_pc_show_tap_v2';

interface PcStationViewProps {
  onNavigateToEditor: () => void;
  onEditJob: (job: JobDto) => void;
  onDuplicateJob: (job: JobDto) => void;
}

interface PreviewModalState {
  customerName: string;
  downloadFilename: string;
  lineCount: number;
  tapContent: string;
}

function formatDateTimeId(isoString: string | null): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function loadDefaultDpi(): PcDpiPreference {
  if (typeof window === 'undefined') return '90';
  return window.localStorage.getItem(PC_DPI_STORAGE_KEY) === '96' ? '96' : '90';
}

function loadShowTapBeta(): boolean {
  if (typeof window === 'undefined') return true;
  return window.localStorage.getItem(PC_SHOW_TAP_STORAGE_KEY) !== '0';
}

export function PcStationView({
  onNavigateToEditor,
  onEditJob,
  onDuplicateJob,
}: PcStationViewProps) {
  const [jobs, setJobs] = useState<JobDto[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<FilterTab>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [autoRefresh, setAutoRefresh] = useState<boolean>(true);
  const [defaultDpi, setDefaultDpi] = useState<PcDpiPreference>(loadDefaultDpi);
  const [showTapBeta, setShowTapBeta] = useState<boolean>(loadShowTapBeta);
  const [gcodeConfig, setGcodeConfig] = useState<GCodeExporterConfig>(loadSavedGCodeConfig);
  const [busyJobId, setBusyJobId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showPurgePanel, setShowPurgePanel] = useState<boolean>(false);
  const [purging, setPurging] = useState<boolean>(false);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [tapModal, setTapModal] = useState<PreviewModalState | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [selectedSheetByJob, setSelectedSheetByJob] = useState<Record<string, number>>({});

  const loadJobs = useCallback(async (silent = false) => {
    if (!silent) {
      setStatus('loading');
    }
    setErrorMessage(null);
    try {
      const list = await fetchJobs();
      setJobs(list);
      setStatus('ready');
      setLastSyncedAt(new Date().toISOString());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal mengambil antrean pekerjaan';
      setErrorMessage(msg);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    void loadJobs(false);
  }, [loadJobs]);

  useEffect(() => {
    if (!autoRefresh) return;
    const timer = window.setInterval(() => {
      void loadJobs(true);
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, loadJobs]);

  const handleUpdateGcodeConfig = (next: GCodeExporterConfig) => {
    setGcodeConfig(next);
    saveGCodeConfig(next);
  };

  const handleChangeDefaultDpi = (dpi: PcDpiPreference) => {
    setDefaultDpi(dpi);
    window.localStorage.setItem(PC_DPI_STORAGE_KEY, dpi);
  };

  const handleToggleTapBeta = (enabled: boolean) => {
    setShowTapBeta(enabled);
    window.localStorage.setItem(PC_SHOW_TAP_STORAGE_KEY, enabled ? '1' : '0');
  };

  const handleDownloadAllSheets = (job: JobDto, totalSheets: number) => {
    setActionError(null);
    for (let sheet = 1; sheet <= totalSheets; sheet++) {
      window.setTimeout(() => {
        const link = document.createElement('a');
        link.href = getJobSvgDownloadUrl(job.id, defaultDpi, sheet);
        link.download = '';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, (sheet - 1) * 350);
    }
  };

  const handlePurgeCutJobs = async (olderThanDays: number) => {
    setPurging(true);
    setActionError(null);
    setActionMessage(null);
    try {
      const res = await purgeCutJobs(olderThanDays);
      setShowPurgePanel(false);
      await loadJobs(true);
      setActionMessage(
        res.deletedCount > 0
          ? `Berhasil membersihkan ${res.deletedCount} antrean yang sudah dipotong.`
          : 'Tidak ada antrean sudah dipotong yang memenuhi rentang waktu tersebut.'
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal membersihkan antrean lama.');
    } finally {
      setPurging(false);
    }
  };

  const counts = useMemo(() => {
    let ready = 0;
    let cut = 0;
    for (const job of jobs) {
      if (job.status === 'ready') ready++;
      else cut++;
    }
    return { total: jobs.length, ready, cut };
  }, [jobs]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return jobs.filter((job) => {
      if (filterTab === 'ready' && job.status !== 'ready') return false;
      if (filterTab === 'cut' && job.status !== 'cut') return false;
      if (!q) return true;
      return (
        job.customerName.toLowerCase().includes(q) ||
        job.eventDate.toLowerCase().includes(q) ||
        job.templateKey.toLowerCase().includes(q)
      );
    });
  }, [jobs, filterTab, searchQuery]);

  const handleToggleStatus = async (job: JobDto) => {
    const nextStatus: JobStatus = job.status === 'ready' ? 'cut' : 'ready';
    setBusyJobId(job.id);
    setActionError(null);
    try {
      const updated = await updateJobStatus(job.id, nextStatus);
      setJobs((prev) => prev.map((item) => (item.id === job.id ? updated : item)));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memperbarui status potong.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDownloadTap = async (job: JobDto, sheetNumber: number) => {
    setBusyJobId(job.id);
    setActionError(null);
    try {
      const generated = await generateJobTap(job.id, gcodeConfig, sheetNumber);
      triggerTextFileDownload(generated.downloadFilename, generated.tapContent);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghasilkan file .tap.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handlePreviewTap = async (job: JobDto, sheetNumber: number) => {
    setBusyJobId(job.id);
    setActionError(null);
    try {
      const generated = await generateJobTap(job.id, gcodeConfig, sheetNumber);
      setTapModal({
        customerName: `${job.customerName}${job.sheetCount > 1 ? ` (Lembar ${sheetNumber})` : ''}`,
        downloadFilename: generated.downloadFilename,
        lineCount: generated.lineCount,
        tapContent: generated.tapContent,
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal memuat pratinjau G-Code.');
    } finally {
      setBusyJobId(null);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    setBusyJobId(jobId);
    setActionError(null);
    try {
      await deleteProductionJob(jobId);
      setJobs((prev) => prev.filter((item) => item.id !== jobId));
      setConfirmDeleteId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus pekerjaan.');
    } finally {
      setBusyJobId(null);
    }
  };

  return (
    <div className="space-y-5">
      <section aria-labelledby="heading-stasiun-pc" className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div>
            <h2 id="heading-stasiun-pc" className="text-lg font-bold">
              Antrean Produksi Komputer CNC (/pc-station)
            </h2>
            <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Unduh file .svg siap potong sesuai versi Inkscape komputer bengkel.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5" role="group" aria-label="Pilih default DPI Inkscape">
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                DPI Inkscape:
              </span>
              <button
                type="button"
                aria-pressed={defaultDpi === '90'}
                onClick={() => handleChangeDefaultDpi('90')}
                className="segment-btn px-2.5 py-1.5 text-xs min-h-[38px]"
              >
                90 DPI (Lama)
              </button>
              <button
                type="button"
                aria-pressed={defaultDpi === '96'}
                onClick={() => handleChangeDefaultDpi('96')}
                className="segment-btn px-2.5 py-1.5 text-xs min-h-[38px]"
              >
                96 DPI (Baru)
              </button>
            </div>

            <label
              htmlFor="pc-auto-refresh"
              className="flex items-center gap-2 min-h-[44px] text-xs sm:text-sm font-medium"
            >
              <input
                id="pc-auto-refresh"
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                className="w-4 h-4"
              />
              <span>Auto-segarkan (30 dtk)</span>
            </label>

            <label
              htmlFor="pc-show-tap-beta"
              className="flex items-center gap-2 min-h-[44px] text-xs sm:text-sm font-medium"
            >
              <input
                id="pc-show-tap-beta"
                type="checkbox"
                checked={showTapBeta}
                onChange={(e) => handleToggleTapBeta(e.target.checked)}
                className="w-4 h-4"
              />
              <span>Tampilkan Export .tap</span>
            </label>

            <button
              type="button"
              onClick={() => void loadJobs(false)}
              disabled={status === 'loading'}
              className="btn-secondary px-4 py-2 text-xs sm:text-sm font-semibold"
            >
              {status === 'loading' ? 'Memuat...' : 'Segarkan Antrean'}
            </button>
          </div>
        </div>

        <div
          className="flex flex-col md:flex-row md:items-end justify-between gap-3 pt-3 border-t"
          style={{ borderColor: 'var(--border-panel)' }}
        >
          <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Filter status antrean">
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'all'}
              onClick={() => setFilterTab('all')}
              className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
            >
              Semua ({counts.total})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'ready'}
              onClick={() => setFilterTab('ready')}
              className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
            >
              Siap Potong ({counts.ready})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={filterTab === 'cut'}
              onClick={() => setFilterTab('cut')}
              className="segment-btn px-3.5 py-2 text-xs sm:text-sm"
            >
              Sudah Dipotong ({counts.cut})
            </button>

            {counts.cut > 0 && (
              <button
                type="button"
                onClick={() => setShowPurgePanel((prev) => !prev)}
                className="btn-secondary px-3 py-2 text-xs font-semibold"
              >
                {showPurgePanel ? 'Tutup Pembersih' : 'Bersihkan Sudah Dipotong'}
              </button>
            )}
          </div>

          <div className="w-full md:w-72">
            <label htmlFor="pc-search-jobs" className="block text-xs font-semibold mb-1" style={{ color: 'var(--text-muted)' }}>
              Cari Nama Pemesan / Tanggal
            </label>
            <input
              id="pc-search-jobs"
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Ketik nama pemesan atau YYYY-MM-DD"
              className="field-input text-sm"
            />
          </div>
        </div>

        {showPurgePanel && counts.cut > 0 && (
          <div
            className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              borderColor: 'var(--border-panel)',
            }}
          >
            <span className="font-semibold">
              Hapus riwayat antrean yang berstatus Sudah Dipotong untuk menghemat ruang disk:
            </span>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={purging}
                onClick={() => void handlePurgeCutJobs(7)}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
              >
                &gt; 7 Hari
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={() => void handlePurgeCutJobs(30)}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
              >
                &gt; 30 Hari
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={() => void handlePurgeCutJobs(0)}
                className="btn-danger px-3 py-1.5 text-xs font-bold"
              >
                Semua Sudah Dipotong
              </button>
              <button
                type="button"
                disabled={purging}
                onClick={() => setShowPurgePanel(false)}
                className="btn-secondary px-3 py-1.5 text-xs font-semibold"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {lastSyncedAt && (
          <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
            Sinkronisasi terakhir: {formatDateTimeId(lastSyncedAt)}
          </p>
        )}
      </section>

      {showTapBeta && (
        <GCodeSettingsPanel config={gcodeConfig} onChange={handleUpdateGcodeConfig} />
      )}

      {actionMessage && (
        <div
          role="status"
          className="rounded-xl border px-4 py-3 text-sm font-medium"
          style={{
            backgroundColor: 'var(--status-ok-bg)',
            color: 'var(--status-ok-text)',
            borderColor: 'var(--status-ok-border)',
          }}
        >
          {actionMessage}
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border px-4 py-3 text-sm font-medium"
          style={{
            backgroundColor: 'var(--status-err-bg)',
            color: 'var(--status-err-text)',
            borderColor: 'var(--status-err-border)',
          }}
        >
          {actionError}
        </div>
      )}

      {status === 'loading' && jobs.length === 0 && (
        <section className="surface-card p-6 text-center">
          <p role="status" className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
            Memuat daftar antrean pekerjaan CNC dari server...
          </p>
        </section>
      )}

      {status === 'error' && (
        <section
          role="alert"
          className="rounded-xl border p-5 space-y-3"
          style={{
            backgroundColor: 'var(--status-err-bg)',
            color: 'var(--status-err-text)',
            borderColor: 'var(--status-err-border)',
          }}
        >
          <p className="font-bold text-sm">
            Gagal terhubung ke antrean produksi ({errorMessage})
          </p>
          <p className="text-sm">
            Pastikan komputer server aktif di jaringan LAN bengkel lalu coba segarkan ulang.
          </p>
          <button
            type="button"
            onClick={() => void loadJobs(false)}
            className="btn-secondary px-4 py-2 text-sm font-semibold"
          >
            Coba Lagi
          </button>
        </section>
      )}

      {status === 'ready' && jobs.length === 0 && (
        <section className="surface-card p-6 space-y-3">
          <h3 className="text-base font-bold">Belum Ada Antrean Potong</h3>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Antrean masih kosong. Susun teks papan bunga di Editor HP atau browser lalu tekan{' '}
            <strong>Generate &amp; Kirim ke PC</strong> agar muncul otomatis di sini.
          </p>
          <button
            type="button"
            onClick={onNavigateToEditor}
            className="btn-primary px-4 py-2 text-sm font-bold"
          >
            Buka Editor Papan
          </button>
        </section>
      )}

      {status === 'ready' && jobs.length > 0 && filteredJobs.length === 0 && (
        <section className="surface-card p-6 space-y-2">
          <h3 className="text-base font-bold">Tidak Ada Pekerjaan yang Cocok</h3>
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Ubah filter status atau hapus kata kunci pencarian untuk melihat seluruh antrean.
          </p>
          <button
            type="button"
            onClick={() => {
              setFilterTab('all');
              setSearchQuery('');
            }}
            className="btn-secondary px-4 py-2 text-sm font-semibold"
          >
            Tampilkan Semua Antrean
          </button>
        </section>
      )}

      {filteredJobs.length > 0 && (
        <section aria-label="Daftar kartu antrean produksi" className="grid grid-cols-1 xl:grid-cols-2 gap-5">
          {filteredJobs.map((job) => {
            const isBusy = busyJobId === job.id;
            const isReady = job.status === 'ready';
            const isConfirmingDelete = confirmDeleteId === job.id;
            const totalSheets = Math.max(1, job.sheetCount || 1);
            const activeSheet = Math.min(totalSheets, Math.max(1, selectedSheetByJob[job.id] ?? 1));

            return (
              <article key={job.id} className="surface-card p-4 flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <h3 className="text-base font-bold break-words">{job.customerName}</h3>
                    <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                      Acara: {job.eventDate} | Lembaran: {job.boardWidthCm} x {job.boardHeightCm} cm
                      {totalSheets > 1 ? ` | ${totalSheets} Lembar` : ''}
                      {' | '}
                      {job.design.nesting?.enabled !== false
                        ? `Hemat Sterofoam (celah ${job.design.nesting?.partGapMm ?? 6} mm)`
                        : job.autoAlignOrigin
                          ? `Pola Desain (origin ${job.marginMm} mm)`
                          : 'Pola Desain'}
                    </p>
                  </div>

                  <span
                    className="rounded-md px-2.5 py-1 text-xs font-bold border shrink-0"
                    style={
                      isReady
                        ? {
                            backgroundColor: 'var(--status-warn-bg)',
                            color: 'var(--status-warn-text)',
                            borderColor: 'var(--status-warn-border)',
                          }
                        : {
                            backgroundColor: 'var(--status-ok-bg)',
                            color: 'var(--status-ok-text)',
                            borderColor: 'var(--status-ok-border)',
                          }
                    }
                  >
                    {isReady ? 'Siap Potong' : 'Sudah Dipotong'}
                  </span>
                </div>

                {totalSheets > 1 && (
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="tablist"
                    aria-label={`Pilih lembar untuk ${job.customerName}`}
                  >
                    {Array.from({ length: totalSheets }, (_, idx) => {
                      const sheetNum = idx + 1;
                      return (
                        <button
                          key={sheetNum}
                          type="button"
                          role="tab"
                          aria-selected={activeSheet === sheetNum}
                          onClick={() =>
                            setSelectedSheetByJob((prev) => ({ ...prev, [job.id]: sheetNum }))
                          }
                          className="segment-btn px-3 py-1.5 text-xs font-semibold min-h-[38px]"
                        >
                          Lembar {sheetNum}
                        </button>
                      );
                    })}
                  </div>
                )}

                <div
                  className="w-full aspect-[2/1] rounded-lg border overflow-hidden flex items-center justify-center p-2"
                  style={{
                    backgroundColor: '#FFFFFF',
                    borderColor: 'var(--border-strong)',
                  }}
                >
                  <img
                    src={getJobThumbnailUrl(job.id, activeSheet, job.updatedAt)}
                    width={400}
                    height={200}
                    alt={`Pratinjau vektor garis potong papan ${job.customerName} lembar ${activeSheet}`}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="flex flex-wrap gap-2">
                  {showTapBeta && (
                    <>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDownloadTap(job, activeSheet)}
                        className="btn-primary px-4 py-2 text-xs sm:text-sm font-bold"
                      >
                        {isBusy
                          ? 'Memproses...'
                          : `Download .tap (Docado)${totalSheets > 1 ? ` L${activeSheet}` : ''}`}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handlePreviewTap(job, activeSheet)}
                        className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
                      >
                        Pratinjau .tap
                      </button>
                    </>
                  )}

                  <a
                    href={getJobSvgDownloadUrl(job.id, defaultDpi, activeSheet)}
                    download
                    className={`${showTapBeta ? 'btn-secondary font-semibold' : 'btn-primary font-bold'} inline-flex items-center justify-center px-4 py-2 text-xs sm:text-sm no-underline`}
                  >
                    Download .svg ({defaultDpi} DPI){totalSheets > 1 ? ` L${activeSheet}` : ''}
                  </a>

                  {totalSheets > 1 && (
                    <button
                      type="button"
                      onClick={() => handleDownloadAllSheets(job, totalSheets)}
                      className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
                    >
                      Download Semua ({totalSheets} Lembar)
                    </button>
                  )}
                </div>

                <div
                  className="pt-3 border-t flex flex-wrap items-center justify-between gap-2"
                  style={{ borderColor: 'var(--border-panel)' }}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onEditJob(job)}
                      className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
                    >
                      Edit Desain
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => onDuplicateJob(job)}
                      className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
                    >
                      Duplikat
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleStatus(job)}
                      className="btn-secondary px-3.5 py-2 text-xs sm:text-sm font-semibold"
                    >
                      {isReady ? 'Tandai Sudah Dipotong' : 'Kembalikan ke Siap Potong'}
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {!isConfirmingDelete ? (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(job.id)}
                        className="btn-danger px-3 py-2 text-xs font-semibold"
                      >
                        Hapus
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleDeleteJob(job.id)}
                          className="btn-danger px-3 py-2 text-xs font-bold"
                        >
                          Yakin Hapus
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="btn-secondary px-3 py-2 text-xs font-semibold"
                        >
                          Batal
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {job.cutAt && (
                  <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                    Dipotong pada: {formatDateTimeId(job.cutAt)}
                  </p>
                )}
              </article>
            );
          })}
        </section>
      )}

      {tapModal && (
        <TapPreviewModal
          customerName={tapModal.customerName}
          downloadFilename={tapModal.downloadFilename}
          lineCount={tapModal.lineCount}
          tapContent={tapModal.tapContent}
          onClose={() => setTapModal(null)}
        />
      )}
    </div>
  );
}
