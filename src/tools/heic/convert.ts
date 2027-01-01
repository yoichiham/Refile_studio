import { canvasToBlob, drawToCanvas, releaseCanvas } from '../../lib/image';
import { readPhotoInfo, withTakenAt } from '../../lib/photo/exif';
import { isDisplayP3 } from '../../lib/photo/heif';
import { decodeHeic } from './decode';
import { type HeicOutputFormat, heicOutputInfo } from './logic';

export interface HeicConvertResult {
  blob: Blob;
  ext: string;
}

/**
 * HEIC/HEIF を JPEG/PNG に変換する。撮影日時だけを引き継ぐ（位置情報などは残さない）。
 * signal で中止すると、変換の途中でもすぐに signal.reason を投げて止まる。
 */
export async function convertHeic(
  file: File,
  format: HeicOutputFormat,
  quality: number,
  signal?: AbortSignal,
): Promise<HeicConvertResult> {
  const { mime, ext } = heicOutputInfo(format);
  const image = await decodeHeic(file, signal);
  try {
    const background = format === 'jpeg' ? '#ffffff' : undefined;
    const canvas = drawToCanvas(image, image.width, image.height, background);
    const source = new Uint8Array(await file.arrayBuffer());
    if (isDisplayP3(source)) convertP3ToSrgb(canvas);
    const encoded = await canvasToBlob(canvas, mime, format === 'jpeg' ? quality : undefined);
    releaseCanvas(canvas);
    const { takenAt } = readPhotoInfo(source);
    return { blob: await withTakenAt(encoded, takenAt), ext };
  } finally {
    image.close();
  }
}

/** 一度に処理する行数。48MP の写真を丸ごと読むと、それだけで約 200MB 使うため */
const STRIP_ROWS = 512;

/** Display P3 の値のまま描かれた画素を、表示や保存に使う sRGB の値に直す。 */
function convertP3ToSrgb(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext('2d')!;
  const { width, height } = canvas;
  for (let y = 0; y < height; y += STRIP_ROWS) {
    const rows = Math.min(STRIP_ROWS, height - y);
    const { data } = ctx.getImageData(0, y, width, rows);
    // 色域を付けて描き直すと、ブラウザが変換する（対応していないブラウザでは元のまま）
    ctx.putImageData(new ImageData(data, width, rows, { colorSpace: 'display-p3' }), 0, y);
  }
}
