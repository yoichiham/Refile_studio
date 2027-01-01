import { describe, expect, it } from 'vitest';
import { displaySize, fitContain, placeImage } from './logic';

describe('fitContain', () => {
  it('幅が制約のとき幅いっぱい・比率維持・上下中央寄せ', () => {
    expect(fitContain(1000, 500, 400, 400)).toEqual({ width: 400, height: 200, x: 0, y: 100 });
  });
  it('高さが制約のとき高さいっぱい・左右中央寄せ', () => {
    expect(fitContain(500, 1000, 400, 400)).toEqual({ width: 200, height: 400, x: 100, y: 0 });
  });
});

describe('placeImage', () => {
  /** 画像の角（左下・右下・左上）が、ページのどこに来るか */
  const corners = ([a, b, c, d, e, f]: readonly number[]) => ({
    bottomLeft: [e, f],
    bottomRight: [a + e, b + f],
    topLeft: [c + e, d + f],
  });
  const box = { x: 10, y: 20, width: 30, height: 40 };

  it('向きの情報がなければ、そのまま置く', () => {
    expect(corners(placeImage(1, box))).toEqual({
      bottomLeft: [10, 20],
      bottomRight: [40, 20],
      topLeft: [10, 60],
    });
  });

  it('6（スマホの縦持ち）は、右へ90度回して枠いっぱいに置く', () => {
    // 右へ回すので、元の左下の角は左上に、右下の角は左下に、左上の角は右上に来る
    expect(corners(placeImage(6, box))).toEqual({
      bottomLeft: [10, 60],
      bottomRight: [10, 20],
      topLeft: [40, 60],
    });
  });

  it('3（逆さ）は180度、8は左へ90度回す', () => {
    expect(corners(placeImage(3, box))).toEqual({
      bottomLeft: [40, 60],
      bottomRight: [10, 60],
      topLeft: [40, 20],
    });
    expect(corners(placeImage(8, box))).toEqual({
      bottomLeft: [40, 20],
      bottomRight: [40, 60],
      topLeft: [10, 20],
    });
  });

  it('2・4・5・7（左右反転を含む向き）でも、枠からはみ出さない', () => {
    for (const orientation of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { bottomLeft, bottomRight, topLeft } = corners(placeImage(orientation, box));
      const topRight = [bottomRight[0] + topLeft[0] - bottomLeft[0], bottomRight[1] + topLeft[1] - bottomLeft[1]];
      const all = [bottomLeft, bottomRight, topLeft, topRight];
      expect(all.map(([x]) => x).sort()).toEqual([10, 10, 40, 40]);
      expect(all.map(([, y]) => y).sort()).toEqual([20, 20, 60, 60]);
    }
    expect(corners(placeImage(2, box)).bottomLeft).toEqual([40, 20]);
  });
});

describe('displaySize', () => {
  it('90度回す向き（5〜8）では、幅と高さが入れ替わる', () => {
    const size = { width: 400, height: 300 };
    expect(displaySize(size, 1)).toEqual(size);
    expect(displaySize(size, 3)).toEqual(size);
    expect(displaySize(size, 6)).toEqual({ width: 300, height: 400 });
    expect(displaySize(size, 8)).toEqual({ width: 300, height: 400 });
  });
});
