import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderProvider, useHeaderState } from '../../app/header';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
import { AudioConvert } from './AudioConvert';
import { type ConvertOptions, convertAudio } from './encode';

vi.mock('../../lib/download', () => ({ downloadBlob: vi.fn() }));
vi.mock('./encode', () => ({ convertAudio: vi.fn() }));

/** 変換の途中で止めておき、進み具合と結果はテストから送る。 */
let options: ConvertOptions;
let finish: (result: { blob: Blob; ext: string }) => void;
let fail: (reason: unknown) => void;

const Header = () => <header>{useHeaderState().header?.actions}</header>;
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.mocked(downloadBlob).mockClear();
  vi.mocked(convertAudio).mockImplementation((_file, _format, _kbps, given) => {
    options = given;
    return new Promise((resolve, reject) => {
      finish = resolve;
      fail = reject;
    });
  });
  const { container } = render(
    <SessionProvider>
      <HeaderProvider>
        <Header />
        <AudioConvert />
      </HeaderProvider>
    </SessionProvider>,
  );
  const input = container.querySelector('input[type="file"]')!;
  fireEvent.change(input, { target: { files: [new File(['a'], '曲.flac')] } });
  click('変換してダウンロード');
});

describe('AudioConvert', () => {
  it('変換の進み具合を出し、終わったら保存する', async () => {
    expect(screen.getByText('読み込み中…')).toBeInTheDocument();
    act(() => options.onProgress(0.456));
    expect(screen.getByRole('status')).toHaveTextContent('変換中… 46%');
    const blob = new Blob(['mp3']);
    await act(async () => finish({ blob, ext: 'mp3' }));
    expect(downloadBlob).toHaveBeenCalledWith(blob, '曲.mp3');
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('中止すると、保存もエラーの表示もせずに元の画面へ戻る', async () => {
    act(() => options.onProgress(0.1));
    click('中止');
    expect(options.signal.aborted).toBe(true);
    await act(async () => fail(options.signal.reason));
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: '変換してダウンロード' })).toBeEnabled();
    expect(downloadBlob).not.toHaveBeenCalled();
  });

  it('失敗した理由を出す', async () => {
    await act(async () => fail(new Error('変換できませんでした')));
    expect(screen.getByRole('alert')).toHaveTextContent('変換できませんでした');
  });
});
