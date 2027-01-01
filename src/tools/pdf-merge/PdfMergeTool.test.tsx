import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
import { PdfMergeTool } from './PdfMergeTool';

vi.mock('../../lib/download', async (original) => ({
  ...(await original<typeof import('../../lib/download')>()),
  downloadBlob: vi.fn(),
}));
// jsdom では pdf.js を動かせない
vi.mock('../../lib/pdfInfo', () => ({
  readPdfInfo: async () => ({ numPages: 1, firstPage: 'data:,' }),
}));

/** 幅でどのファイルのページかを見分けられる、1ページの PDF */
const pdf = async (name: string, width: number) => {
  const doc = await PDFDocument.create();
  doc.addPage([width, 100]);
  return new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' });
};
const broken = (name: string) => new File(['%PDF-1.7\n%%EOF'], name, { type: 'application/pdf' });

const select = (...files: File[]) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
const names = () =>
  screen.queryAllByRole('listitem').map((li) => li.querySelector('.file-name')!.textContent);
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
  render(
    <SessionProvider>
      <PdfMergeTool />
    </SessionProvider>,
  );
});

describe('PdfMergeTool', () => {
  it('使えない PDF は一覧に入れず、名前と理由を示す', async () => {
    select(await pdf('b.pdf', 20), broken('壊れた資料.pdf'), await pdf('a.pdf', 10));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '壊れた資料.pdf（ファイルを読み込めませんでした）を除外しました',
    );
    expect(names()).toEqual(['b.pdf', 'a.pdf']);
  });

  it('名前順に並べた順で結合する', async () => {
    select(await pdf('第10回.pdf', 30), await pdf('第9回.pdf', 20));
    await waitFor(() => expect(names()).toHaveLength(2));
    click('名前順に並べる');
    expect(names()).toEqual(['第9回.pdf', '第10回.pdf']);
    click('結合してダウンロード');
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    const blob = vi.mocked(downloadBlob).mock.calls[0][0];
    const merged = await PDFDocument.load(await blob.arrayBuffer());
    expect(merged.getPages().map((page) => page.getWidth())).toEqual([20, 30]);
  });
});
