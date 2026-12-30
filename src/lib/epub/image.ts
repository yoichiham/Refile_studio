import { canvasToBlob, drawToCanvas, loadImageElement } from '../image';
import type { EpubImageType, EpubPage } from './logic';

const JPEG_QUALITY = 0.92;

const SIGNATURES: [EpubImageType, number[]][] = [
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['gif', [0x47, 0x49, 0x46, 0x38]],
];

/**
 * 画像の形式を中身で見分ける。拡張子と中身が違うファイルがあり、
 * 形式を間違えて書くと EPUB の規格違反になるため。null は変換が必要な形式。
 */
export function sniffImageType(bytes: Uint8Array): EpubImageType | null {
  const match = SIGNATURES.find(([, signature]) => signature.every((b, i) => bytes[i] === b));
  return match ? match[0] : null;
}

/**
 * EPUB に入れる画像と寸法を用意する。JPEG・PNG・GIF は中身を変えない。
 * WebP と BMP は、古いアプリで表示できないおそれがあるため JPEG にする。
 */
export async function prepareImage(image: Blob): Promise<EpubPage & { bytes: Uint8Array }> {
  const element = await loadImageElement(image);
  const { naturalWidth: width, naturalHeight: height } = element;
  const bytes = new Uint8Array(await image.arrayBuffer());
  const type = sniffImageType(bytes);
  if (type) return { width, height, type, bytes };

  const canvas = drawToCanvas(element, width, height, '#ffffff');
  const converted = await canvasToBlob(canvas, 'image/jpeg', JPEG_QUALITY);
  return { width, height, type: 'jpeg', bytes: new Uint8Array(await converted.arrayBuffer()) };
}
