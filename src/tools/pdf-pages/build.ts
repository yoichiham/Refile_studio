import type { PDFDocument } from 'pdf-lib';
import { bytesToBlob } from '../../lib/download';
import { loadEditablePdf } from '../../lib/pdfEdit';
import { loadPdfLib } from '../../lib/pdfLib';
import { type Rotation, combineRotation, pagePdfName } from './logic';

export const PDF_BUILD_ERROR = 'PDF を作れませんでした。ファイルの一部が壊れている可能性があります';

/** ページ番号（元PDF基準・1始まり）→ 相対回転角のマップ。未指定ページは 0 扱い。 */
export type RotationMap = Record<number, Rotation>;

/**
 * 指定したページ番号（1始まり）だけの PDF を、並び順どおりに作る。
 * 回転は元の向きに足す。絶対値でセットすると、元から回転済みの PDF（スキャナ出力等）で
 * 意図しない結果になる（combineRotation 参照）。
 */
async function copyToPdf(
  src: PDFDocument,
  pageNumbers: readonly number[],
  rotations: RotationMap,
): Promise<Blob> {
  const { PDFDocument, degrees } = await loadPdfLib();
  try {
    const out = await PDFDocument.create();
    const pages = await out.copyPages(
      src,
      pageNumbers.map((n) => n - 1),
    );
    pages.forEach((page, i) => {
      out.addPage(page);
      const delta = rotations[pageNumbers[i]];
      if (delta) page.setRotation(degrees(combineRotation(page.getRotation().angle, delta)));
    });
    return bytesToBlob(await out.save(), 'application/pdf');
  } catch {
    throw new Error(PDF_BUILD_ERROR);
  }
}

/** 指定したページ番号（1始まり）を順に並べた単一 PDF を作る（SPEC §6.7）。 */
export async function extractToSinglePdf(
  data: ArrayBuffer,
  order: readonly number[],
  rotations: RotationMap = {},
): Promise<Blob> {
  return copyToPdf(await loadEditablePdf(data), order, rotations);
}

/** 指定ページを 1 ページずつ個別 PDF に分割する（複数出力＝ZIP 用。SPEC §6.7）。 */
export async function splitToPdfs(
  data: ArrayBuffer,
  order: readonly number[],
  rotations: RotationMap = {},
): Promise<{ name: string; blob: Blob }[]> {
  const src = await loadEditablePdf(data);
  const results: { name: string; blob: Blob }[] = [];
  for (const [i, pageNumber] of order.entries()) {
    const blob = await copyToPdf(src, [pageNumber], rotations);
    results.push({ name: pagePdfName(i + 1, order.length), blob });
  }
  return results;
}
