import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useDropzone } from '../lib/useDropzone';
import { tools } from '../tools/registry';
import { HomePage } from './HomePage';

// pdf.js は jsdom にない機能（DOMMatrix など）を読み込み時に使う
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));

const received = vi.fn();
function FakeTool() {
  useDropzone(received);
  return <p>開いたツール</p>;
}

const pdf = new File(['a'], '資料.pdf', { type: 'application/pdf' });
const drop = (...files: File[]) => {
  act(() => {
    fireEvent.drop(screen.getByText(/ドラッグ&ドロップ|で変更/).closest('.dropzone')!, {
      dataTransfer: { files },
    });
  });
};
const cards = () =>
  [...document.querySelectorAll('.tool-card-title')].map((title) => title.textContent);

beforeEach(() => {
  received.mockClear();
  render(
    <MemoryRouter>
      <Routes>
        <Route index element={<HomePage />} />
        <Route path="pdf-merge" element={<FakeTool />} />
      </Routes>
    </MemoryRouter>,
  );
});

describe('ホームへのファイルのドロップ', () => {
  it.each([
    ['資料.pdf', 'application/pdf', ['PDF → 画像', 'PDF 結合', 'PDF ページ操作']],
    ['漫画.zip', '', ['ZIP 画像並び替え', 'ZIP → EPUB 変換']],
    ['IMG_0001.HEIC', '', ['HEIC 変換']],
    ['写真.jpg', 'image/jpeg', ['画像変換']],
    ['曲.flac', '', ['オーディオ変換']],
    ['メモ.md', '', ['Markdown']],
  ])('%s を落とすと、使えるツールだけを出す', (name, type, expected) => {
    drop(new File(['a'], name, { type }));
    expect(cards()).toEqual(expected);
  });

  it('ツールを選ぶと、そのツールを開いてファイルを1度だけ渡す', async () => {
    const other = new File(['b'], '続き.pdf', { type: 'application/pdf' });
    drop(pdf, other);
    expect(screen.getByText('2 ファイル選択中')).toBeInTheDocument();
    fireEvent.click(screen.getByText('PDF 結合'));
    expect(screen.getByText('開いたツール')).toBeInTheDocument();
    await waitFor(() => expect(received).toHaveBeenCalled());
    expect(received.mock.calls).toEqual([[[pdf, other]]]);
  });

  it('枠の外に落としても受け取る', () => {
    act(() => {
      fireEvent.drop(document.body, { dataTransfer: { files: [pdf] } });
    });
    expect(screen.getByText(/^資料\.pdf/)).toBeInTheDocument();
  });

  it('どのツールでも扱えないファイルなら、そう知らせる', () => {
    drop(new File(['a'], '報告書.docx'));
    expect(screen.getByRole('alert')).toHaveTextContent('報告書.docx を扱えるツールはありません');
    expect(cards()).toEqual([]);
  });

  it('選択を解除すると、すべてのツールに戻る', () => {
    drop(pdf);
    fireEvent.click(screen.getByRole('button', { name: '選択を解除' }));
    expect(cards()).toEqual(tools.map((tool) => tool.title));
  });
});
