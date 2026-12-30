import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { PdfPagesTool } from './PdfPagesTool';
import { extractToSinglePdf } from './build';
import { renderThumbnails } from './render';

vi.mock('../../lib/download', () => ({ downloadBlob: vi.fn(), downloadResults: vi.fn() }));
// jsdom では pdf.js を動かせない
vi.mock('./render', () => ({ renderThumbnails: vi.fn() }));
vi.mock('./build', () => ({ extractToSinglePdf: vi.fn(), splitToPdfs: vi.fn() }));

const button = (name: string) => screen.getByRole('button', { name });
const clickNth = (name: string, index: number) =>
  fireEvent.click(screen.getAllByRole('button', { name })[index]);
const undo = () => fireEvent.click(button('1つ戻す'));
const shown = () => screen.queryAllByRole('img').map((img) => img.getAttribute('alt'));
const styleOf = (page: number) => screen.getByAltText(`ページ ${page}`).style.transform;

const openPdf = async (name = '資料.pdf') => {
  fireEvent.change(document.querySelector('input[type="file"]')!, {
    target: { files: [new File(['%PDF'], name, { type: 'application/pdf' })] },
  });
  await screen.findByText('3 / 3 ページ');
};

const ALL = ['ページ 1', 'ページ 2', 'ページ 3'];

beforeEach(async () => {
  vi.mocked(extractToSinglePdf).mockReset();
  vi.mocked(renderThumbnails)
    .mockReset()
    .mockResolvedValue([1, 2, 3].map((n) => ({ pageNumber: n, thumbnail: `data:${n}` })));
  render(
    <SessionProvider>
      <PdfPagesTool />
    </SessionProvider>,
  );
  await openPdf();
});

describe('PDF ページ操作の「1つ戻す」', () => {
  it('削除したページだけを、元の位置に戻す', () => {
    clickNth('削除', 0);
    clickNth('削除', 0);
    expect(shown()).toEqual(['ページ 3']);
    undo();
    expect(shown()).toEqual(['ページ 2', 'ページ 3']);
    undo();
    expect(shown()).toEqual(ALL);
  });

  it('何もしていない間は押せない', () => {
    expect(button('1つ戻す')).toBeDisabled();
    clickNth('削除', 0);
    expect(button('1つ戻す')).toBeEnabled();
  });

  it('移動と回転も1回ずつ戻す', () => {
    clickNth('後ろへ移動', 0);
    clickNth('右に90度回転', 0);
    expect(shown()).toEqual(['ページ 2', 'ページ 1', 'ページ 3']);
    expect(styleOf(2)).toBe('rotate(90deg)');
    undo();
    expect(styleOf(2)).toBe('');
    expect(shown()).toEqual(['ページ 2', 'ページ 1', 'ページ 3']);
    undo();
    expect(shown()).toEqual(ALL);
  });

  it('範囲で絞り込んだ後も戻せる', () => {
    fireEvent.change(screen.getByLabelText('範囲でページを絞り込む'), { target: { value: '2' } });
    fireEvent.click(button('この範囲だけ残す'));
    expect(shown()).toEqual(['ページ 2']);
    undo();
    expect(shown()).toEqual(ALL);
  });

  it('全ページを含む範囲では、戻す操作を増やさない', () => {
    fireEvent.change(screen.getByLabelText('範囲でページを絞り込む'), { target: { value: '1-3' } });
    fireEvent.click(button('この範囲だけ残す'));
    expect(button('1つ戻す')).toBeDisabled();
  });

  it('すべて削除した直後は、最後の1ページだけも戻せる', () => {
    [0, 0, 0].forEach((i) => clickNth('削除', i));
    expect(shown()).toEqual([]);
    undo();
    expect(shown()).toEqual(['ページ 3']);
  });

  it('全ページを復元すると、並びと回転が元に戻る', () => {
    clickNth('右に90度回転', 0);
    [0, 0, 0].forEach((i) => clickNth('削除', i));
    fireEvent.click(button('全ページを復元'));
    expect(shown()).toEqual(ALL);
    expect(styleOf(1)).toBe('');
  });

  it('別の PDF を開いたら、前の PDF の操作には戻れない', async () => {
    clickNth('削除', 0);
    await openPdf('別の資料.pdf');
    expect(button('1つ戻す')).toBeDisabled();
  });

  it('残したページと回転を、そのまま書き出す', () => {
    clickNth('削除', 0);
    clickNth('右に90度回転', 0);
    clickNth('削除', 1);
    undo();
    fireEvent.click(button('1つの PDF にまとめる'));
    return vi.waitFor(() =>
      expect(extractToSinglePdf).toHaveBeenCalledWith(expect.anything(), [2, 3], { 2: 90 }),
    );
  });
});
