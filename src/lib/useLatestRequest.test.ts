import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useLatestRequest } from './useLatestRequest';

describe('useLatestRequest', () => {
  it('発行直後のトークンは最新', () => {
    const { result } = renderHook(() => useLatestRequest());
    const token = result.current.begin();
    expect(result.current.isCurrent(token)).toBe(true);
  });

  it('後から begin() すると古いトークンは最新でなくなる', () => {
    const { result } = renderHook(() => useLatestRequest());
    const first = result.current.begin();
    const second = result.current.begin();
    expect(result.current.isCurrent(first)).toBe(false);
    expect(result.current.isCurrent(second)).toBe(true);
  });

  it('invalidate() 後は発行済みトークンがすべて最新でなくなる', () => {
    const { result } = renderHook(() => useLatestRequest());
    const token = result.current.begin();
    act(() => result.current.invalidate());
    expect(result.current.isCurrent(token)).toBe(false);
  });

  it('invalidate() 後に begin() すれば再び最新になる', () => {
    const { result } = renderHook(() => useLatestRequest());
    result.current.begin();
    act(() => result.current.invalidate());
    const fresh = result.current.begin();
    expect(result.current.isCurrent(fresh)).toBe(true);
  });

  it('発行していないトークンは最新でない（初期状態）', () => {
    const { result } = renderHook(() => useLatestRequest());
    expect(result.current.isCurrent(0)).toBe(false);
    expect(result.current.isCurrent(999)).toBe(false);
  });

  it('トークン採番は呼ぶたびに異なる', () => {
    const { result } = renderHook(() => useLatestRequest());
    const tokens = [result.current.begin(), result.current.begin(), result.current.begin()];
    expect(new Set(tokens).size).toBe(3);
  });

  it('再レンダーをまたいでも直前のトークンが維持される', () => {
    const { result, rerender } = renderHook(() => useLatestRequest());
    const token = result.current.begin();
    rerender();
    expect(result.current.isCurrent(token)).toBe(true);
  });

  it('begin/isCurrent/invalidate の参照は再レンダーで変わらない', () => {
    const { result, rerender } = renderHook(() => useLatestRequest());
    const before = result.current;
    rerender();
    expect(result.current.begin).toBe(before.begin);
    expect(result.current.isCurrent).toBe(before.isCurrent);
    expect(result.current.invalidate).toBe(before.invalidate);
  });
});
