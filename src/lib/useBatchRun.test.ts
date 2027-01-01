import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBatchRun } from './useBatchRun';
import * as downloadModule from './download';

interface Named {
  name: string;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('useBatchRun', () => {
  it('進捗が進み、完了後に downloadResults が呼ばれる', async () => {
    const downloadSpy = vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    const files: Named[] = [{ name: 'a' }, { name: 'b' }];
    const convert = async (f: Named) => ({ name: f.name, blob: new Blob([f.name]) });

    let runPromise!: Promise<void>;
    act(() => {
      runPromise = result.current.run(files, convert, { zipName: 'out.zip' });
    });
    expect(result.current.busy).toBe(true);

    await act(async () => {
      await runPromise;
    });

    expect(result.current.busy).toBe(false);
    expect(downloadSpy).toHaveBeenCalledTimes(1);
    expect(downloadSpy.mock.calls[0][1]).toBe('out.zip');
  });

  it('cancel() を呼ぶと以降の処理が中断される', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    const files: Named[] = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
    let convertCount = 0;
    const convert = async (f: Named) => {
      convertCount++;
      if (f.name === 'a') {
        act(() => result.current.cancel());
      }
      return { name: f.name, blob: new Blob([f.name]) };
    };

    let runPromise!: Promise<void>;
    act(() => {
      runPromise = result.current.run(files, convert, { zipName: 'out.zip' });
    });
    await act(async () => {
      await runPromise;
    });

    expect(convertCount).toBe(1);
    expect(result.current.busy).toBe(false);
  });

  it('中止しても、それまでに変換できた分は残り、あとから保存できる', async () => {
    const downloadSpy = vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    const files: Named[] = [{ name: 'a' }, { name: 'b' }, { name: 'c' }];
    const convert = async (f: Named) => {
      if (f.name === 'b') act(() => result.current.cancel());
      return { name: f.name, blob: new Blob([f.name]) };
    };

    await act(async () => {
      await result.current.run(files, convert, { zipName: 'out.zip' });
    });
    expect(downloadSpy).not.toHaveBeenCalled();
    expect(result.current.cancelled).toBe(true);
    expect(result.current.finished.map((r) => r.name)).toEqual(['a', 'b']);

    await act(async () => {
      await result.current.saveFinished();
    });
    expect(downloadSpy).toHaveBeenCalledWith(result.current.finished, 'out.zip');

    act(() => result.current.reset());
    expect(result.current.cancelled).toBe(false);
    expect(result.current.finished).toEqual([]);
  });

  it('中止を受け付けてから止まるまでは、止めている途中だと分かる', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    let finish!: () => void;
    const convert = (f: Named) =>
      new Promise<{ name: string; blob: Blob }>((resolve) => {
        finish = () => resolve({ name: f.name, blob: new Blob([f.name]) });
      });

    let runPromise!: Promise<void>;
    act(() => {
      runPromise = result.current.run([{ name: 'a' }, { name: 'b' }], convert, { zipName: 'out.zip' });
    });
    expect(result.current.stopping).toBe(false);
    act(() => result.current.cancel());
    expect(result.current.busy).toBe(true);
    expect(result.current.stopping).toBe(true);

    finish();
    await act(async () => {
      await runPromise;
    });
    expect(result.current.stopping).toBe(false);
  });

  it('downloadResults が失敗しても呼び出し側に例外を投げずエラーを公開する', async () => {
    // ZIP 生成の失敗（JSZip の動的 import 失敗・大量ファイルでのメモリ不足など）を
    // 握りつぶすと、ファイルもエラーも出ない「完全な無反応」になる。
    vi.spyOn(downloadModule, 'downloadResults').mockRejectedValue(new Error('ZIP生成に失敗'));
    const { result } = renderHook(() => useBatchRun());
    const files: Named[] = [{ name: 'a' }];
    const convert = async (f: Named) => ({ name: f.name, blob: new Blob([f.name]) });

    await act(async () => {
      await expect(result.current.run(files, convert, { zipName: 'out.zip' })).resolves.toBeUndefined();
    });

    expect(result.current.busy).toBe(false);
    expect(result.current.error).toBe('ZIP生成に失敗');
  });

  it('変換がすべて成功すれば error は null のまま', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    const convert = async (f: Named) => ({ name: f.name, blob: new Blob([f.name]) });

    await act(async () => {
      await result.current.run([{ name: 'a' }], convert, { zipName: 'out.zip' });
    });

    expect(result.current.error).toBeNull();
  });

  it('部分失敗時は failures に反映される', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { result } = renderHook(() => useBatchRun());
    const files: Named[] = [{ name: 'a' }, { name: 'b' }];
    const convert = async (f: Named) => {
      if (f.name === 'b') throw new Error('失敗理由');
      return { name: f.name, blob: new Blob([f.name]) };
    };

    await act(async () => {
      await result.current.run(files, convert, { zipName: 'out.zip' });
    });

    await waitFor(() => {
      expect(result.current.failures).toEqual([{ fileName: 'b', message: '失敗理由' }]);
    });
  });
});
