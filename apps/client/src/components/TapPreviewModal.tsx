import { useEffect, useState } from 'react';
import { triggerTextFileDownload } from '../api/clientApi';

interface TapPreviewModalProps {
  customerName: string;
  downloadFilename: string;
  lineCount: number;
  tapContent: string;
  onClose: () => void;
}

const MAX_PREVIEW_LINES = 250;

export function TapPreviewModal({
  customerName,
  downloadFilename,
  lineCount,
  tapContent,
  onClose,
}: TapPreviewModalProps) {
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const allLines = tapContent.split('\n');
  const isTruncated = allLines.length > MAX_PREVIEW_LINES;
  const previewText = isTruncated
    ? `${allLines.slice(0, MAX_PREVIEW_LINES).join('\n')}\n... (${allLines.length - MAX_PREVIEW_LINES} baris lanjutan tersedia saat diunduh)`
    : tapContent;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(tapContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.72)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="tap-preview-title"
        className="surface-card w-full max-w-2xl max-h-[85vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-3"
          style={{ borderColor: 'var(--border-panel)' }}
        >
          <div>
            <h2 id="tap-preview-title" className="text-base font-bold">
              Pratinjau G-Code (.tap): {customerName}
            </h2>
            <p className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              {downloadFilename} | {lineCount} baris perintah CNC
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary px-3 py-1.5 text-xs font-semibold"
          >
            Tutup (Esc)
          </button>
        </div>

        <div className="p-4 overflow-auto flex-1">
          <pre
            className="rounded-lg p-3 text-xs font-mono overflow-x-auto leading-relaxed"
            style={{
              backgroundColor: 'var(--bg-subtle)',
              color: 'var(--text-primary)',
            }}
          >
            {previewText}
          </pre>
        </div>

        <div
          className="px-4 py-3 border-t flex flex-wrap items-center justify-end gap-2"
          style={{ borderColor: 'var(--border-panel)' }}
        >
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="btn-secondary px-4 py-2 text-xs sm:text-sm font-semibold"
          >
            {copied ? 'Tersalin ke Clipboard' : 'Salin G-Code'}
          </button>
          <button
            type="button"
            onClick={() => triggerTextFileDownload(downloadFilename, tapContent)}
            className="btn-primary px-4 py-2 text-xs sm:text-sm font-bold"
          >
            Download {downloadFilename}
          </button>
        </div>
      </div>
    </div>
  );
}
