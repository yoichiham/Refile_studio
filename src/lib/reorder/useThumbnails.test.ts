import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useThumbnails } from './useThumbnails';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

type Session = { thumbs: Map<number, string | null> };
const session = (): Session => ({ thumbs: new Map() });
const keys = () => [1, 2, 3];
const pass = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

describe('useThumbnails', () => {
  it('順に作り、作れないものは null にして続ける。終わったら片付ける', async () => {
    const close = vi.fn();
    const open = () => ({
      make: async (n: number) => {
        if (n === 2) throw new Error('壊れた画像');
        return `data:${n}`;
      },
      close,
    });
    const current = session();
    let renders = 0;
    renderHook(() => {
      renders += 1;
      useThumbnails(current, keys, open);
    });
    const before = renders;
    await pass(300);
    expect([...current.thumbs]).toEqual([
      [1, 'data:1'],
      [2, null],
      [3, 'data:3'],
    ]);
    expect(renders).toBeGreaterThan(before);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('離れたら止めて片付け、戻ると残りだけを作る', async () => {
    const made: number[] = [];
    const close = vi.fn();
    const open = () => ({
      make: async (n: number) => {
        await new Promise((resolve) => setTimeout(resolve, 100));
        made.push(n);
        return `data:${n}`;
      },
      close,
    });
    const current = session();
    const first = renderHook(() => useThumbnails(current, keys, open));
    await pass(150); // 1枚目ができ、2枚目を作っている途中
    first.unmount();
    await pass(500);
    expect([...current.thumbs.keys()]).toEqual([1]);
    expect(close).toHaveBeenCalledTimes(1);

    made.length = 0;
    renderHook(() => useThumbnails(current, keys, open));
    await pass(500);
    expect(made).toEqual([2, 3]);
  });

  it('準備ができなければ、作成中のままにせず全部を null にする', async () => {
    const current = session();
    const open = async () => {
      throw new Error('開けない');
    };
    const { rerender } = renderHook(() => useThumbnails(current, keys, open));
    await pass(300);
    rerender();
    expect([...current.thumbs.values()]).toEqual([null, null, null]);
  });
});
