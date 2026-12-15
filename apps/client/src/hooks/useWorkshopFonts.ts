import { useCallback, useEffect, useRef, useState } from 'react';
import { FontRegistry, type FontDto } from '@styro/vector-engine';
import { fetchFontBinary, fetchFonts } from '../api/clientApi';

export interface UseWorkshopFontsResult {
  fonts: FontDto[];
  registry: FontRegistry;
  registryVersion: number;
  status: 'loading' | 'ready' | 'error';
  errorMessage: string | null;
  reloadFonts: () => Promise<FontDto[]>;
}

export function useWorkshopFonts(): UseWorkshopFontsResult {
  const registryRef = useRef<FontRegistry>(new FontRegistry());
  const [fonts, setFonts] = useState<FontDto[]>([]);
  const [registryVersion, setRegistryVersion] = useState<number>(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const reloadFonts = useCallback(async (): Promise<FontDto[]> => {
    setStatus('loading');
    setErrorMessage(null);

    try {
      const list = await fetchFonts();
      setFonts(list);

      await Promise.allSettled(
        list.map(async (font) => {
          if (registryRef.current.has(font.id)) {
            return;
          }
          const buffer = await fetchFontBinary(font);
          registryRef.current.registerFromBuffer(font.id, buffer, font.name);
        })
      );

      setRegistryVersion((v) => v + 1);
      setStatus('ready');
      return list;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal memuat koleksi font dari server';
      setErrorMessage(msg);
      setStatus('error');
      return [];
    }
  }, []);

  useEffect(() => {
    void reloadFonts();
  }, [reloadFonts]);

  return {
    fonts,
    registry: registryRef.current,
    registryVersion,
    status,
    errorMessage,
    reloadFonts,
  };
}
