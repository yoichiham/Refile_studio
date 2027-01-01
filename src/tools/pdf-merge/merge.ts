import { bytesToBlob } from '../../lib/download';
import { loadEditablePdf } from '../../lib/pdfEdit';
import { PDF_LOAD_ERROR, PDF_LOCKED_ERROR } from '../../lib/pdfErrors';
import { loadPdfLib } from '../../lib/pdfLib';

/**
 * 複数 PDF を並び順に結合する（SPEC §6.6）。
 * 失敗したときは、どのファイルが原因かを日本語の Error で投げる。
 */
export async function mergePdfs(files: readonly File[]): Promise<Blob> {
  const { PDFDocument } = await loadPdfLib();
  const out = await PDFDocument.create();

  for (const file of files) {
    try {
      const src = await loadEditablePdf(await file.arrayBuffer());
      const pages = await out.copyPages(src, src.getPageIndices());
      pages.forEach((page) => out.addPage(page));
    } catch (e) {
      // 途中まで読めて中身の一部が壊れている PDF では、ライブラリの英語のエラーになる
      const locked = e instanceof Error && e.message === PDF_LOCKED_ERROR;
      throw new Error(
        `${file.name} を結合できませんでした（${locked ? PDF_LOCKED_ERROR : PDF_LOAD_ERROR}）`,
      );
    }
  }

  return bytesToBlob(await out.save(), 'application/pdf');
}
