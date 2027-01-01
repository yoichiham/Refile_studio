import type { PDFDocument, PDFImage } from 'pdf-lib';
import { bytesToBlob } from '../../lib/download';
import { canvasToBlob, drawToCanvas, loadImageElement, releaseCanvas } from '../../lib/image';
import { loadPdfLib } from '../../lib/pdfLib';
import { readPhotoInfo } from '../../lib/photo/exif';
import { sniffImageType } from '../../lib/photo/imageType';
import { A4, MARGIN, displaySize, fitContain, placeImage } from './logic';

const JPEG_QUALITY = 0.92;

interface EmbeddedImage {
  image: PDFImage;
  /** PDF に置くときに直す向き（Exif の Orientation） */
  orientation: number;
}

/**
 * 画像を PDF に埋め込む。JPEG と PNG は、画質を落とさないよう元のデータのまま入れる。
 * 拡張子と中身が違うファイルがあるため、形式は中身で見分ける。
 */
async function embedImage(doc: PDFDocument, file: File): Promise<EmbeddedImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const type = sniffImageType(bytes);
  const { orientation } = readPhotoInfo(bytes);
  try {
    if (type === 'jpeg') return { image: await doc.embedJpg(bytes), orientation };
    // 向きの情報を持つ PNG は、対応がブラウザによって違う。描き直して、見えているとおりに入れる
    if (type === 'png' && orientation === 1) return { image: await doc.embedPng(bytes), orientation };
  } catch {
    // ブラウザで表示できても、そのままでは PDF に入れられないファイルがある。描き直して入れる
  }
  // 読み込んだ画像は、向きの情報どおりに起きている
  const element = await loadImageElement(file);
  const canvas = drawToCanvas(element, element.naturalWidth, element.naturalHeight);
  const asJpeg = type === 'jpeg';
  const redrawn = await canvasToBlob(canvas, asJpeg ? 'image/jpeg' : 'image/png', JPEG_QUALITY);
  releaseCanvas(canvas);
  const data = await redrawn.arrayBuffer();
  return { image: asJpeg ? await doc.embedJpg(data) : await doc.embedPng(data), orientation: 1 };
}

/**
 * 複数画像を1つの PDF に結合する（1画像=1ページ、余白20mm・比率維持。SPEC §6.2）。
 * 失敗したときは、どのファイルが原因かを日本語の Error で投げる。
 */
export async function imagesToPdf(files: readonly File[]): Promise<Blob> {
  const pdfLib = await loadPdfLib();
  const doc = await pdfLib.PDFDocument.create();

  for (const file of files) {
    let embedded: EmbeddedImage;
    try {
      embedded = await embedImage(doc, file);
    } catch {
      throw new Error(
        `${file.name} を PDF に入れられませんでした。一覧から外すと、残りの画像で作れます`,
      );
    }
    const { image, orientation } = embedded;
    const size = displaySize(image, orientation);
    // 横長画像はA4横向き、縦長はA4縦向きにしてページ内の余白を減らす
    const landscape = size.width > size.height;
    const pageWidth = landscape ? A4.height : A4.width;
    const pageHeight = landscape ? A4.width : A4.height;
    const fit = fitContain(size.width, size.height, pageWidth - MARGIN * 2, pageHeight - MARGIN * 2);
    const page = doc.addPage([pageWidth, pageHeight]);
    page.pushOperators(
      pdfLib.pushGraphicsState(),
      pdfLib.concatTransformationMatrix(
        ...placeImage(orientation, { ...fit, x: MARGIN + fit.x, y: MARGIN + fit.y }),
      ),
      pdfLib.drawObject(page.node.newXObject('Image', image.ref)),
      pdfLib.popGraphicsState(),
    );
  }

  try {
    return bytesToBlob(await doc.save(), 'application/pdf');
  } catch {
    throw new Error('PDF の作成に失敗しました。画像の枚数を減らしてお試しください');
  }
}
