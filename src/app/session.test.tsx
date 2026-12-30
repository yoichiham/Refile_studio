import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SessionProvider, useToolState } from './session';

describe('useToolState', () => {
  it('まだ保存していない間は、再描画しても同じ初期値を返す', () => {
    const { result, rerender } = renderHook(() => useToolState<string[]>('test.items', []), {
      wrapper: SessionProvider,
    });
    const first = result.current[0];
    rerender();
    expect(result.current[0]).toBe(first);
  });

  it('初期値をもとに更新できる', () => {
    const { result } = renderHook(() => useToolState<string[]>('test.items', ['a']), {
      wrapper: SessionProvider,
    });
    act(() => result.current[1]((prev) => [...prev, 'b']));
    expect(result.current[0]).toEqual(['a', 'b']);
  });
});
