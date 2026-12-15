import type { DpiMode } from './types.js';

export * from './types.js';

export const VECTOR_ENGINE_VERSION = '0.1.0';

// Inkscape <= 0.91 memakai basis 90 DPI, sedangkan Inkscape >= 0.92 memakai 96 DPI.
export const DPI_PX_PER_MM: Record<DpiMode, number> = {
  inkscape_90: 3.543307,
  inkscape_96: 3.779528,
};

export function mmToPx(mm: number, dpiMode: DpiMode = 'inkscape_90'): number {
  return mm * DPI_PX_PER_MM[dpiMode];
}

export function cmToMm(cm: number): number {
  return cm * 10;
}
