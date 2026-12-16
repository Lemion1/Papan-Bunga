import { useEffect, useState, type FormEvent } from 'react';
import type { BoardDesignSpec, JobDto, TemplateKey } from '@styro/vector-engine';
import {
  createProductionJob,
  getJobSvgDownloadUrl,
  updateProductionJob,
  type CreateJobResponse,
} from '../api/clientApi';

export interface EditingJobMeta {
  id: string;
  customerName: string;
  eventDate: string;
  templateKey: TemplateKey;
}

interface SubmitJobPanelProps {
  design: BoardDesignSpec;
  templateKey: TemplateKey;
  editingJob: EditingJobMeta | null;
  prefillCustomerName?: string | null;
  onJobCreated?: () => void;
  onJobUpdated: (job: JobDto) => void;
  onCancelEdit: () => void;
  onOpenPcStation: () => void;
}

function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function SubmitJobPanel({
  design,
  templateKey,
  editingJob,
  prefillCustomerName,
  onJobCreated,
  onJobUpdated,
  onCancelEdit,
  onOpenPcStation,
}: SubmitJobPanelProps) {
  const [customerName, setCustomerName] = useState<string>(
    editingJob?.customerName ?? prefillCustomerName ?? ''
  );
  const [eventDate, setEventDate] = useState<string>(editingJob?.eventDate ?? getTodayIsoDate);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<CreateJobResponse | null>(null);
  const [lastUpdatedJob, setLastUpdatedJob] = useState<JobDto | null>(null);

  useEffect(() => {
    setErrorMessage(null);
    setLastResult(null);
    setLastUpdatedJob(null);
    if (editingJob) {
      setCustomerName(editingJob.customerName);
      setEventDate(editingJob.eventDate);
    } else if (prefillCustomerName) {
      setCustomerName(prefillCustomerName);
      setEventDate(getTodayIsoDate());
    } else {
      setCustomerName('');
      setEventDate(getTodayIsoDate());
    }
  }, [editingJob?.id, prefillCustomerName]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setErrorMessage(null);

    if (!customerName.trim()) {
      setErrorMessage('Isi Nama Pemesan atau Label Papan terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      if (editingJob) {
        const updated = await updateProductionJob(editingJob.id, {
          customerName: customerName.trim(),
          eventDate,
          templateKey: editingJob.templateKey,
          design,
        });
        setLastUpdatedJob(updated);
        setLastResult(null);
        onJobUpdated(updated);
      } else {
        const response = await createProductionJob({
          customerName: customerName.trim(),
          eventDate,
          templateKey,
          design,
        });
        setLastResult(response);
        setLastUpdatedJob(null);
        setCustomerName('');
        onJobCreated?.();
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal mengirim pekerjaan ke server PC.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAsNew = async () => {
    setErrorMessage(null);
    if (!customerName.trim()) {
      setErrorMessage('Isi Nama Pemesan atau Label Papan terlebih dahulu.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await createProductionJob({
        customerName: customerName.trim(),
        eventDate,
        templateKey,
        design,
      });
      setLastResult(response);
      setLastUpdatedJob(null);
      onJobCreated?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Gagal menyimpan sebagai antrean baru.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="kirim-ke-pc"
      aria-labelledby="heading-kirim-pc"
      className="surface-card p-4 space-y-4"
    >
      <div>
        <h2 id="heading-kirim-pc" className="text-base font-bold">
          {editingJob
            ? `Simpan Perubahan Desain: ${editingJob.customerName}`
            : 'Simpan & Kirim ke Antrean PC Produksi'}
        </h2>
        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
          {editingJob
            ? 'Perubahan akan langsung memperbarui file .svg (90 DPI & 96 DPI) pada antrean PC yang sama.'
            : 'Server akan menyimpan file .svg murni skala 1:1 (90 DPI dan 96 DPI) siap dibuka di Inkscape PC bengkel.'}
        </p>
      </div>

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" noValidate>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label htmlFor="job-customer-name" className="block text-sm font-semibold mb-1">
              Nama Pemesan / Label Papan
            </label>
            <input
              id="job-customer-name"
              type="text"
              required
              maxLength={160}
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
              placeholder="Contoh: Papan Duka Cita Kiriman PT Maju"
              className="field-input"
            />
          </div>

          <div>
            <label htmlFor="job-event-date" className="block text-sm font-semibold mb-1">
              Tanggal Acara
            </label>
            <input
              id="job-event-date"
              type="date"
              required
              value={eventDate}
              onChange={(e) => setEventDate(e.target.value)}
              className="field-input font-mono"
            />
          </div>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-lg border px-3 py-2.5 text-sm font-medium"
            style={{
              backgroundColor: 'var(--status-err-bg)',
              color: 'var(--status-err-text)',
              borderColor: 'var(--status-err-border)',
            }}
          >
            {errorMessage}
          </div>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="btn-primary w-full px-5 py-3 text-base font-bold"
        >
          {submitting
            ? editingJob
              ? 'Menyimpan Perubahan ke PC...'
              : 'Membuat SVG & Mengirim ke PC...'
            : editingJob
              ? 'Simpan Perubahan ke Antrean PC'
              : 'Generate & Kirim ke PC'}
        </button>

        {editingJob && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleSaveAsNew()}
              className="btn-secondary px-3 py-2 text-xs sm:text-sm font-semibold"
            >
              Simpan Sebagai Antrean Baru
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={onCancelEdit}
              className="btn-secondary px-3 py-2 text-xs sm:text-sm font-semibold"
            >
              Selesai / Buat Desain Baru
            </button>
          </div>
        )}
      </form>

      {lastUpdatedJob && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border p-3.5 space-y-2.5 text-sm"
          style={{
            backgroundColor: 'var(--status-ok-bg)',
            color: 'var(--status-ok-text)',
            borderColor: 'var(--status-ok-border)',
          }}
        >
          <p className="font-bold">
            Perubahan Tersimpan: {lastUpdatedJob.customerName} ({lastUpdatedJob.eventDate})
          </p>
          <p className="text-xs">
            Lembaran {lastUpdatedJob.boardWidthCm} x {lastUpdatedJob.boardHeightCm} cm |{' '}
            {lastUpdatedJob.sheetCount} lembar diperbarui otomatis.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={getJobSvgDownloadUrl(
                lastUpdatedJob.id,
                design.dpiMode === 'inkscape_96' ? '96' : '90',
                1
              )}
              download
              className="btn-secondary inline-flex items-center px-3 py-1.5 text-xs font-semibold no-underline"
            >
              Unduh .svg ({design.dpiMode === 'inkscape_96' ? '96 DPI' : '90 DPI'})
            </a>
            <button
              type="button"
              onClick={onOpenPcStation}
              className="btn-secondary px-3 py-1.5 text-xs font-semibold"
            >
              Lihat Antrean PC
            </button>
          </div>
        </div>
      )}

      {lastResult && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border p-3.5 space-y-2.5 text-sm"
          style={{
            backgroundColor: 'var(--status-ok-bg)',
            color: 'var(--status-ok-text)',
            borderColor: 'var(--status-ok-border)',
          }}
        >
          <p className="font-bold">
            Terkirim ke Antrean PC: {lastResult.job.customerName} ({lastResult.job.eventDate})
          </p>
          <p className="text-xs">
            Lembaran {lastResult.job.boardWidthCm} x {lastResult.job.boardHeightCm} cm |{' '}
            {lastResult.compilationSummary.pathCount} potongan tersimpan ({lastResult.compilationSummary.sheetCount} lembar)
            {lastResult.compilationSummary.nested &&
            lastResult.compilationSummary.nestingStats?.nestedBoundsMm ? (
              <>
                {' '}
                | Lembar 1:{' '}
                {(lastResult.compilationSummary.nestingStats.nestedBoundsMm.width / 10).toFixed(1)}{' '}
                x{' '}
                {(lastResult.compilationSummary.nestingStats.nestedBoundsMm.height / 10).toFixed(1)}{' '}
                cm
              </>
            ) : null}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <a
              href={getJobSvgDownloadUrl(
                lastResult.job.id,
                design.dpiMode === 'inkscape_96' ? '96' : '90',
                1
              )}
              download
              className="btn-secondary inline-flex items-center px-3 py-1.5 text-xs font-semibold no-underline"
            >
              Unduh .svg ({design.dpiMode === 'inkscape_96' ? '96 DPI' : '90 DPI'})
            </a>
            <button
              type="button"
              onClick={onOpenPcStation}
              className="btn-secondary px-3 py-1.5 text-xs font-semibold"
            >
              Lihat Antrean PC
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
