import { openPdf } from './pdfjs';
import { renderPageThumbnail } from './pdfThumbnail';

export interface PdfInfo {
  numPages: number;
  /** 1ページ目の縮小画像（data URL） */
  firstPage: string;
}

/** PDF の総ページ数と、1ページ目を width（px）の幅で描いた画像を、1回開くだけで取得する。 */
export async function readPdfInfo(data: ArrayBuffer, width: number): Promise<PdfInfo> {
  const pdf = await openPdf(data);
  try {
    const firstPage = await renderPageThumbnail(pdf, 1, (page) => width / page.width);
    return { numPages: pdf.numPages, firstPage };
  } finally {
    void pdf.destroy();
  }
}
