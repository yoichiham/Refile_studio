import { drawToCanvas, releaseCanvas } from '../../lib/image';

/** PDF に入れられる形にした画像。width と height は画素数 */
export interface EmbeddedImage {
  dataUrl: string;
  width: number;
  height: number;
}

/**
 * 文書の中に埋め込まれている画像（data:）か。
 * それ以外は、読みに行くと URL に含まれる内容が外に出るため、表示も読み込みもしない（SPEC §2.1-1）。
 */
export function isEmbeddedImage(src: string): boolean {
  return src.startsWith('data:');
}

/** 読み込まない画像の代わりに出す文字。 */
export function imageNote(alt: string): string {
  return alt ? `［画像: ${alt}］` : '［画像］';
}

/**
 * 埋め込まれた画像を読み込む。壊れているものは結果に含めない。
 * pdfmake は WebP や一部の PNG を受け付けないため、ブラウザで描き直した PNG に揃える。
 */
export async function loadEmbeddedImages(
  sources: readonly string[],
): Promise<Map<string, EmbeddedImage>> {
  const images = new Map<string, EmbeddedImage>();
  for (const src of new Set(sources.filter(isEmbeddedImage))) {
    try {
      const img = new Image();
      img.src = src;
      await img.decode();
      const { naturalWidth: width, naturalHeight: height } = img;
      const canvas = drawToCanvas(img, width, height);
      images.set(src, { dataUrl: canvas.toDataURL('image/png'), width, height });
      releaseCanvas(canvas);
    } catch {
      // 代わりの文字になる
    }
  }
  return images;
}
