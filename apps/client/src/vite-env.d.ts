/// <reference types="vite/client" />

declare const __APP_VERSION__: string;
declare const __APP_VERSION_CODE__: number;
declare const __APP_BUILD_TIMESTAMP__: number;

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
