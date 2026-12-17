export type DpiMode = 'inkscape_90' | 'inkscape_96';

export type JoinMode = 'normal' | 'bridge' | 'weld';

export type BridgeVerticalPosition = 'auto' | 'bottom' | 'middle' | 'custom';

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
  // Panjang jembatan antar huruf (mm). Nilai 0 atau kosong berarti otomatis mengikuti jarak huruf.
  lengthMm?: number;
  positionMode: BridgeVerticalPosition;
  verticalRatioPercent: number;
  overlapMm: number;
}

export interface TextLineSpec {
  id: string;
  text: string;
  fontId: string;
  // Tinggi kalimat/baris dalam cm (sumbu vertikal).
  letterHeightCm: number;
  // Lebar total kalimat dalam cm (sumbu horizontal). Bila diisi (> 0), kalimat diskalakan tepat ke lebar x tinggi ini.
  targetWidthCm?: number;
  heightMetric?: HeightMetricMode;
  letterSpacingMm: number;
  arcAngleDeg: number;
  joinMode: JoinMode;
  bridge: BridgeConfig;
  // Penebalan outline keluar per huruf/kata (mm) untuk mengompensasi tebal kawat panas atau mata bor CNC.
  outlineOffsetMm?: number;
  // Posisi tepi kiri baris (mm) saat alignCenter bernilai false.
  xMm: number;
  // Posisi tepi atas baris (mm) dari sisi atas lembaran sterofoam.
  yMm: number;
  alignCenter: boolean;
}

export type NestingStartCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface NestingPieceOffsetMm {
  dxMm: number;
  dyMm: number;
}

export interface NestingConfig {
  enabled: boolean;
  partGapMm: number;
  allowRotation: boolean;
  straightenArcPieces: boolean;
  startCorner?: NestingStartCorner;
  startOffsetXCm?: number;
  startOffsetYCm?: number;
  pieceOffsets?: Record<string, NestingPieceOffsetMm>;
}

export interface NestingStats {
  designBoundsMm: BoundingBoxMm | null;
  nestedBoundsMm: BoundingBoxMm | null;
  savedAreaPercent: number;
  savedHeightPercent: number;
  fitsInSheet: boolean;
  sheetCount: number;
  rotatedPiecesCount: number;
}

export interface BoardDesignSpec {
  widthCm: number;
  heightCm: number;
  autoAlignOrigin: boolean;
  originMarginMm: number;
  dpiMode: DpiMode;
  nesting?: NestingConfig;
  lines: TextLineSpec[];
}

export interface CompiledPathEntry {
  pieceKey?: string;
  lineId: string;
  wordIndex: number;
  sheetIndex: number;
  pathDataMm: string;
  boundsMm: BoundingBoxMm;
  outerContours: number;
  innerHoles: number;
  rotated90?: boolean;
}

export interface CompiledBoardResult {
  boardWidthMm: number;
  boardHeightMm: number;
  sheetCount: number;
  contentBoundsMm: BoundingBoxMm | null;
  autoAligned: boolean;
  nested: boolean;
  nestingStats: NestingStats | null;
  appliedOffsetMm: { dx: number; dy: number };
  paths: CompiledPathEntry[];
}

export interface CompileBoardOptions {
  applyAutoAlignOrigin?: boolean;
  applyNesting?: boolean;
}

export interface SvgExportOptions {
  dpiMode?: DpiMode;
  sheetIndex?: number;
  applyAutoAlignOrigin?: boolean;
  applyNesting?: boolean;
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
  hotwirePower?: number;
  returnToOrigin?: boolean;
  useLineNumbers?: boolean;
  jobTitle?: string;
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
  eventDate?: string;
  templateKey: TemplateKey;
  boardWidthCm: number;
  boardHeightCm: number;
  marginMm: number;
  autoAlignOrigin: boolean;
  dpiMode: DpiMode;
  sheetCount: number;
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
  eventDate?: string;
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

export interface AuthStatusResponse {
  pinEnabled: boolean;
  authenticated: boolean;
  pinSource: 'none' | 'env' | 'db';
}

export interface PurgeCutJobsResponse {
  deletedCount: number;
  olderThanDays: number;
}

export interface AppUpdateInfoDto {
  latestVersion: string;
  latestVersionCode: number;
  releaseNotes: string;
  apkAvailable: boolean;
  apkFilename: string | null;
  apkSizeBytes: number | null;
  apkUpdatedAt: string | null;
  downloadApkUrl: string | null;
}

