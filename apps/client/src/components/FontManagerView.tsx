import { useRef, useState, type FormEvent } from 'react';
import type { FontCategory, FontDto } from '@styro/vector-engine';
import { deleteCustomFont, uploadFontFile } from '../api/clientApi';

interface FontManagerViewProps {
  fonts: FontDto[];
  status: 'loading' | 'ready' | 'error';
  errorMessage: string | null;
  onRefreshFonts: () => Promise<FontDto[]>;
}

const CATEGORY_LABELS: Record<FontCategory, string> = {
  block: 'Balok',
  script: 'Script Sambung',
  serif: 'Serif',
  custom: 'Kustom Workshop',
};

function formatFileSizeKb(bytes: number): string {
  if (bytes <= 0) return '0 KB';
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function FontManagerView({
  fonts,
  status,
  errorMessage,
  onRefreshFonts,
}: FontManagerViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [customName, setCustomName] = useState<string>('');
  const [category, setCategory] = useState<FontCategory>('custom');
  const [uploading, setUploading] = useState<boolean>(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const isMultiFile = selectedFiles.length > 1;

  const handleUpload = async (event: FormEvent) => {
    event.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    if (selectedFiles.length === 0) {
      setActionError('Pilih satu atau beberapa file font .ttf / .otf terlebih dahulu.');
      return;
    }

    setUploading(true);
    const uploadedNames: string[] = [];
    const failedMessages: string[] = [];

    try {
      for (const file of selectedFiles) {
        try {
          const created = await uploadFontFile({
            file,
            name: isMultiFile ? undefined : customName,
            category,
          });
          uploadedNames.push(created.name);
        } catch (err) {
          const detail = err instanceof Error ? err.message : 'Gagal mengunggah';
          failedMessages.push(`${file.name}: ${detail}`);
        }
      }

      if (uploadedNames.length > 0) {
        setActionSuccess(
          `${uploadedNames.length} font berhasil ditambahkan (${uploadedNames.join(', ')}) dan langsung siap dipakai di Editor.`
        );
        setSelectedFiles([]);
        setCustomName('');
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        await onRefreshFonts();
      }

      if (failedMessages.length > 0) {
        setActionError(failedMessages.join(' | '));
      }
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (font: FontDto) => {
    setActionError(null);
    setActionSuccess(null);
    setDeletingId(font.id);

    try {
      await deleteCustomFont(font.id);
      setActionSuccess(`Font "${font.name}" telah dihapus dari koleksi workshop.`);
      await onRefreshFonts();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Gagal menghapus font.');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section aria-labelledby="heading-upload-font" className="surface-card p-4 sm:p-5 space-y-4">
        <div>
          <h2 id="heading-upload-font" className="text-base sm:text-lg font-bold">
            Unggah Font Workshop (.ttf / .otf)
          </h2>
          <p className="text-sm mt-0.5" style={{ color: 'var(--text-muted)' }}>
            Pilih satu atau banyak file font sekaligus (misalnya Playbill, Bernard MT Condensed,
            Franklin Gothic Heavy, atau Sandler milik bengkel Anda) agar langsung tersedia di HP
            dan PC produksi.
          </p>
        </div>

        <form onSubmit={(e) => void handleUpload(e)} className="space-y-4" noValidate>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <span className="block text-sm font-semibold mb-1">
                Pilih File Font (.ttf atau .otf, bisa banyak)
              </span>
              <input
                ref={fileInputRef}
                id="font-file-input"
                type="file"
                accept=".ttf,.otf"
                multiple
                onChange={(e) => setSelectedFiles(Array.from(e.target.files ?? []))}
                className="sr-only"
              />
              <label htmlFor="font-file-input" className="file-picker-box">
                <span className="file-picker-pill">
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M12 16V4" />
                    <path d="m7 9 5-5 5 5" />
                    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                  </svg>
                  <span>Pilih File Font</span>
                </span>
                <span
                  className="text-xs sm:text-sm truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {selectedFiles.length === 0
                    ? 'Belum ada file (.ttf / .otf)'
                    : selectedFiles.length === 1
                      ? selectedFiles[0]!.name
                      : `${selectedFiles.length} file dipilih`}
                </span>
              </label>
              {selectedFiles.length > 1 && (
                <p className="text-xs font-mono mt-1" style={{ color: 'var(--text-muted)' }}>
                  {selectedFiles.map((f) => f.name).join(', ')}
                </p>
              )}
            </div>

            <div>
              <label htmlFor="font-name-input" className="block text-sm font-semibold mb-1">
                Nama Tampilan (Opsional, 1 File)
              </label>
              <input
                id="font-name-input"
                type="text"
                disabled={isMultiFile}
                value={isMultiFile ? '' : customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={
                  isMultiFile
                    ? 'Otomatis memakai nama asli tiap font'
                    : 'Otomatis dari nama font jika kosong'
                }
                className="field-input"
              />
            </div>

            <div>
              <label htmlFor="font-category-select" className="block text-sm font-semibold mb-1">
                Kategori Font
              </label>
              <select
                id="font-category-select"
                value={category}
                onChange={(e) => setCategory(e.target.value as FontCategory)}
                className="field-input"
              >
                <option value="block">Balok (Huruf Besar / Bridge)</option>
                <option value="script">Script Sambung (Weld Script)</option>
                <option value="serif">Serif / Klasik</option>
                <option value="custom">Kustom Workshop</option>
              </select>
            </div>
          </div>

          {actionError && (
            <div
              role="alert"
              className="rounded-lg border px-3 py-2.5 text-sm font-medium"
              style={{
                backgroundColor: 'var(--status-err-bg)',
                color: 'var(--status-err-text)',
                borderColor: 'var(--status-err-border)',
              }}
            >
              {actionError}
            </div>
          )}

          {actionSuccess && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-lg border px-3 py-2.5 text-sm font-medium"
              style={{
                backgroundColor: 'var(--status-ok-bg)',
                color: 'var(--status-ok-text)',
                borderColor: 'var(--status-ok-border)',
              }}
            >
              {actionSuccess}
            </div>
          )}

          <button
            type="submit"
            disabled={uploading}
            className="btn-primary px-5 py-2.5 text-sm font-bold"
          >
            {uploading
              ? 'Mengunggah & Memvalidasi Font...'
              : selectedFiles.length > 1
                ? `Unggah ${selectedFiles.length} Font Workshop`
                : 'Unggah Font Workshop'}
          </button>
        </form>
      </section>

      <section aria-labelledby="heading-daftar-font" className="surface-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="heading-daftar-font" className="text-base sm:text-lg font-bold">
            Daftar Font Tersedia ({fonts.length})
          </h2>
          <button
            type="button"
            onClick={() => void onRefreshFonts()}
            disabled={status === 'loading'}
            className="btn-secondary px-3.5 py-2 text-sm font-semibold"
          >
            {status === 'loading' ? 'Memuat...' : 'Segarkan Daftar'}
          </button>
        </div>

        {status === 'loading' && fonts.length === 0 && (
          <p role="status" className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Memuat daftar font workshop dari server...
          </p>
        )}

        {status === 'error' && (
          <div
            role="alert"
            className="rounded-lg border p-3.5 text-sm space-y-2"
            style={{
              backgroundColor: 'var(--status-err-bg)',
              color: 'var(--status-err-text)',
              borderColor: 'var(--status-err-border)',
            }}
          >
            <p className="font-bold">Gagal mengambil daftar font ({errorMessage})</p>
            <p>Pastikan server backend aktif di port 3001 lalu tekan Segarkan Daftar.</p>
          </div>
        )}

        {status === 'ready' && fonts.length === 0 && (
          <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
            Belum ada file font tersimpan di server. Unggah file .ttf atau .otf melalui formulir di
            atas untuk mulai memakai editor.
          </p>
        )}

        {fonts.length > 0 && (
          <ul className="divide-y" style={{ borderColor: 'var(--border-panel)' }}>
            {fonts.map((font) => (
              <li
                key={font.id}
                className="py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                style={{ borderColor: 'var(--border-panel)' }}
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm sm:text-base">{font.name}</span>
                    <span
                      className="rounded px-2 py-0.5 text-xs font-semibold"
                      style={{
                        backgroundColor: 'var(--bg-subtle)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {CATEGORY_LABELS[font.category]}
                    </span>
                    {font.isBuiltin && (
                      <span
                        className="rounded px-2 py-0.5 text-xs font-semibold"
                        style={{
                          backgroundColor: 'var(--accent-soft-bg)',
                          color: 'var(--accent-soft-text)',
                        }}
                      >
                        Bawaan
                      </span>
                    )}
                  </div>
                  <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                    {font.originalName} | {font.format.toUpperCase()} |{' '}
                    {formatFileSizeKb(font.fileSize)}
                  </p>
                </div>

                {!font.isBuiltin && (
                  <button
                    type="button"
                    disabled={deletingId === font.id}
                    onClick={() => void handleDelete(font)}
                    className="btn-danger px-3.5 py-2 text-xs font-semibold self-start sm:self-center"
                  >
                    {deletingId === font.id ? 'Menghapus...' : 'Hapus Font'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
