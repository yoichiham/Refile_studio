import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderProvider, useHeaderState } from '../../app/header';
import { SessionProvider } from '../../app/session';
import * as downloadModule from '../../lib/download';
import { HeicConvert } from './HeicConvert';
import { type HeicConvertResult, convertHeic } from './convert';

vi.mock('./convert', () => ({ convertHeic: vi.fn() }));

/** 1件ずつテストの合図で終わり、中止にはすぐに応じる変換。 */
let pending: { file: File; format: string; finish: () => void }[];

beforeEach(() => {
  pending = [];
  vi.mocked(convertHeic).mockImplementation(
    (file, format, _quality, signal) =>
      new Promise<HeicConvertResult>((resolve, reject) => {
        signal?.addEventListener('abort', () => reject(signal.reason));
        const ext = format === 'jpeg' ? 'jpg' : 'png';
        pending.push({ file, format, finish: () => resolve({ blob: new Blob([file.name]), ext }) });
      }),
  );
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function HeaderActions() {
  return <div>{useHeaderState().header?.actions}</div>;
}

const heic = (name: string) => new File(['x'], name);
const open = (...files: File[]) => {
  render(
    <SessionProvider>
      <HeaderProvider>
        <HeaderActions />
        <HeicConvert />
      </HeaderProvider>
    </SessionProvider>,
  );
  select(...files);
};
const select = (...files: File[]) =>
  fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
const button = (name: string) => screen.getByRole('button', { name });
const names = () => screen.queryAllByRole('listitem').map((li) => li.textContent);

describe('HeicConvert（1枚）', () => {
  it('変換の途中で中止でき、すぐに変換し直せる', async () => {
    open(heic('a.heic'));
    fireEvent.click(button('変換する'));
    expect(button('変換する')).toBeDisabled();
    fireEvent.click(button('中止'));
    await waitFor(() => expect(button('変換する')).toBeEnabled());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(button('ダウンロード')).toBeDisabled();

    fireEvent.click(button('変換する'));
    pending[1].finish();
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
  });

  it('変換中に形式を変えたら、前の形式の結果は使わない', async () => {
    const save = vi.spyOn(downloadModule, 'downloadBlob').mockImplementation(() => {});
    open(heic('a.heic'));
    fireEvent.click(button('変換する'));
    fireEvent.click(button('PNG'));
    pending[0].finish();
    await waitFor(() => expect(button('変換する')).toBeEnabled());
    expect(button('ダウンロード')).toBeDisabled();

    fireEvent.click(button('変換する'));
    expect(pending[1].format).toBe('png');
    pending[1].finish();
    await waitFor(() => expect(button('ダウンロード')).toBeEnabled());
    fireEvent.click(button('ダウンロード'));
    expect(save.mock.calls[0][1]).toBe('a.png');
  });
});

describe('HeicConvert（複数枚）', () => {
  it('中止すると変換中の1枚もすぐに止まり、終わった分は保存できる', async () => {
    const save = vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    open(heic('a.heic'), heic('b.heic'), heic('c.heic'));
    fireEvent.click(button('変換してダウンロード'));
    pending[0].finish();
    await waitFor(() => expect(pending).toHaveLength(2));
    fireEvent.click(button('中止'));
    fireEvent.click(await screen.findByRole('button', { name: '変換できた 1 件を保存' }));
    expect(save.mock.calls[0][0].map((r) => r.name)).toEqual(['a.jpg']);
    expect(names()).toEqual(['1.a.heic完了', '2.b.heic待機中', '3.c.heic待機中']);
  });

  it('変換中にファイルを選び直しても、今の変換を続ける', async () => {
    open(heic('a.heic'), heic('b.heic'));
    fireEvent.click(button('変換してダウンロード'));
    select(heic('c.heic'));
    expect(screen.getByRole('alert')).toHaveTextContent(
      '変換中はファイルを選び直せません。中止してから選んでください',
    );
    expect(names()).toEqual(['1.a.heic変換中…', '2.b.heic待機中']);
    expect(button('選択を解除')).toBeDisabled();
  });
});
