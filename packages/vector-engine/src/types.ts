export type DpiMode = 'inkscape_90' | 'inkscape_96';

export type JoinMode = 'normal' | 'bridge' | 'weld';

export type BridgeVerticalPosition = 'bottom' | 'middle' | 'custom';

export type HeightMetricMode = 'capHeight' | 'emSize';

export type FontCategory = 'block' | 'script' | 'serif' | 'custom';

export type FontFormat = 'ttf' | 'otf';

export type TemplateKey = 'duka_cita' | 'selamat_sukses' | 'happy_wedding' | 'custom';

export type JobStatus = 'ready' | 'cut';

export type CuttingMachineMode = 'router' | 'hotwire';

export interface BoundingBoxMm {
  x: number;
  y: number;
  width: number;
  height: number;
}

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
  heightMetric?: HeightMetricMode;
  letterSpacingMm: number;
  arcAngleDeg: number;
  joinMode: JoinMode;
  bridge: BridgeConfig;
  // Posisi tepi kiri baris (mm) saat alignCenter bernilai false.
  xMm: number;
  // Posisi tepi atas baris (mm) dari sisi atas lembaran sterofoam.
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

export interface CompiledPathEntry {
  lineId: string;
  wordIndex: number;
  pathDataMm: string;
  boundsMm: BoundingBoxMm;
  outerContours: number;
  innerHoles: number;
}

export interface CompiledBoardResult {
  boardWidthMm: number;
  boardHeightMm: number;
  contentBoundsMm: BoundingBoxMm | null;
  autoAligned: boolean;
  appliedOffsetMm: { dx: number; dy: number };
  paths: CompiledPathEntry[];
}

export interface CompileBoardOptions {
  applyAutoAlignOrigin?: boolean;
}

export interface SvgExportOptions {
  dpiMode?: DpiMode;
  applyAutoAlignOrigin?: boolean;
  strokeColor?: string;
  strokeWidthMm?: number;
  precision?: number;
}

export interface GCodeExporterConfig {
  header: string[];
  footer: string[];
  feedRate: number;
  plungeRate?: number;
  zSafe: number;
  zCut: number;
  flattenToleranceMm: number;
  mode: CuttingMachineMode;
  flipY?: boolean;
  boardHeightMm?: number;
}

export interface GCodeExporter {
  exportFromSvgPaths(svgPathDataListMm: string[], config?: Partial<GCodeExporterConfig>): string;
}

export interface HealthCheckResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  uptimeSeconds: number;
  networkUrls?: string[];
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

export interface FontDto {
  id: string;
  name: string;
  family: string;
  category: FontCategory;
  filename: string;
  originalName: string;
  format: FontFormat;
  isBuiltin: boolean;
  fileSize: number;
  url: string;
  createdAt: string;
}

export interface JobDto {
  id: string;
  customerName: string;
  eventDate: string;
  templateKey: TemplateKey;
  boardWidthCm: number;
  boardHeightCm: number;
  marginMm: number;
  autoAlignOrigin: boolean;
  dpiMode: DpiMode;
  status: JobStatus;
  cutAt: string | null;
  createdAt: string;
  updatedAt: string;
  svg90Url: string;
  svg96Url: string;
  downloadSvg90Url: string;
  downloadSvg96Url: string;
  downloadTapUrl: string;
  design: BoardDesignSpec;
}

export interface CreateJobRequest {
  customerName: string;
  eventDate: string;
  templateKey?: TemplateKey;
  design: BoardDesignSpec;
}

export interface UpdateJobRequest {
  customerName?: string;
  eventDate?: string;
  templateKey?: TemplateKey;
  status?: JobStatus;
  design?: BoardDesignSpec;
}

