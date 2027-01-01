import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
import { inspectImage, prepareImage } from '../../lib/epub/image';
import { makeZip, readBack } from './testZip';
import { createThumbnail } from './thumbnail';
import { type LoadedZip, openZip } from './zip';
import { ZipImagesTool } from './ZipImagesTool';

vi.mock('../../lib/download', async (original) => ({
  ...(await original<typeof import('../../lib/download')>()),
  downloadBlob: vi.fn(),
}));
// jsdom は画像を描画できないため、縮小処理だけ差し替える
vi.mock('./thumbnail', () => ({ createThumbnail: vi.fn() }));
// 1バイト目が 0 の画像は壊れているものとして扱う
vi.mock('../../lib/epub/image', () => ({ prepareImage: vi.fn(), inspectImage: vi.fn() }));
vi.mock('./zip', async (original) => {
  const actual = await original<typeof import('./zip')>();
  return { ...actual, openZip: vi.fn(actual.openZip) };
});

const FIVE = {
  '001.jpg': [1],
  '002.jpg': [2],
  '003.jpg': [3],
  '004.jpg': [4],
  '005.jpg': [5],
};

const zipFile = async (files: Record<string, number[]>, name = 'sample.zip') =>
  new File([await makeZip(files)], name);

const drop = (file: File) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: [file] } });

/** カードを画面の順に「新しい名前」または「新しい名前←元の名前」で返す。 */
const cards = () =>
  screen.queryAllByRole('listitem').map((li) => {
    const original = li.querySelector('.thumb-original')?.textContent;
    const name = li.querySelector('.thumb-name')!.textContent!;
    return original ? `${name}←${original.replace('元 ', '')}` : name;
  });

const button = (name: string) => screen.getByRole('button', { name });

async function openTool(files: Record<string, number[]> = FIVE) {
  render(
    <SessionProvider>
      <ZipImagesTool />
    </SessionProvider>,
  );
  drop(await zipFile(files));
  await waitFor(() => expect(cards()).toHaveLength(Object.keys(files).length));
}

async function move(source: string, target: string, side: '前' | '後ろ' = '後ろ') {
  const user = userEvent.setup();
  const from = screen.getByLabelText('動かす画像の番号');
  const to = screen.getByLabelText('移動先の番号');
  await user.clear(from);
  await user.type(from, source);
  await user.clear(to);
  await user.type(to, target);
  await user.selectOptions(screen.getByLabelText('前か後ろか'), side);
  await user.click(button('移動'));
}

const MOVED_2_AFTER_4 = [
  '001.jpg',
  '002.jpg←003.jpg',
  '003.jpg←004.jpg',
  '004.jpg←002.jpg',
  '005.jpg',
];

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
  vi.mocked(createThumbnail).mockReset().mockResolvedValue('data:image/jpeg;base64,AA==');
  vi.mocked(prepareImage)
    .mockReset()
    .mockImplementation(async (image) => {
      const bytes = new Uint8Array(await image.arrayBuffer());
      if (bytes[0] === 0) throw new Error('画像を読み込めませんでした');
      return { width: 1000, height: 1500, type: 'jpeg', bytes };
    });
});

describe('ZipImagesTool', () => {
  it('番号で動かすと新しい名前と元の名前が出る', async () => {
    await openTool();
    expect(button('移動')).toBeDisabled();
    await move('2', '4');
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    expect(screen.getByRole('status')).toHaveTextContent('2 を 4 の後ろへ移動しました');
  });

  it('「前」を選ぶと移動先の前に入る', async () => {
    await openTool();
    await move('4', '2', '前');
    expect(cards().slice(1, 4)).toEqual(['002.jpg←004.jpg', '003.jpg←002.jpg', '004.jpg←003.jpg']);
    expect(screen.getByRole('status')).toHaveTextContent('4 を 2 の前へ移動しました');
  });

  it('並び替えた ZIP をダウンロードできる', async () => {
    await openTool();
    expect(button('ZIP をダウンロード')).toBeDisabled();
    await move('2', '4');
    fireEvent.click(button('ZIP をダウンロード'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
    expect(name).toBe('sample_並び替え.zip');
    expect((await readBack(blob)).out).toEqual({
      '001.jpg': [1],
      '002.jpg': [3],
      '003.jpg': [4],
      '004.jpg': [2],
      '005.jpg': [5],
    });
  });

  it('1つ戻す・最初の並びに戻す', async () => {
    await openTool();
    await move('2', '4');
    await move('5', '1');
    expect(cards()).not.toEqual(MOVED_2_AFTER_4);
    fireEvent.click(button('1つ戻す'));
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    fireEvent.click(button('最初の並びに戻す'));
    expect(cards()).toEqual(Object.keys(FIVE));
    expect(button('ZIP をダウンロード')).toBeDisabled();
    fireEvent.click(button('1つ戻す'));
    expect(cards()).toEqual(MOVED_2_AFTER_4);
  });

  it('存在しない番号では動かない', async () => {
    await openTool();
    await move('9', '1');
    expect(screen.getByRole('alert')).toHaveTextContent('9番の画像はありません');
    expect(cards()).toEqual(Object.keys(FIVE));
  });

  it('効果のない移動は履歴に積まず、その旨を伝える', async () => {
    await openTool();
    await move('2', '1');
    expect(screen.getByRole('status')).toHaveTextContent('すでにその位置にあります');
    expect(button('1つ戻す')).toBeDisabled();
    expect(button('ZIP をダウンロード')).toBeDisabled();
  });

  it('壊れた ZIP や別形式を落としても作業は残る', async () => {
    await openTool();
    await move('2', '4');
    drop(new File(['x'], 'memo.txt'));
    expect(screen.getByRole('alert')).toHaveTextContent('ZIP ファイルを選択してください');
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    drop(new File(['x'], 'broken.zip'));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('ファイルを読み込めませんでした'),
    );
    expect(cards()).toEqual(MOVED_2_AFTER_4);
  });

  it('読み込み中に別の ZIP を選ぶと古い結果を捨てる', async () => {
    const slow = await openZip(await zipFile({ '001.jpg': [1] }));
    let finishSlow!: (zip: LoadedZip) => void;
    render(
      <SessionProvider>
        <ZipImagesTool />
      </SessionProvider>,
    );
    vi.mocked(openZip).mockReturnValueOnce(new Promise((resolve) => (finishSlow = resolve)));
    drop(new File(['x'], 'slow.zip'));
    expect(screen.getByText('ZIP を読み込み中…')).toBeInTheDocument();
    drop(await zipFile({ '801.jpg': [1], '802.jpg': [2] }));
    await waitFor(() => expect(cards()).toEqual(['801.jpg', '802.jpg']));
    finishSlow(slow);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cards()).toEqual(['801.jpg', '802.jpg']);
  });

  it('ツールを離れる前に始めた読み込みが、戻ったあとの作業を上書きしない', async () => {
    const slow = await openZip(await zipFile({ '901.jpg': [1] }));
    let finishSlow!: (zip: LoadedZip) => void;
    const app = (visible: boolean) => (
      <SessionProvider>{visible && <ZipImagesTool />}</SessionProvider>
    );
    const { rerender } = render(app(true));
    vi.mocked(openZip).mockReturnValueOnce(new Promise((resolve) => (finishSlow = resolve)));
    drop(new File(['x'], 'slow.zip'));
    rerender(app(false));
    rerender(app(true));
    drop(await zipFile(FIVE));
    await waitFor(() => expect(cards()).toHaveLength(5));
    await move('2', '4');
    finishSlow(slow);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(cards()).toEqual(MOVED_2_AFTER_4);
  });

  it('←→ で隣へ動かせる', async () => {
    await openTool();
    expect(button('001.jpg を前へ移動')).toBeDisabled();
    expect(button('005.jpg を後ろへ移動')).toBeDisabled();
    fireEvent.click(button('001.jpg を後ろへ移動'));
    expect(cards().slice(0, 3)).toEqual(['001.jpg←002.jpg', '002.jpg←001.jpg', '003.jpg']);
  });

  it('書き出しに失敗したら知らせる', async () => {
    const zip = await openZip(await zipFile(FIVE));
    vi.mocked(openZip).mockResolvedValueOnce({
      ...zip,
      build: () => Promise.reject(new Error('out of memory')),
    });
    await openTool();
    await move('2', '4');
    fireEvent.click(button('ZIP をダウンロード'));
    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent('ZIP の作成に失敗しました'),
    );
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    expect(button('ZIP をダウンロード')).toBeEnabled();
  });

  it('番号のない画像だけのときは番号の入力欄を無効にする', async () => {
    await openTool({ 'a.jpg': [1], 'b.jpg': [2] });
    expect(
      screen.getByText('ファイル名に番号がないため、ドラッグか ←→ で動かしてください'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('動かす画像の番号')).toBeDisabled();
    expect(screen.getByLabelText('移動先の番号')).toBeDisabled();
  });

  it('枚数と、そのまま残すファイルを知らせる', async () => {
    render(
      <SessionProvider>
        <ZipImagesTool />
      </SessionProvider>,
    );
    drop(await zipFile({ '1.jpg': [1], 'a.txt': [1], 'b.heic': [1], 'c.txt': [1], 'd.txt': [1] }));
    expect(
      await screen.findByText(
        '1 枚の画像 ・ 画像以外の 4 件はそのまま残します（a.txt、b.heic、c.txt ほか1件）',
      ),
    ).toBeInTheDocument();
  });

  it('同じ名前の画像があるときは、連番に振り直すことを知らせる', async () => {
    await openTool({ '001.jpg': [1], '001.png': [2], '002.jpg': [3] });
    const notice = '同じ名前の画像があるため、全体を 001 からの連番に振り直します';
    expect(screen.queryByText(notice)).not.toBeInTheDocument();
    fireEvent.click(
      within(screen.getAllByRole('listitem')[0]).getByRole('button', { name: /後ろへ/ }),
    );
    expect(screen.getByText(notice)).toBeInTheDocument();
    expect(cards()).toEqual(['001.png', '002.jpg←001.jpg', '003.jpg←002.jpg']);
  });
});

describe('サムネイル', () => {
  it('壊れた画像があっても残りのサムネイルを作る', async () => {
    // 呼び出し順ではなく中身（0 バイト）で失敗させる
    vi.mocked(createThumbnail).mockImplementation((image) =>
      image.size === 0
        ? Promise.reject(new Error('画像を読み込めませんでした'))
        : Promise.resolve('data:image/jpeg;base64,AA=='),
    );
    await openTool({ '001.jpg': [1], '002.jpg': [], '003.jpg': [3] });
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(2));
    const second = screen.getAllByRole('listitem')[1];
    expect(within(second).getByText('表示できません')).toBeInTheDocument();

    await move('2', '3');
    fireEvent.click(button('ZIP をダウンロード'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalledTimes(1));
    const { out } = await readBack(vi.mocked(downloadBlob).mock.calls[0][0]);
    expect(out).toEqual({ '001.jpg': [1], '002.jpg': [3], '003.jpg': [] });
  });

  it('ツールを離れて戻ると続きから作る', async () => {
    let calls = 0;
    // 3枚目で止めておき、2枚だけ作成済みの状態でツールを離れる
    vi.mocked(createThumbnail).mockImplementation(() => {
      calls += 1;
      return calls === 3 ? new Promise(() => {}) : Promise.resolve('data:image/jpeg;base64,AA==');
    });
    const app = (visible: boolean) => (
      <SessionProvider>{visible && <ZipImagesTool />}</SessionProvider>
    );
    const { rerender } = render(app(true));
    drop(await zipFile(FIVE));
    await waitFor(() => expect(calls).toBe(3));
    await move('2', '4');

    rerender(app(false));
    expect(cards()).toHaveLength(0);
    rerender(app(true));
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(5));
    expect(calls).toBe(3 + 3); // 作成済みの2枚は作り直さず、残り3枚だけ
  });
});

describe('表示サイズ', () => {
  const grid = () => screen.getByRole('list');
  const sizeButton = (name: string) =>
    within(screen.getByRole('group', { name: '画像の表示サイズ' })).getByRole('button', { name });

  it('最初は中で、大・小に切り替えられる', async () => {
    await openTool();
    expect(sizeButton('中')).toHaveAttribute('aria-pressed', 'true');
    expect(grid()).toHaveClass('is-medium');

    fireEvent.click(sizeButton('大'));
    expect(sizeButton('大')).toHaveAttribute('aria-pressed', 'true');
    expect(sizeButton('中')).toHaveAttribute('aria-pressed', 'false');
    expect(grid()).toHaveClass('is-large');
    expect(grid()).not.toHaveClass('is-medium');

    fireEvent.click(sizeButton('小'));
    expect(grid()).toHaveClass('is-small');
  });

  it('切り替えても並び・強調・メッセージはそのままで、サムネイルを作り直さない', async () => {
    await openTool();
    await waitFor(() => expect(screen.getAllByRole('img')).toHaveLength(5));
    await move('2', '4');
    vi.mocked(createThumbnail).mockClear();

    fireEvent.click(sizeButton('大'));
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    expect(screen.getAllByRole('listitem')[3]).toHaveClass('is-moved');
    expect(screen.getByRole('status')).toHaveTextContent('2 を 4 の後ろへ移動しました');
    expect(createThumbnail).not.toHaveBeenCalled();
  });

  it('ツールを離れて戻っても選んだサイズのまま', async () => {
    const app = (visible: boolean) => (
      <SessionProvider>{visible && <ZipImagesTool />}</SessionProvider>
    );
    const { rerender } = render(app(true));
    drop(await zipFile(FIVE));
    await waitFor(() => expect(cards()).toHaveLength(5));
    fireEvent.click(sizeButton('大'));

    rerender(app(false));
    rerender(app(true));
    expect(grid()).toHaveClass('is-large');
  });

  describe('見ていた場所を保つ', () => {
    const top = (index: number) =>
      screen.getAllByRole('listitem')[index].getBoundingClientRect().top;
    let scrolled = 0;

    // jsdom には配置がないため、中は 2 列×高さ 200、大は 1 列×高さ 400 で並び、
    // 操作欄が画面の上から 60 までを覆っていることにする
    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
        this: Element,
      ) {
        if (this.matches('.sticky-controls')) return new DOMRect(0, 0, 0, 60);
        if (!this.matches('.thumb')) return new DOMRect();
        const index = [...this.parentElement!.children].indexOf(this);
        const [columns, height] = grid().classList.contains('is-large') ? [1, 400] : [2, 200];
        return new DOMRect(0, Math.floor(index / columns) * height - scrolled, 0, height);
      });
      vi.spyOn(window, 'scrollBy').mockImplementation((_x, y) => {
        scrolled += y;
      });
    });
    afterEach(() => vi.restoreAllMocks());

    it('見えている最初の画像を残し、続けて切り替えてもずれない', async () => {
      scrolled = 50; // 1 行目は半分以上隠れ、2 行目の先頭（3 枚目）が基準になる
      await openTool();
      expect(top(2)).toBe(150);
      for (const size of ['大', '中', '大', '中']) {
        fireEvent.click(sizeButton(size));
        expect(top(2)).toBe(150);
      }
    });

    it('動かした画像が見えていれば、それを残す', async () => {
      scrolled = 50;
      await openTool();
      await move('2', '4');
      fireEvent.click(sizeButton('大'));
      expect(top(3)).toBe(150);
    });

    it('上が操作欄に隠れていた画像は、隠れない位置まで下げる', async () => {
      scrolled = 30;
      await openTool();
      expect(top(0)).toBe(-30);
      fireEvent.click(sizeButton('大'));
      expect(top(0)).toBe(60);
    });
  });
});

describe('ドラッグと強調表示', () => {
  // jsdom には DragEvent も座標もないため、落とした側は常に「後ろ」になる（左右の判定は dropSide でテスト）
  const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '', files: [] });
  const card = (index: number) => screen.getAllByRole('listitem')[index];
  const highlighted = () =>
    screen
      .getAllByRole('listitem')
      .flatMap((li, i) => (li.classList.contains('is-moved') ? [i] : []));

  it('カードをドラッグして動かせる', async () => {
    await openTool();
    fireEvent.dragStart(card(1), { dataTransfer: dataTransfer() });
    fireEvent.dragOver(card(3), { dataTransfer: dataTransfer() });
    expect(card(3)).toHaveClass('is-drop-after');
    fireEvent.drop(card(3), { dataTransfer: dataTransfer() });
    expect(cards()).toEqual(MOVED_2_AFTER_4);
    expect(document.querySelector('.is-drop-after')).toBeNull();
  });

  it('カードに入った直後に放しても動く', async () => {
    await openTool();
    fireEvent.dragStart(card(1), { dataTransfer: dataTransfer() });
    // 取り消さない（true が返る）と、ブラウザは直後の drop を発生させない
    expect(fireEvent.dragEnter(card(3), { dataTransfer: dataTransfer() })).toBe(false);
    fireEvent.drop(card(3), { dataTransfer: dataTransfer() });
    expect(cards()).toEqual(MOVED_2_AFTER_4);
  });

  it('外から来たファイルのドラッグには反応しない', async () => {
    await openTool();
    fireEvent.dragOver(card(3), { dataTransfer: dataTransfer() });
    expect(card(3)).not.toHaveClass('is-drop-after');
    fireEvent.drop(card(3), { dataTransfer: dataTransfer() });
    expect(cards()).toEqual(Object.keys(FIVE));
  });

  it('動いた画像を強調し、次の操作で外す', async () => {
    await openTool();
    await move('1-2', '4');
    expect(highlighted()).toEqual([2, 3]);
    fireEvent.click(button('1つ戻す'));
    expect(highlighted()).toEqual([]);
  });
});

describe('EPUB の書き出し', () => {
  const openPanel = () => fireEvent.click(button('EPUB をダウンロード'));
  const save = async () => {
    fireEvent.click(button('EPUB を保存'));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
    const { out, zip } = await readBack(blob);
    return { name, out, opf: await zip.file('OEBPS/package.opf')!.async('string') };
  };

  it('並びを変えていなくても書き出せる', async () => {
    await openTool();
    expect(button('ZIP をダウンロード')).toBeDisabled();
    expect(screen.queryByLabelText('タイトル')).toBeNull();
    openPanel();
    expect(screen.getByLabelText('タイトル')).toHaveValue('sample');
    const { name, opf } = await save();
    expect(name).toBe('sample.epub');
    expect(opf).toContain('<dc:title>sample</dc:title>');
    expect(opf).toContain('page-progression-direction="rtl"');
  });

  it('並び替えた順と設定を反映する', async () => {
    await openTool();
    await move('2', '4');
    openPanel();
    fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: 'まんが' } });
    fireEvent.click(button('左開き'));
    const { out, opf } = await save();
    expect([1, 2, 3, 4, 5].map((n) => out[`OEBPS/images/p000${n}.jpg`][0])).toEqual([
      1, 3, 4, 2, 5,
    ]);
    expect(opf).toContain('<dc:title>まんが</dc:title>');
    expect(opf).toContain('page-progression-direction="ltr"');
  });

  it('「余白を切り落とす」を反映する', async () => {
    const margins = { left: 100, top: 100, right: 100, bottom: 100 };
    vi.mocked(inspectImage).mockReset().mockResolvedValue({ width: 1000, height: 1500, margins });
    await openTool();
    openPanel();
    fireEvent.click(screen.getByLabelText('余白を切り落とす'));
    await save();
    expect(vi.mocked(prepareImage).mock.calls.map(([, trim]) => trim)).toEqual([
      undefined,
      ...Array(4).fill(margins),
    ]);
  });

  it('今の並び順で切り取りを確認できる', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:page');
    URL.revokeObjectURL = vi.fn();
    const margins = { left: 100, top: 100, right: 100, bottom: 100 };
    vi.mocked(inspectImage).mockReset().mockResolvedValue({ width: 1000, height: 1500, margins });
    await openTool();
    await move('1', '5');
    openPanel();
    expect(screen.queryByRole('button', { name: '切り取りを確認' })).toBeNull();
    fireEvent.click(screen.getByLabelText('余白を切り落とす'));
    fireEvent.click(button('切り取りを確認'));
    const dialog = await screen.findByRole('dialog', { name: '切り取りの確認：sample.zip' });
    // 2枚目が先頭（表紙）になったので、3枚目から示す
    await waitFor(() =>
      expect(
        within(dialog)
          .getAllByRole('figure')
          .map((f) => f.textContent),
      ).toEqual(['003.jpg', '004.jpg', '005.jpg', '001.jpg']),
    );
  });

  it('設定を開いている間は、閉じるボタンになる', async () => {
    await openTool();
    openPanel();
    expect(screen.queryByRole('button', { name: 'EPUB をダウンロード' })).toBeNull();
    fireEvent.click(button('EPUB の設定を閉じる'));
    expect(screen.queryByRole('button', { name: 'EPUB を保存' })).toBeNull();
    expect(button('EPUB をダウンロード')).toBeInTheDocument();
  });

  it('EPUB に入らないファイルを、書き出す前に示す', async () => {
    const files = { ...FIVE, 'cover.avif': [9] };
    render(
      <SessionProvider>
        <ZipImagesTool />
      </SessionProvider>,
    );
    drop(await zipFile(files));
    await waitFor(() => expect(cards()).toHaveLength(5));
    openPanel();
    expect(
      screen.getByText('EPUB に入らないファイルが 1 件あります（cover.avif）'),
    ).toBeInTheDocument();
  });

  it('読めない画像があれば、理由を示して保存しない', async () => {
    await openTool({ ...FIVE, '006.jpg': [0] });
    openPanel();
    fireEvent.click(button('EPUB を保存'));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '006.jpg を読み込めないため、EPUB を作成できませんでした',
    );
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('別の ZIP を開くとタイトルが変わる', async () => {
    await openTool();
    openPanel();
    fireEvent.change(screen.getByLabelText('タイトル'), { target: { value: 'まんが' } });
    drop(await zipFile({ '001.jpg': [1] }, '2巻.zip'));
    await waitFor(() => expect(cards()).toHaveLength(1));
    expect(screen.getByLabelText('タイトル')).toHaveValue('2巻');
  });
});
