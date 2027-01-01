import { describe, expect, it } from 'vitest';
import { dropSide, moveItems, parseNumbers, pickAnchor } from './logic';

describe('moveItems', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  it('前後どちらの方向にも動かせる', () => {
    expect(moveItems(order, ['b'], 'd', 'after')).toEqual(['a', 'c', 'd', 'b', 'e']);
    expect(moveItems(order, ['d'], 'b', 'before')).toEqual(['a', 'd', 'b', 'c', 'e']);
  });
  it('複数枚は今の並び順のまま動く', () => {
    expect(moveItems(['c', 'a', 'b', 'd'], ['a', 'c'], 'd', 'after')).toEqual(['b', 'd', 'c', 'a']);
  });
  it('並びが変わらなければ同じ配列を返す', () => {
    expect(moveItems(order, ['b'], 'a', 'after')).toBe(order);
  });
});

describe('dropSide', () => {
  const rect = { left: 100, width: 50, top: 200, height: 40 };

  it('横に並ぶ一覧では、左半分なら前、右半分なら後ろ', () => {
    expect(dropSide({ clientX: 124, clientY: 0 }, rect, 'x')).toBe('before');
    expect(dropSide({ clientX: 125, clientY: 0 }, rect, 'x')).toBe('after');
  });

  it('縦に並ぶ一覧では、上半分なら前、下半分なら後ろ', () => {
    expect(dropSide({ clientX: 0, clientY: 219 }, rect, 'y')).toBe('before');
    expect(dropSide({ clientX: 0, clientY: 220 }, rect, 'y')).toBe('after');
  });
});

describe('pickAnchor', () => {
  const card = (top: number) => ({ top, bottom: top + 200 });

  it('半分以上見えている最初のカードを選ぶ', () => {
    expect(pickAnchor([card(-250), card(-50), card(150)], [], 60, 800)).toBe(2);
    expect(pickAnchor([card(-250), card(0), card(200)], [], 60, 800)).toBe(1);
  });

  it('優先するカードが見えていれば、指定した順に選ぶ', () => {
    expect(pickAnchor([card(100), card(300), card(500)], [2, 1], 60, 800)).toBe(2);
  });

  it('優先するカードが画面の外なら、次の候補か見えている最初のカードを選ぶ', () => {
    expect(pickAnchor([card(-300), card(100), card(300)], [0, 2], 60, 800)).toBe(2);
    expect(pickAnchor([card(100), card(300), card(900)], [2, -1], 60, 800)).toBe(0);
  });

  it('どれも見えていなければ -1', () => {
    expect(pickAnchor([card(900), card(1100)], [0], 60, 800)).toBe(-1);
    expect(pickAnchor([], [], 60, 800)).toBe(-1);
  });
});

describe('parseNumbers', () => {
  it('範囲・カンマ・全角を読み、昇順に並べる', () => {
    expect(parseNumbers('100-102', 200, 0)).toEqual([100, 101, 102]);
    expect(parseNumbers('５，３', 200, 0)).toEqual([3, 5]);
  });

  it('空欄と、空白で区切った数字は受け付けない（「1 2」を 12 と読み違えないため）', () => {
    for (const bad of ['', '  ', '1 2', 'x', '5-3']) expect(parseNumbers(bad, 200, 0)).toBeNull();
  });
});
