import { PDFDocument } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import { loadEditablePdf } from './pdfEdit';

const bytesOf = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0)).buffer;

/** 2ページの PDF。trailer の印を差し替えられるよう、圧縮せずに書き出す */
async function plainPdf(): Promise<string> {
  const doc = await PDFDocument.create();
  doc.addPage();
  doc.addPage();
  return new TextDecoder('latin1').decode(await doc.save({ useObjectStreams: false }));
}

describe('loadEditablePdf', () => {
  it('編集できる PDF を開く', async () => {
    expect((await loadEditablePdf(bytesOf(await plainPdf()))).getPageCount()).toBe(2);
  });

  it('開いて見られるだけの、編集制限付きの PDF を断る', async () => {
    const locked = (await plainPdf()).replace('trailer\n<<', 'trailer\n<<\n/Encrypt 1 0 R');
    await expect(loadEditablePdf(bytesOf(locked))).rejects.toThrow(
      'パスワードや編集制限の付いた PDF は操作できません',
    );
  });

  it('壊れた PDF は、ライブラリの英語のエラーを出さない', async () => {
    for (const broken of ['', 'hello', '%PDF-1.7\n%%EOF', (await plainPdf()).slice(0, 200)]) {
      await expect(loadEditablePdf(bytesOf(broken))).rejects.toThrow('ファイルを読み込めませんでした');
    }
  });
});
