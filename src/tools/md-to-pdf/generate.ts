import { loadPart } from '../../lib/part';
import { buildDocDefinition, tableLayouts } from './docDefinition';
import { ensureJapaneseFont, type PdfMakeLike } from './fonts';
import { replaceMissingGlyphs } from './glyphs';
import { loadEmbeddedImages } from './images';
import { imageSources, markdownToContent } from './markdown';
import { type PdfKitDocument, glyphWidth, paintGlyphs } from './paintGlyphs';

function toBlob(doc: PdfKitDocument): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(new Blob(chunks as BlobPart[], { type: 'application/pdf' })));
    doc.on('error', reject);
    doc.end();
  });
}

/**
 * Markdown からベクター PDF を生成する（SPEC §6.1）。
 * pdfmake は重いので動的 import で遅延ロードする（SPEC §9-6）。
 */
export async function generateMarkdownPdf(markdown: string): Promise<Blob> {
  // UMD モジュールのため型は緩く受ける
  const mod = (await loadPart(() => import('pdfmake/build/pdfmake'))) as unknown as {
    default?: PdfMakeLike;
  } & PdfMakeLike;
  const pdfMake = (mod.default ?? mod) as PdfMakeLike;

  const font = await ensureJapaneseFont(pdfMake);
  const images = await loadEmbeddedImages(imageSources(markdown));
  const content = replaceMissingGlyphs(markdownToContent(markdown, images), font, glyphWidth);
  // getStream は、失敗したときに例外を投げる（getBlob などは、失敗しても何も返ってこない）。
  // bufferPages は、組版が終わったあとで前のページにも描き足すため
  const doc = pdfMake
    .createPdf(buildDocDefinition(content), tableLayouts)
    .getStream({ bufferPages: true });
  paintGlyphs(doc);
  return toBlob(doc);
}
