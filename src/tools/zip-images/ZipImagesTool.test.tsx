import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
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
