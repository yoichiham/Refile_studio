import { openPdf } from '../../lib/pdfjs';
import { renderPageThumbnail } from '../../lib/pdfThumbnail';
import type { ThumbnailMaker } from '../../lib/reorder/useThumbnails';

/** 縮小画像の長辺（px）。表示サイズ「大」（320px の枠）を、高解像度の画面で見ても粗くならない大きさ */
const THUMB_EDGE = 640;

/** PDF の各ページの縮小画像を作る（SPEC §6.7）。キーは元のページ番号。 */
export async function openPageThumbnails(file: Blob): Promise<ThumbnailMaker<number>> {
  const pdf = await openPdf(await file.arrayBuffer());
  return {
    make: (pageNumber) =>
      renderPageThumbnail(pdf, pageNumber, (page) => THUMB_EDGE / Math.max(page.width, page.height)),
    close: () => void pdf.destroy(),
  };
}
