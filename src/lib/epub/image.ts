import { canvasToBlob, drawToCanvas, loadImageElement } from '../image';
import type { EpubImageType, EpubPage } from './logic';
import { type Margins, findMargins, planTrim } from './trim';

const JPEG_QUALITY = 0.92;
/** 余白は、長辺をこの大きさまで縮めた画像で調べる。 */
const INSPECT_EDGE = 1000;
const WHITE = '#ffffff';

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
 * EPUB に入れる画像と寸法を用意する。JPEG・PNG・GIF は、余白を切らない限り中身を変えない。
 * WebP と BMP は、古いアプリで表示できないおそれがあるため JPEG にする。
 */
export async function prepareImage(
  image: Blob,
  trim?: Margins,
): Promise<EpubPage & { bytes: Uint8Array }> {
  const element = await loadImageElement(image);
  const { naturalWidth, naturalHeight } = element;
  const bytes = new Uint8Array(await image.arrayBuffer());
  const original = sniffImageType(bytes);
  if (original && !trim) {
    return { width: naturalWidth, height: naturalHeight, type: original, bytes };
  }

  // GIF は書き出せないため、同じく劣化のない PNG にする
  const type = original === 'png' || original === 'gif' ? 'png' : 'jpeg';
  const width = naturalWidth - (trim ? trim.left + trim.right : 0);
  const height = naturalHeight - (trim ? trim.top + trim.bottom : 0);
  const background = type === 'jpeg' ? WHITE : undefined;
  const canvas = trim
    ? drawToCanvas(element, width, height, background, {
        sx: trim.left,
        sy: trim.top,
        sw: width,
        sh: height,
      })
    : drawToCanvas(element, width, height, background);
  const converted = await canvasToBlob(canvas, `image/${type}`, JPEG_QUALITY);
  return { width, height, type, bytes: new Uint8Array(await converted.arrayBuffer()) };
}

/** 画像の寸法と、切り落とせる余白を調べる。margins の null は白紙。 */
export async function inspectImage(
  image: Blob,
): Promise<{ width: number; height: number; margins: Margins | null }> {
  const element = await loadImageElement(image);
  const size = { width: element.naturalWidth, height: element.naturalHeight };
  const scale = Math.min(1, INSPECT_EDGE / Math.max(size.width, size.height));
  const width = Math.max(1, Math.round(size.width * scale));
  const height = Math.max(1, Math.round(size.height * scale));
  const context = drawToCanvas(element, width, height, WHITE).getContext('2d')!;
  const rgba = context.getImageData(0, 0, width, height).data;
  const data = new Uint8Array(width * height);
  for (let i = 0, at = 0; i < data.length; i++, at += 4) {
    data[i] = Math.round(rgba[at] * 0.299 + rgba[at + 1] * 0.587 + rgba[at + 2] * 0.114);
  }
  return { ...size, margins: planTrim(findMargins({ width, height, data }), size, scale) };
}
