import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderProvider, useHeaderState } from '../../app/header';
import { SessionProvider } from '../../app/session';
import * as downloadModule from '../../lib/download';
import { ImageConvert } from './ImageConvert';
import { convertImage, loadSourceImage } from './convert';
import { formatInfo } from './logic';

// jsdom は画像を読み込めないため、読み込みと変換だけ差し替える
vi.mock('./convert', () => ({ loadSourceImage: vi.fn(), convertImage: vi.fn() }));

const TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  txt: 'text/plain',
};
const file = (name: string) => new File(['x'], name, { type: TYPES[name.split('.')[1]] });

beforeEach(() => {
  vi.mocked(loadSourceImage)
    .mockReset()
    .mockImplementation(async (source) => {
      if (source.name.startsWith('broken')) throw new Error('画像を読み込めませんでした');
      const element = { naturalWidth: 2000, naturalHeight: 1000 } as HTMLImageElement;
      return { element, takenAt: '2024:08:15 10:20:30' };
    });
  vi.mocked(convertImage)
    .mockReset()
    .mockImplementation(async (_source, { format, width, height }) => {
      const { mime, ext } = formatInfo(format);
      return { blob: new Blob(['y'], { type: mime }), ext, mime, width, height };
    });
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function Header() {
  const { header } = useHeaderState();
  return (
    <div>
      <div data-testid="meta">{header?.meta}</div>
      {header?.actions}
    </div>
  );
}
const open = () =>
  render(
    <SessionProvider>
      <HeaderProvider>
        <Header />
        <ImageConvert />
      </HeaderProvider>
    </SessionProvider>,
  );
const select = async (...files: File[]) => {
  await act(async () => {
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
  });
};
const button = (name: string) => screen.getByRole('button', { name });

describe('ImageConvert（受け取り）', () => {
  it('使えないファイルだけを渡されたら、理由を知らせる', async () => {
    open();
    await select(file('memo.txt'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'memo.txt（対応していないファイル形式です）を除外しました',
    );
  });

  it('使えるファイルと一緒に渡されても、除いたことが消えずに残る', async () => {
    open();
    await select(file('a.jpg'), file('memo.txt'));
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
    expect(screen.getByRole('alert')).toHaveTextContent('memo.txt');
  });

  it('壊れた画像はファイル名を示し、今の画像での作業は続けられる', async () => {
    open();
    await select(file('a.jpg'));
    await select(file('broken.png'));
    expect(screen.getByRole('alert')).toHaveTextContent('broken.png を読み込めませんでした');
    expect(screen.getByTestId('meta')).toHaveTextContent('a.jpg');
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
  });

  it('1枚のときは、元と同じ形式を最初に選ぶ', async () => {
    open();
    await select(file('a.webp'));
    expect(button('WebP')).toHaveClass('is-active');
  });
});

describe('ImageConvert（1枚の変換）', () => {
  it('設定を変えたら、その設定での変換が終わるまで保存できない', async () => {
    const save = vi.spyOn(downloadModule, 'downloadBlob').mockReturnValue();
    open();
    await select(file('a.jpg'));
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());

    fireEvent.click(button('PNG'));
    expect(button('ダウンロード')).toBeDisabled();
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
    fireEvent.click(button('ダウンロード'));
    expect(save.mock.calls[0][1]).toBe('a.png');
    expect(save.mock.calls[0][0].type).toBe('image/png');
  });

  it('YouTube サムネイルは、実際に保存する条件で 2MB 以下になる品質を選ぶ', async () => {
    const limit = 2 * 1024 * 1024;
    // 品質 74 でちょうど上限、75 では超える
    const sizeOf = (quality: number) => limit + (quality - 74) * 1000;
    vi.mocked(convertImage).mockImplementation(async (_source, { format, quality, width, height }) => {
      const { mime, ext } = formatInfo(format);
      const blob = { size: sizeOf(quality), type: mime } as Blob;
      return { blob, ext, mime, width, height };
    });
    open();
    await select(file('a.png'));
    await act(async () => {
      fireEvent.click(button('YouTube サムネイル（2MB）'));
    });
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
    const chosen = vi.mocked(convertImage).mock.calls.at(-1)![1];
    expect(chosen).toMatchObject({ width: 1280, height: 720, format: 'jpeg' });
    expect(sizeOf(chosen.quality)).toBeLessThanOrEqual(limit);
    expect(chosen.quality).toBeGreaterThanOrEqual(73);
  });
});

describe('ImageConvert（まとめて変換）', () => {
  const convert = async () => {
    const save = vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    await act(async () => {
      fireEvent.click(button('変換してダウンロード'));
    });
    return save;
  };

  it('何も選ばなければ、それぞれ元と同じ形式で保存する', async () => {
    open();
    await select(file('a.jpg'), file('b.png'), file('c.webp'), file('d.gif'));
    expect(button('元と同じ')).toHaveClass('is-active');
    const save = await convert();
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0][0].map((r) => r.name)).toEqual(['a.jpg', 'b.png', 'c.webp', 'd.png']);
  });

  it('1枚のときに選んだ形式や大きさを、まとめて変換に持ち込まない', async () => {
    open();
    await select(file('a.png'));
    fireEvent.change(screen.getByLabelText('幅 (px)'), { target: { value: '300' } });
    await select(file('a.jpg'), file('b.jpg'));
    expect(button('元と同じ')).toHaveClass('is-active');
    expect(button('100%')).toHaveClass('is-active');
  });

  it('長辺が空や範囲外のままでは変換せず、入力を促す', async () => {
    open();
    await select(file('a.jpg'), file('b.jpg'));
    fireEvent.click(button('長辺を指定'));
    fireEvent.change(screen.getByLabelText('長辺 (px)'), { target: { value: '' } });
    const save = await convert();
    expect(screen.getByRole('alert')).toHaveTextContent('長辺は 1〜9999 の数字で指定してください');
    expect(convertImage).not.toHaveBeenCalled();
    expect(save).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('長辺 (px)'), { target: { value: '800' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    await convert();
    expect(vi.mocked(convertImage).mock.calls[0][1]).toMatchObject({ width: 800, height: 400 });
  });

  it('変換中は選び直せない', async () => {
    let finish!: () => void;
    vi.mocked(convertImage).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = () =>
            resolve({ blob: new Blob(['y']), ext: 'jpg', mime: 'image/jpeg', width: 1, height: 1 });
        }),
    );
    open();
    await select(file('a.jpg'), file('b.jpg'));
    await convert();
    await select(file('c.jpg'), file('d.jpg'));
    expect(screen.getByRole('alert')).toHaveTextContent('変換中はファイルを選び直せません');
    expect(screen.getByText('a.jpg')).toBeInTheDocument();
    expect(button('選択を解除')).toBeDisabled();
    await act(async () => finish());
  });
});
