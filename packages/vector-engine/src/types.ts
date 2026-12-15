export type DpiMode = 'inkscape_90' | 'inkscape_96';

export type JoinMode = 'normal' | 'bridge' | 'weld';

export type BridgeVerticalPosition = 'bottom' | 'middle' | 'custom';

export type FontCategory = 'block' | 'script' | 'serif' | 'custom';

export type FontFormat = 'ttf' | 'otf';

export type TemplateKey = 'duka_cita' | 'selamat_sukses' | 'happy_wedding' | 'custom';

export type JobStatus = 'ready' | 'cut';

export type CuttingMachineMode = 'router' | 'hotwire';

export interface BridgeConfig {
  thicknessMm: number;
  positionMode: BridgeVerticalPosition;
  verticalRatioPercent: number;
  overlapMm: number;
}

export interface TextLineSpec {
  id: string;
  text: string;
  fontId: string;
  letterHeightCm: number;
  letterSpacingMm: number;
  arcAngleDeg: number;
  joinMode: JoinMode;
  bridge: BridgeConfig;
  xMm: number;
  yMm: number;
  alignCenter: boolean;
}

export interface BoardDesignSpec {
  widthCm: number;
  heightCm: number;
  autoAlignOrigin: boolean;
  originMarginMm: number;
  dpiMode: DpiMode;
  lines: TextLineSpec[];
}

export interface GCodeExporterConfig {
  header: string[];
  footer: string[];
  feedRate: number;
  zSafe: number;
  zCut: number;
  flattenToleranceMm: number;
  mode: CuttingMachineMode;
}

export interface GCodeExporter {
  exportFromSvgPaths(svgPathDataList: string[], config: GCodeExporterConfig): string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  vectorEngine: {
    version: string;
    dpiModes: Record<DpiMode, number>;
  };
  database: {
    connected: boolean;
    driver: string;
    journalMode: string;
    path: string;
    tables: {
      fontsCount: number;
      jobsCount: number;
      readyJobsCount: number;
    };
  };
}
