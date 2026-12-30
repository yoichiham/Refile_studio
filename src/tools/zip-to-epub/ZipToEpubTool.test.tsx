import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
import { inspectImage, prepareImage } from '../../lib/epub/image';
import { makeZip, readBack } from '../zip-images/testZip';
import { ZipToEpubTool } from './ZipToEpubTool';

vi.mock('../../lib/download', async (original) => ({
  ...(await original<typeof import('../../lib/download')>()),
  downloadBlob: vi.fn(),
}));
// jsdom は画像を読み込めない。1バイト目が 0 の画像は壊れているものとして扱う
vi.mock('../../lib/epub/image', () => ({ prepareImage: vi.fn(), inspectImage: vi.fn() }));

const zipFile = async (name: string, files: Record<string, number[]>) =>
  new File([await makeZip(files)], name);
const PAGES = { '001.jpg': [1], '010.jpg': [3], '002.jpg': [2] };

const tool = (
  <SessionProvider>
    <ZipToEpubTool />
  </SessionProvider>
);
const select = (...files: File[]) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
const rows = () => screen.queryAllByRole('listitem');
const button = (name: string) => screen.getByRole('button', { name });
const convert = () => fireEvent.click(button('EPUB に変換'));
const finished = () => waitFor(() => expect(button('EPUB に変換')).toBeEnabled());

const saved = () => vi.mocked(downloadBlob).mock.calls.map(([, name]) => name);
const opfOf = async (index: number) => {
  const { zip } = await readBack(vi.mocked(downloadBlob).mock.calls[index][0]);
  return zip.file('OEBPS/package.opf')!.async('string');
};

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
  vi.mocked(prepareImage)
    .mockReset()
    .mockImplementation(async (image) => {
      const bytes = new Uint8Array(await image.arrayBuffer());
      if (bytes[0] === 0) throw new Error('画像を読み込めませんでした');
      return { width: 1000, height: 1500, type: 'jpeg', bytes };
    });
});

describe('ZipToEpubTool', () => {
  it('複数の ZIP を順に変換し、1件ずつ保存する', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES), await zipFile('2巻.zip', PAGES));
    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toHaveTextContent('待機中');
    expect(screen.getByText(/許可してください/)).toBeInTheDocument();
    convert();
    await finished();
    expect(saved()).toEqual(['1巻.epub', '2巻.epub']);
    expect(rows()[1]).toHaveTextContent('完了');
    expect(rows()[1]).toHaveTextContent('3ページ');
  });

  it('ページをエクスプローラーと同じ順に並べる', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES));
    convert();
    await finished();
    const { out } = await readBack(vi.mocked(downloadBlob).mock.calls[0][0]);
    expect([1, 2, 3].map((n) => out[`OEBPS/images/p000${n}.jpg`])).toEqual([[1], [2], [3]]);
  });

  it('タイトルは ZIP の名前が最初の値で、変更でき、空なら最初の値に戻る', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES), await zipFile('2巻.zip', PAGES));
    const first = screen.getByLabelText('1巻.zip のタイトル');
    expect(first).toHaveValue('1巻');
    fireEvent.change(first, { target: { value: 'まんが 第1巻' } });
    fireEvent.change(screen.getByLabelText('2巻.zip のタイトル'), { target: { value: '  ' } });
    convert();
    await finished();
    expect(await opfOf(0)).toContain('<dc:title>まんが 第1巻</dc:title>');
    expect(await opfOf(1)).toContain('<dc:title>2巻</dc:title>');
    expect(saved()[0]).toBe('1巻.epub');
  });

  it('綴じ方向と「ずらす」が EPUB に反映される', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES));
    expect(button('右開き')).toHaveAttribute('aria-pressed', 'true');
    convert();
    await finished();
    expect(await opfOf(0)).toMatch(/page-0002" properties="page-spread-right"/);

    fireEvent.click(button('左開き'));
    fireEvent.click(screen.getByLabelText('見開きの組み合わせを1ページずらす'));
    convert();
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(2));
    const opf = await opfOf(1);
    expect(opf).toContain('page-progression-direction="ltr"');
    expect(opf).toMatch(/page-0002" properties="page-spread-right"/);
    expect(opf).toMatch(/page-0003" properties="page-spread-left"/);
  });

  it('「余白を切り落とす」は最初はオフで、オンにすると切る', async () => {
    const margins = { left: 100, top: 100, right: 100, bottom: 100 };
    vi.mocked(inspectImage).mockReset().mockResolvedValue({ width: 1000, height: 1500, margins });
    render(tool);
    select(await zipFile('1巻.zip', PAGES));
    expect(screen.getByLabelText('余白を切り落とす')).not.toBeChecked();
    convert();
    await finished();
    expect(inspectImage).not.toHaveBeenCalled();

    vi.mocked(prepareImage).mockClear();
    fireEvent.click(screen.getByLabelText('余白を切り落とす'));
    convert();
    await finished();
    expect(vi.mocked(prepareImage).mock.calls.map(([, trim]) => trim)).toEqual([
      undefined,
      margins,
      margins,
    ]);
  });

  it('「余白を切り落とす」がオンのときだけ、切り取りを確認できる', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:page');
    URL.revokeObjectURL = vi.fn();
    vi.mocked(inspectImage)
      .mockReset()
      .mockResolvedValue({
        width: 1000,
        height: 1500,
        margins: { left: 100, top: 100, right: 100, bottom: 100 },
      });
    render(tool);
    select(await zipFile('1巻.zip', PAGES), await zipFile('2巻.zip', PAGES));
    expect(screen.queryByRole('button', { name: '切り取りを確認' })).toBeNull();
    fireEvent.click(screen.getByLabelText('余白を切り落とす'));
    fireEvent.click(within(rows()[1]).getByRole('button', { name: '切り取りを確認' }));
    const dialog = await screen.findByRole('dialog', { name: '切り取りの確認：2巻.zip' });
    await waitFor(() =>
      expect(
        within(dialog)
          .getAllByRole('figure')
          .map((f) => f.textContent),
      ).toEqual(['002.jpg', '010.jpg']),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '閉じる' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('1件失敗しても続け、失敗した理由を示す', async () => {
    render(tool);
    select(
      await zipFile('1巻.zip', { '001.jpg': [1], '012.jpg': [0] }),
      new File(['zip ではない'], '2巻.zip'),
      await zipFile('3巻.zip', PAGES),
    );
    convert();
    await finished();
    expect(saved()).toEqual(['3巻.epub']);
    expect(rows()[0]).toHaveTextContent('失敗');
    expect(rows()[0]).toHaveTextContent('012.jpg を読み込めないため、EPUB を作成できませんでした');
    expect(rows()[1]).toHaveTextContent('ファイルを読み込めませんでした');
    expect(rows()[2]).toHaveTextContent('完了');
    expect(screen.getByRole('status')).toHaveTextContent('3 件中 2 件が失敗しました');
  });

  it('同じ名前の ZIP は別の名前で保存する', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES), await zipFile('1巻.zip', PAGES));
    convert();
    await finished();
    expect(saved()).toEqual(['1巻.epub', '1巻 (2).epub']);
  });

  it('EPUB に入れなかったファイルを示す', async () => {
    render(tool);
    select(await zipFile('1巻.zip', { ...PAGES, 'cover.avif': [9], 'readme.txt': [9] }));
    convert();
    await finished();
    expect(rows()[0]).toHaveTextContent(
      'EPUB に入れなかったファイルが 2 件あります（cover.avif、readme.txt）',
    );
  });

  it('20件を超える選択と ZIP 以外は受け付けない', async () => {
    render(tool);
    select(...Array.from({ length: 21 }, (_, i) => new File([], `${i}.zip`)));
    expect(screen.getByRole('alert')).toHaveTextContent('一度に処理できるのは20件までです');
    expect(rows()).toHaveLength(0);
    select(new File([], 'a.txt'), await zipFile('1巻.zip', PAGES));
    expect(screen.getByRole('alert')).toHaveTextContent('a.txt');
    expect(rows()).toHaveLength(1);
  });

  it('中止すると、変換中の巻が終わったところで止まる', async () => {
    let release = () => {};
    vi.mocked(prepareImage).mockImplementationOnce(async (image) => {
      await new Promise<void>((resolve) => (release = resolve));
      const bytes = new Uint8Array(await image.arrayBuffer());
      return { width: 1000, height: 1500, type: 'jpeg', bytes };
    });
    render(tool);
    select(await zipFile('1巻.zip', PAGES), await zipFile('2巻.zip', PAGES));
    convert();
    await waitFor(() => expect(prepareImage).toHaveBeenCalled());
    expect(rows()[0]).toHaveTextContent('変換中…');
    expect(screen.getByLabelText('1巻.zip のタイトル')).toBeDisabled();
    expect(button('左開き')).toBeDisabled();

    // 変換中は選び直せない
    select(await zipFile('9巻.zip', PAGES));
    expect(screen.getByRole('alert')).toHaveTextContent('変換中は ZIP を選び直せません');
    expect(rows()).toHaveLength(2);

    fireEvent.click(button('中止'));
    release();
    await finished();
    expect(saved()).toEqual(['1巻.epub']);
    expect(rows()[1]).toHaveTextContent('待機中');
  });

  it('ツールを離れても変換が続き、戻ると結果が見える', async () => {
    let release = () => {};
    vi.mocked(prepareImage).mockImplementationOnce(async (image) => {
      await new Promise<void>((resolve) => (release = resolve));
      const bytes = new Uint8Array(await image.arrayBuffer());
      return { width: 1000, height: 1500, type: 'jpeg', bytes };
    });
    const { rerender } = render(tool);
    select(await zipFile('1巻.zip', PAGES));
    convert();
    await waitFor(() => expect(prepareImage).toHaveBeenCalled());
    rerender(<SessionProvider>別のツール</SessionProvider>);
    expect(rows()).toHaveLength(0);
    rerender(tool);
    expect(rows()[0]).toHaveTextContent('変換中…');
    expect(button('EPUB に変換')).toBeDisabled();
    release();
    await finished();
    expect(saved()).toEqual(['1巻.epub']);
    expect(within(rows()[0]).getByText('完了')).toBeInTheDocument();
  });

  it('選択を消せる', async () => {
    render(tool);
    select(await zipFile('1巻.zip', PAGES));
    fireEvent.click(button('選択したファイルを削除'));
    expect(rows()).toHaveLength(0);
  });
});
