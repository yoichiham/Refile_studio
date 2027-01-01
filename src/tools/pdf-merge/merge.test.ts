import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { mergePdfs } from './merge';

const pdf = async (name: string, ...widths: number[]) => {
  const doc = await PDFDocument.create();
  widths.forEach((width) => doc.addPage([width, 100]));
  return new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' });
};

describe('mergePdfs', () => {
  it('並び順どおりに、すべてのページをつなぐ', async () => {
    const merged = await mergePdfs([await pdf('b.pdf', 20, 21), await pdf('a.pdf', 10)]);
    const doc = await PDFDocument.load(await merged.arrayBuffer());
    expect(doc.getPages().map((page) => page.getWidth())).toEqual([20, 21, 10]);
  });

  it('使えない PDF があれば、どのファイルかを示す', async () => {
    const broken = new File(['%PDF-1.7\n%%EOF'], '壊れた資料.pdf');
    await expect(mergePdfs([await pdf('a.pdf', 10), broken])).rejects.toThrow(
      '壊れた資料.pdf を結合できませんでした（ファイルを読み込めませんでした）',
    );
  });
});
