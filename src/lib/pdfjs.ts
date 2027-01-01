import * as pdfjsLib from 'pdfjs-dist';
// Vite の ?url インポートでバンドル済みワーカーを指す。
// バージョン不一致を避けるため、pdfjs-dist 本体と同じパッケージから読み込む（CLAUDE.md 落とし穴）。
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { PartLoadError } from './part';
import { PDF_LOAD_ERROR, PDF_PASSWORD_ERROR } from './pdfErrors';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

/** pdfjs-dist に付いているデータの置き場所（vite/pdfjsAssets.ts が配る）。 */
const assetUrl = (dir: string) => new URL(`pdfjs/${dir}/`, document.baseURI).href;

/**
 * PDF を表示用に開く。使い終わったら destroy() する。開けないときは日本語の Error を投げる。
 * data は別スレッドに渡されて空になるため、もう一度使うときは読み直すこと。
 */
export async function openPdf(data: ArrayBuffer): Promise<pdfjsLib.PDFDocumentProxy> {
  const task = pdfjsLib.getDocument({
    data,
    // 書体を埋め込んでいない PDF に使う。ないと日本語の文字が消える
    cMapUrl: assetUrl('cmaps'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('standard_fonts'),
  });
  try {
    return await task.promise;
  } catch (e) {
    void task.destroy(); // 開けなくても、別スレッドは動いたまま残る
    const { name, message } = e as Error;
    // 別スレッドで動く部品（workerSrc）を読み込めなかったとき
    if (message.includes('worker failed')) throw new PartLoadError(e);
    throw new Error(name === 'PasswordException' ? PDF_PASSWORD_ERROR : PDF_LOAD_ERROR);
  }
}

/** 1ページを canvas に描く。scale は幅と高さ（72dpi での大きさ）から決める。 */
export async function drawPage(
  pdf: pdfjsLib.PDFDocumentProxy,
  pageNumber: number,
  scaleFor: (size: { width: number; height: number }) => number,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale: scaleFor(page.getViewport({ scale: 1 })) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const canvasContext = canvas.getContext('2d');
  if (!canvasContext) throw new Error(PDF_LOAD_ERROR);
  await page.render({ canvasContext, viewport }).promise;
  page.cleanup();
  return canvas;
}
