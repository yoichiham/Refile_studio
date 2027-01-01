import { type PDFDocument } from 'pdf-lib';
import { mapPdfLibError } from './pdfErrors';
import { loadPdfLib } from './pdfLib';

/**
 * 編集できる PDF として開く。開けないときは、理由を日本語の Error で投げる。
 * ブラウザで見られる PDF でも、編集制限が付いていると中身を取り出せない。
 * 保存する段階で初めて断らないよう、ファイルを受け取ったときにもこれで確かめる。
 */
export async function loadEditablePdf(data: ArrayBuffer): Promise<PDFDocument> {
  const { PDFDocument, ParseSpeeds } = await loadPdfLib();
  try {
    const doc = await PDFDocument.load(data, { parseSpeed: ParseSpeeds.Fast });
    // 壊れた PDF は、ここまで通ってもページを数えられないことがある
    if (doc.getPageCount() === 0) throw new Error('no pages');
    return doc;
  } catch (e) {
    throw new Error(mapPdfLibError(e));
  }
}
