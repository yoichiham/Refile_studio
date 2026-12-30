import { describe, expect, it } from 'vitest';
import {
  type GrayImage,
  type Margins,
  findMargins,
  matchSpreads,
  planTrim,
  samplePages,
} from './trim';

const W = 400;
const H = 600;
const PAPER = 250;
const INK = 20;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
  value: number;
}

/** paper の明るさで塗った画像に、矩形を順に重ねる。 */
function draw(paper: number, ...rects: Rect[]): GrayImage {
  const data = new Uint8Array(W * H).fill(paper);
  for (const { x, y, w, h, value } of rects)
    for (let row = y; row < y + h; row++) data.fill(value, row * W + x, row * W + x + w);
  return { width: W, height: H, data };
}

/** 左40・上50・右30・下60 の余白を残した枠線 */
const frame = (value = INK): Rect[] => [
  { x: 40, y: 50, w: 330, h: 3, value },
  { x: 40, y: 537, w: 330, h: 3, value },
  { x: 40, y: 50, w: 3, h: 490, value },
  { x: 367, y: 50, w: 3, h: 490, value },
];
const FRAME_MARGINS: Margins = { left: 40, top: 50, right: 30, bottom: 60 };
const NO_MARGINS: Margins = { left: 0, top: 0, right: 0, bottom: 0 };

describe('findMargins', () => {
  it('白い余白を見つける', () => {
    expect(findMargins(draw(PAPER, ...frame()))).toEqual(FRAME_MARGINS);
  });

  it('黄ばんだ紙でも、紙の色を基準に見つける', () => {
    expect(findMargins(draw(200, ...frame()))).toEqual(FRAME_MARGINS);
  });

  it('黒い余白を見つける', () => {
    const image = draw(5, { x: 40, y: 50, w: 330, h: 490, value: PAPER });
    expect(findMargins(image)).toEqual(FRAME_MARGINS);
  });

  it('黒い余白の内側にある白い部分は、コマの一部とみなして切らない', () => {
    const panel = { x: 40, y: 50, w: 330, h: 490, value: PAPER };
    const figure = { x: 180, y: 250, w: 60, h: 100, value: INK };
    expect(findMargins(draw(5, panel, figure))).toEqual(FRAME_MARGINS);
  });

  it('端に細い影があっても、その内側の余白まで見つける', () => {
    const left = { x: 0, y: 0, w: 5, h: H, value: 15 };
    const top = { x: 0, y: 0, w: W, h: 5, value: 15 };
    expect(findMargins(draw(PAPER, ...frame(), left))).toEqual(FRAME_MARGINS);
    expect(findMargins(draw(PAPER, ...frame(), left, top))).toEqual(FRAME_MARGINS);
  });

  it('細かいごみは無視する', () => {
    const dust = [
      { x: 10, y: 300, w: 1, h: 1, value: 40 },
      { x: 200, y: 20, w: 1, h: 1, value: 40 },
    ];
    expect(findMargins(draw(PAPER, ...frame(), ...dust))).toEqual(FRAME_MARGINS);
  });

  it('ページ番号は絵とみなす', () => {
    const number = { x: 190, y: 570, w: 20, h: 10, value: INK };
    expect(findMargins(draw(PAPER, ...frame(), number))).toEqual({ ...FRAME_MARGINS, bottom: 20 });
  });

  it('端まで薄いトーンや絵があれば余白としない', () => {
    // 白い吹き出しがあるため、紙の色は 250 と分かる
    const balloon = { x: 100, y: 100, w: 150, h: 300, value: PAPER };
    expect(findMargins(draw(220, balloon))).toEqual(NO_MARGINS);
    expect(findMargins(draw(120, balloon))).toEqual(NO_MARGINS);
  });

  it('何も描かれていないページは null', () => {
    expect(findMargins(draw(PAPER))).toBeNull();
    expect(findMargins(draw(5))).toBeNull();
  });
});

describe('planTrim', () => {
  const size = { width: 2000, height: 3000 };

  it('縮小前の寸法に戻し、絵の手前に長辺の 0.5% を残す', () => {
    // 1/5 に縮小した画像での 40px は 200px。余裕は 3000 の 0.5% = 15px
    const found = { left: 40, top: 50, right: 30, bottom: 60 };
    expect(planTrim(found, size, 1 / 5)).toEqual({ left: 185, top: 235, right: 135, bottom: 285 });
  });

  it('1辺につき 15% までにする', () => {
    const found = { left: 1000, top: 1500, right: 1000, bottom: 1500 };
    expect(planTrim(found, size, 1)).toEqual({ left: 300, top: 450, right: 300, bottom: 450 });
  });

  it('1% に満たない辺は切らない', () => {
    // 幅の 1% は 20px、高さの 1% は 30px
    const found = { left: 34, top: 44, right: 35, bottom: 45 };
    expect(planTrim(found, size, 1)).toEqual({ left: 0, top: 0, right: 20, bottom: 30 });
  });

  it('白紙は null のまま', () => {
    expect(planTrim(null, size, 1)).toBeNull();
  });
});

describe('matchSpreads', () => {
  const m = (top: number, bottom: number, left = 100, right = 100): Margins => ({
    left,
    top,
    right,
    bottom,
  });
  const heights = (n: number) => Array.from({ length: n }, () => ({ height: 3000 }));

  it('見開きの2ページは、上下を少ないほうにそろえる', () => {
    const plans = [NO_MARGINS, m(200, 100), m(150, 300, 50, 60)];
    expect(matchSpreads(plans, heights(3), ['center', 'right', 'left'], 'rtl')).toEqual([
      NO_MARGINS,
      m(150, 100),
      m(150, 100, 50, 60),
    ]);
  });

  it('左開きでも同じようにそろえる', () => {
    const plans = [NO_MARGINS, m(200, 100), m(150, 300)];
    const result = matchSpreads(plans, heights(3), ['center', 'left', 'right'], 'ltr');
    expect(result.slice(1)).toEqual([m(150, 100), m(150, 100)]);
  });

  it('並ばないページどうしはそろえない', () => {
    // 1ページずらした本：2枚目は左に単独で、3枚目と4枚目が組になる
    const plans = [NO_MARGINS, m(200, 100), m(150, 300), m(180, 200)];
    const spreads = ['center', 'left', 'right', 'left'] as const;
    expect(matchSpreads(plans, heights(4), spreads, 'rtl')).toEqual([
      NO_MARGINS,
      m(200, 100),
      m(150, 200),
      m(150, 200),
    ]);
  });

  it('横長のページは、隣とそろえない', () => {
    const plans = [NO_MARGINS, m(200, 100), m(150, 300), m(180, 200)];
    const spreads = ['center', 'right', 'center', 'right'] as const;
    expect(matchSpreads(plans, heights(4), spreads, 'rtl')).toEqual(plans);
  });

  it('高さが違う組は、高さに対する割合でそろえる', () => {
    const plans = [NO_MARGINS, m(200, 100), m(300, 60)];
    const sizes = [{ height: 3000 }, { height: 2000 }, { height: 4000 }];
    const result = matchSpreads(plans, sizes, ['center', 'right', 'left'], 'rtl');
    // 上：10% と 7.5% → 7.5%、下：5% と 1.5% → 1.5%
    expect(result.slice(1)).toEqual([m(150, 30), m(300, 60)]);
  });

  it('白紙のページは比較に入れない', () => {
    const plans = [NO_MARGINS, m(200, 100), null];
    expect(matchSpreads(plans, heights(3), ['center', 'right', 'left'], 'rtl')).toEqual(plans);
  });
});

describe('samplePages', () => {
  it('表紙を除き、最初と最後を含めて等間隔に選ぶ', () => {
    expect(samplePages(101)).toEqual([1, 21, 41, 60, 80, 100]);
    expect(samplePages(8)).toEqual([1, 2, 3, 5, 6, 7]);
  });

  it('少なければ全部選ぶ', () => {
    expect(samplePages(7)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(samplePages(2)).toEqual([1]);
    expect(samplePages(1)).toEqual([]);
  });
});
