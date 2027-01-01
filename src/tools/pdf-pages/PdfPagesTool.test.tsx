import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { PdfPagesTool } from './PdfPagesTool';
import { extractToSinglePdf } from './build';
import { openPageThumbnails } from './render';

vi.mock('../../lib/download', async (original) => ({
  ...(await original<typeof import('../../lib/download')>()),
  downloadBlob: vi.fn(),
  downloadResults: vi.fn(),
}));
// jsdom では pdf.js を動かせない
vi.mock('./render', () => ({ openPageThumbnails: vi.fn() }));
vi.mock('./build', () => ({ extractToSinglePdf: vi.fn(), splitToPdfs: vi.fn() }));

const button = (name: string) => screen.getByRole('button', { name });
const clickNth = (name: string, index: number) =>
  fireEvent.click(screen.getAllByRole('button', { name })[index]);
const undo = () => fireEvent.click(button('1つ戻す'));
const shown = () => screen.queryAllByRole('img').map((img) => img.getAttribute('alt'));
const styleOf = (page: number) => screen.getByAltText(`ページ ${page}`).style.transform;

const select = (file: File) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });

const openPdf = async (name = '資料.pdf', pages = 3) => {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i += 1) doc.addPage();
  select(new File([new Uint8Array(await doc.save())], name, { type: 'application/pdf' }));
  await screen.findByText(name, { exact: false });
  await waitFor(() => expect(shown()).toHaveLength(pages));
};

const ALL = ['ページ 1', 'ページ 2', 'ページ 3'];

beforeEach(async () => {
  vi.mocked(extractToSinglePdf).mockReset().mockResolvedValue(new Blob());
  vi.mocked(openPageThumbnails)
    .mockReset()
    .mockResolvedValue({ make: async (page) => `data:${page}` });
  render(
    <SessionProvider>
      <PdfPagesTool />
    </SessionProvider>,
  );
  await openPdf();
});

describe('PDF ページ操作の並び替え', () => {
  const move = (source: string, target: string, side: 'before' | 'after' = 'after') => {
    fireEvent.change(screen.getByLabelText('動かすページの番号'), { target: { value: source } });
    fireEvent.change(screen.getByLabelText('移動先の番号'), { target: { value: target } });
    fireEvent.change(screen.getByLabelText('前か後ろか'), { target: { value: side } });
    fireEvent.click(button('移動'));
  };
  const card = (index: number) => screen.getAllByRole('listitem')[index];
  const highlighted = () =>
    screen.getAllByRole('listitem').flatMap((li, i) => (li.classList.contains('is-moved') ? [i] : []));

  it('離れた位置へ、番号を指定して一度に動かせる', () => {
    move('3', '1', 'before');
    expect(shown()).toEqual(['ページ 3', 'ページ 1', 'ページ 2']);
    expect(screen.getByText('3 ページを 1 ページの前へ移動しました')).toBeInTheDocument();
    expect(highlighted()).toEqual([0]);
    undo();
    expect(shown()).toEqual(ALL);
  });

  it('続けて動かしても、番号は元のページを指す', () => {
    move('1', '3');
    move('2', '1');
    expect(shown()).toEqual(['ページ 3', 'ページ 1', 'ページ 2']);
  });

  it('動かせない指定は理由を出し、並びを変えない', () => {
    clickNth('削除', 1);
    move('2', '1');
    expect(screen.getByRole('alert')).toHaveTextContent('2 ページは削除されています');
    expect(shown()).toEqual(['ページ 1', 'ページ 3']);
  });

  it('カードをドラッグして動かせる', () => {
    const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '', files: [] });
    fireEvent.dragStart(card(0), { dataTransfer: dataTransfer() });
    fireEvent.dragOver(card(2), { dataTransfer: dataTransfer() });
    expect(card(2)).toHaveClass('is-drop-after');
    fireEvent.drop(card(2), { dataTransfer: dataTransfer() });
    expect(shown()).toEqual(['ページ 2', 'ページ 3', 'ページ 1']);
  });

  it('表示サイズを切り替えられる', () => {
    const size = within(screen.getByRole('group', { name: 'ページの表示サイズ' }));
    expect(screen.getByRole('list')).toHaveClass('is-medium');
    fireEvent.click(size.getByRole('button', { name: '大' }));
    expect(screen.getByRole('list')).toHaveClass('is-large');
  });
});

describe('PDF ページ操作の読み込み', () => {
  it('使えない PDF を落としても今の作業は残し、名前と理由を知らせる', async () => {
    clickNth('削除', 0);
    select(new File(['%PDF-1.7\n%%EOF'], '壊れた資料.pdf', { type: 'application/pdf' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '壊れた資料.pdf を開けませんでした。ファイルを読み込めませんでした',
    );
    expect(shown()).toEqual(['ページ 2', 'ページ 3']);
    expect(screen.getByText(/^資料\.pdf/)).toBeInTheDocument();
  });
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

  it('残したページと回転を、そのまま書き出す', async () => {
    clickNth('削除', 0);
    clickNth('右に90度回転', 0);
    clickNth('削除', 1);
    undo();
    fireEvent.click(button('1つの PDF にまとめる'));
    await waitFor(() => expect(button('1つの PDF にまとめる')).toBeEnabled());
    expect(extractToSinglePdf).toHaveBeenCalledWith(expect.anything(), [2, 3], { 2: 90 });
  });
});
