import { canvasToBlob, drawToCanvas, loadImageElement, releaseCanvas } from '../../lib/image';
import { readPhotoInfo, withTakenAt } from '../../lib/photo/exif';
import { type CropRect, type OutputFormat, formatInfo } from './logic';

/** 読み込み済みの画像と、変換後に引き継ぐ情報。 */
export interface SourceImage {
  element: HTMLImageElement;
  /** 撮影日時。なければ null */
  takenAt: string | null;
}

export interface ImageConvertSpec {
  width: number;
  height: number;
  format: OutputFormat;
  /** 1-100（PNG では無視される）。 */
  quality: number;
  cropRect?: CropRect;
}

export interface ImageConvertResult {
  blob: Blob;
  ext: string;
  mime: string;
  width: number;
  height: number;
}

export async function loadSourceImage(file: File): Promise<SourceImage> {
  const element = await loadImageElement(file);
  const { takenAt } = readPhotoInfo(new Uint8Array(await file.arrayBuffer()));
  return { element, takenAt };
}

/**
 * 読み込み済みの画像を、指定した仕様で書き出す。blob と ext は必ず対応する。
 * 撮影日時だけを引き継ぐ（位置情報などは残さない）。
 */
export async function convertImage(
  { element, takenAt }: SourceImage,
  spec: ImageConvertSpec,
): Promise<ImageConvertResult> {
  const { mime, ext } = formatInfo(spec.format);
  const background = spec.format === 'jpeg' ? '#ffffff' : undefined;
  const canvas = drawToCanvas(element, spec.width, spec.height, background, spec.cropRect);
  const encoded = await canvasToBlob(canvas, mime, spec.format === 'png' ? undefined : spec.quality / 100);
  releaseCanvas(canvas);
  const blob = await withTakenAt(encoded, takenAt);
  return { blob, ext, mime, width: spec.width, height: spec.height };
}
