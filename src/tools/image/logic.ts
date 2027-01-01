import { isValidDimension } from '../../lib/validation';

export const INVALID_SIZE_ERROR = '正しいサイズを指定してください（幅・高さとも 1〜9999px）';
export const LONG_EDGE_ERROR = '長辺は 1〜9999 の数字で指定してください';

/** リサイズのパーセントプリセット。 */
export const PERCENT_PRESETS = [25, 50, 75, 100, 150, 200] as const;

/** 一括変換の上限件数（実機メモリを考慮した上限）。 */
export const MAX_IMAGE_BATCH = 50;

export type OutputFormat = 'png' | 'jpeg' | 'webp';

export const FORMATS: readonly { value: OutputFormat; label: string }[] = [
  { value: 'png', label: 'PNG' },
  { value: 'jpeg', label: 'JPEG' },
  { value: 'webp', label: 'WebP' },
];

export interface FormatInfo {
  mime: string;
  ext: string;
}

export function formatInfo(format: OutputFormat): FormatInfo {
  switch (format) {
    case 'png':
      return { mime: 'image/png', ext: 'png' };
    case 'jpeg':
      return { mime: 'image/jpeg', ext: 'jpg' };
    case 'webp':
      return { mime: 'image/webp', ext: 'webp' };
  }
}

/** MIME から出力フォーマットを推定（未対応は png）。 */
export function formatFromMime(mime: string): OutputFormat {
  if (mime === 'image/jpeg') return 'jpeg';
  if (mime === 'image/webp') return 'webp';
  return 'png';
}

/** まとめて変換するときの形式。'same' は画像ごとに元と同じ形式。 */
export type BatchFormat = 'same' | OutputFormat;

/** 実際に書き出す形式を決める。書き出せない GIF と BMP は、劣化しない PNG にする。 */
export function resolveFormat(choice: BatchFormat, mime: string): OutputFormat {
  return choice === 'same' ? formatFromMime(mime) : choice;
}

/**
 * アスペクト比を維持して目標寸法を確定する。
 * 片方のみ指定ならもう片方を比率から算出（四捨五入、最小 1px）。
 */
export function fitDimension(
  origW: number,
  origH: number,
  w: number | null,
  h: number | null,
): { width: number; height: number } {
  if (w != null && h != null) return { width: w, height: h };
  if (w != null) return { width: w, height: Math.max(1, Math.round((w * origH) / origW)) };
  if (h != null) return { width: Math.max(1, Math.round((h * origW) / origH)), height: h };
  return { width: origW, height: origH };
}

/** 元サイズに対しパーセント拡縮した寸法（四捨五入、最小 1px）。 */
export function scaleDimensions(
  origW: number,
  origH: number,
  percent: number,
): { width: number; height: number } {
  return {
    width: Math.max(1, Math.round((origW * percent) / 100)),
    height: Math.max(1, Math.round((origH * percent) / 100)),
  };
}

export type BatchResizeSpec =
  | { kind: 'percent'; percent: number }
  | { kind: 'longEdge'; px: number };

/** 長辺の入力を数値にする。空や範囲外は null。 */
export function parseLongEdge(input: string): number | null {
  const px = input.trim() === '' ? NaN : Number(input);
  return isValidDimension(px) ? px : null;
}

/**
 * 一括変換用の目標寸法を求める（縦横比の異なる画像群に安全に適用できる指定方法のみ）。
 * longEdge は長辺をその値に収める（元の長辺より大きい場合は拡大しない）。
 */
export function batchTargetSize(
  origWidth: number,
  origHeight: number,
  spec: BatchResizeSpec,
): { width: number; height: number } {
  if (spec.kind === 'percent') return scaleDimensions(origWidth, origHeight, spec.percent);
  const longEdge = Math.max(origWidth, origHeight);
  if (spec.px >= longEdge) return { width: origWidth, height: origHeight };
  const scale = spec.px / longEdge;
  return {
    width: Math.max(1, Math.round(origWidth * scale)),
    height: Math.max(1, Math.round(origHeight * scale)),
  };
}

/** 目標寸法を検証し、範囲外なら日本語メッセージ、正常なら null。 */
export function validateDimensions(width: number, height: number): string | null {
  if (!isValidDimension(width) || !isValidDimension(height)) return INVALID_SIZE_ERROR;
  return null;
}

/** YouTube サムネイルの推奨仕様（1280×720・上限 2MB）。 */
export const YOUTUBE_THUMBNAIL = {
  width: 1280,
  height: 720,
  maxBytes: 2 * 1024 * 1024,
} as const;

export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

/**
 * "Cover" 方式（object-fit: cover 相当）で、target の縦横比に合わせた中央クロップ矩形を求める。
 * 元画像が target より横長なら左右を、縦長なら上下を中央基準でクロップする。
 */
export function coverCropRect(
  srcWidth: number,
  srcHeight: number,
  targetWidth: number,
  targetHeight: number,
): CropRect {
  const srcRatio = srcWidth / srcHeight;
  const targetRatio = targetWidth / targetHeight;
  if (srcRatio > targetRatio) {
    // 元画像が横長すぎる → 高さ維持で左右をクロップ
    const sh = srcHeight;
    const sw = sh * targetRatio;
    return { sx: (srcWidth - sw) / 2, sy: 0, sw, sh };
  }
  // 元画像が縦長すぎる（または同比率） → 幅維持で上下をクロップ
  const sw = srcWidth;
  const sh = sw / targetRatio;
  return { sx: 0, sy: (srcHeight - sh) / 2, sw, sh };
}

/**
 * 二分探索でファイルサイズが maxBytes 以下になる最大の quality（0-1）を求める。
 * encode(quality) は実エンコードを行い生成バイト数を返す（テスト時はモック注入）。
 * 最低品質でも上限を超える場合は最低品質をフォールバックとして返す。
 */
export async function findQualityForMaxSize(
  encode: (quality: number) => Promise<number>,
  maxBytes: number,
  options: { minQuality?: number; maxQuality?: number; iterations?: number } = {},
): Promise<number> {
  const minQ = options.minQuality ?? 0.4;
  const maxQ = options.maxQuality ?? 0.95;
  const iterations = options.iterations ?? 6;
  let lo = minQ;
  let hi = maxQ;
  let best = minQ;
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2;
    const size = await encode(mid);
    if (size <= maxBytes) {
      best = mid;
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return best;
}

/** 0〜1 の品質を、画面の 1〜100 に直す。切り上げると上限の容量を超えうるため、端数は捨てる。 */
export function qualityToPercent(quality: number): number {
  return Math.floor(quality * 100);
}
