import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { extractToSinglePdf, splitToPdfs } from './build';

/** 幅でどのページかを見分けられる3ページの PDF。2ページ目は最初から 90 度回転している */
async function source(): Promise<ArrayBuffer> {
  const doc = await PDFDocument.create();
  doc.addPage([10, 100]);
  doc.addPage([20, 100]).setRotation(degrees(90));
  doc.addPage([30, 100]);
  return new Uint8Array(await doc.save()).buffer;
}

const pagesOf = async (blob: Blob) =>
  (await PDFDocument.load(await blob.arrayBuffer()))
    .getPages()
    .map((page) => [page.getWidth(), page.getRotation().angle]);

describe('extractToSinglePdf', () => {
  it('並び順どおりに1つにまとめ、回転は元の向きに足す', async () => {
    const blob = await extractToSinglePdf(await source(), [3, 2], { 2: 90, 3: 270 });
    expect(await pagesOf(blob)).toEqual([
      [30, 270],
      [20, 180],
    ]);
  });

  it('使えない PDF は、ライブラリの英語のエラーを出さない', async () => {
    await expect(extractToSinglePdf(new ArrayBuffer(0), [1])).rejects.toThrow(
      'ファイルを読み込めませんでした',
    );
  });
});

describe('splitToPdfs', () => {
  it('1ページずつ、並び順の番号を付けて分ける', async () => {
    const parts = await splitToPdfs(await source(), [3, 1], { 1: 90 });
    expect(parts.map((part) => part.name)).toEqual(['page_1.pdf', 'page_2.pdf']);
    expect(await pagesOf(parts[0].blob)).toEqual([[30, 0]]);
    expect(await pagesOf(parts[1].blob)).toEqual([[10, 90]]);
  });
});
