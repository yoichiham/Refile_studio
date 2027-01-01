import type { PDFDocumentProxy } from 'pdfjs-dist';
import { releaseCanvas } from './image';
import { drawPage } from './pdfjs';

/** PDF の1ページの縮小画像（data URL）を作る。scaleFor は drawPage と同じ。 */
export async function renderPageThumbnail(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  scaleFor: (size: { width: number; height: number }) => number,
): Promise<string> {
  const canvas = await drawPage(pdf, pageNumber, scaleFor);
  const url = canvas.toDataURL('image/jpeg', 0.7);
  releaseCanvas(canvas);
  return url;
}
