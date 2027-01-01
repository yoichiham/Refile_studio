import { describe, expect, it } from 'vitest';
import { columnWidths, textWidth } from './tableWidths';

describe('textWidth', () => {
  it('全角を1、半角を0.6として、一番長い行の幅を返す', () => {
    expect(textWidth('交通費')).toBe(3);
    expect(textWidth('ab\n交通費')).toBe(3);
    expect(textWidth('12345')).toBeCloseTo(3);
  });
});

describe('columnWidths', () => {
  it('1行で収まる表は、余りを幅に比例して配る', () => {
    expect(columnWidths([10, 30], 80)).toEqual([20, 60]);
  });

  it('収まらない表は、短い列を1行で見せ、長い列で残りを等分する', () => {
    expect(columnWidths([500, 20, 300], 220)).toEqual([100, 20, 100]);
  });

  it('列が多すぎても、合計は使える幅を超えない', () => {
    expect(columnWidths([50, 50, 50, 50], 100)).toEqual([25, 25, 25, 25]);
  });
});
