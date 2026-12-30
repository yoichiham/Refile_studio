import type { PageSpread, ReadingDirection } from './logic';

/** 各辺の余白、または切り落とす量（px）。 */
export interface Margins {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** 明るさ（0〜255）だけの画像。 */
export interface GrayImage {
  width: number;
  height: number;
  data: Uint8Array;
}

/** 紙の色との差がこれ以内なら余白とみなす。大きくすると、薄い灰色の背景まで切ってしまう。 */
const PAPER_TOLERANCE = 24;
/** これ以下の明るさは黒とみなす。 */
const BLACK_LEVEL = 40;
/** 端の黒い帯は、この割合（その方向の長さに対する）までならスキャンの影、超えれば黒い余白とみなす。 */
const MAX_SHADOW_RATIO = 0.03;
/** 列のうち、この割合までは違う色が混じっていてもよい（細かいごみを無視するため）。 */
const DUST_RATIO = 0.005;
/** 紙の色は、明るいほうからこの割合の位置の明るさとする。 */
const PAPER_PERCENTILE = 0.05;

/** 絵の手前に残す幅（長辺に対する割合）。 */
const PADDING_RATIO = 0.005;
/** 1辺で切り落とす上限と下限（その方向の長さに対する割合）。 */
const MAX_TRIM_RATIO = 0.15;
const MIN_TRIM_RATIO = 0.01;

function paperLevel(data: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (const value of data) histogram[value]++;
  let count = 0;
  let level = 255;
  while (level > 0 && (count += histogram[level]) < data.length * PAPER_PERCENTILE) level--;
  return level;
}

/** 四辺の余白を外側から調べる。何も描かれていないページは null。 */
export function findMargins({ width, height, data }: GrayImage): Margins | null {
  const paper = paperLevel(data);
  const isPaper = (value: number) => Math.abs(value - paper) <= PAPER_TOLERANCE;
  const isBlack = (value: number) => value <= BLACK_LEVEL;

  let margins: Margins = { left: 0, top: 0, right: 0, bottom: 0 };
  // 1辺の細い影が隣の辺の判定を妨げるため、見つけた範囲の中でもう一度調べる
  for (let pass = 0; pass < 2; pass++) {
    const rows = height - margins.top - margins.bottom;
    const column = (x: number) => ({ first: margins.top * width + x, step: width, count: rows });
    const left = measure(width, (i) => column(i));
    const right = measure(width, (i) => column(width - 1 - i));
    if (left + right >= width) return null;

    const row = (y: number) => ({ first: y * width + left, step: 1, count: width - left - right });
    const top = measure(height, (i) => row(i));
    const bottom = measure(height, (i) => row(height - 1 - i));
    if (top + bottom >= height) return null;
    margins = { left, top, right, bottom };
  }
  return margins;

  /** 外側から line(0), line(1), … と調べ、余白が続く本数を返す。 */
  function measure(length: number, line: (index: number) => Line): number {
    const run = (from: number, matches: (value: number) => boolean) => {
      let i = from;
      while (i < length && isMostly(data, line(i), matches)) i++;
      return i;
    };
    // 黒は端から続くものだけを余白とみなす。紙の色の後に現れる黒い線は、コマの枠であるため
    const black = run(0, isBlack);
    return black > length * MAX_SHADOW_RATIO ? black : run(black, isPaper);
  }
}

/** 縦または横に並んだ画素。 */
interface Line {
  first: number;
  step: number;
  count: number;
}

function isMostly(
  data: Uint8Array,
  { first, step, count }: Line,
  matches: (value: number) => boolean,
): boolean {
  let others = 0;
  for (let i = 0, at = first; i < count; i++, at += step) if (!matches(data[at])) others++;
  return others <= count * DUST_RATIO;
}

/** 縮小した画像で見つけた余白から、元の寸法で切り落とす量を決める。白紙は null のまま。 */
export function planTrim(
  found: Margins | null,
  size: { width: number; height: number },
  scale: number,
): Margins | null {
  if (!found) return null;
  const padding = Math.ceil(Math.max(size.width, size.height) * PADDING_RATIO);
  const amount = (margin: number, length: number) => {
    const max = Math.floor(length * MAX_TRIM_RATIO);
    const trim = Math.min(Math.round(margin / scale) - padding, max);
    return trim < length * MIN_TRIM_RATIO ? 0 : trim;
  };
  return {
    left: amount(found.left, size.width),
    top: amount(found.top, size.height),
    right: amount(found.right, size.width),
    bottom: amount(found.bottom, size.height),
  };
}

/**
 * 見開きで並ぶ2ページは、上下の切る量を少ないほうにそろえる。
 * 高さがずれると、2ページにまたがる絵が食い違うため。白紙（null）は比べない。
 */
export function matchSpreads(
  plans: readonly (Margins | null)[],
  sizes: readonly { height: number }[],
  spreads: readonly PageSpread[],
  direction: ReadingDirection,
): (Margins | null)[] {
  const [first, second] = direction === 'rtl' ? ['right', 'left'] : ['left', 'right'];
  const result = [...plans];
  for (let i = 0; i + 1 < plans.length; i++) {
    const [a, b] = [plans[i], plans[i + 1]];
    if (!a || !b || spreads[i] !== first || spreads[i + 1] !== second) continue;
    // スキャンした画像は高さが少しずつ違うことがあるため、高さに対する割合で比べる
    const top = Math.min(a.top / sizes[i].height, b.top / sizes[i + 1].height);
    const bottom = Math.min(a.bottom / sizes[i].height, b.bottom / sizes[i + 1].height);
    const match = (margins: Margins, { height }: { height: number }): Margins => ({
      ...margins,
      top: Math.round(top * height),
      bottom: Math.round(bottom * height),
    });
    result[i] = match(a, sizes[i]);
    result[i + 1] = match(b, sizes[i + 1]);
  }
  return result;
}

export function hasTrim({ left, top, right, bottom }: Margins): boolean {
  return left + top + right + bottom > 0;
}

const PREVIEW_PAGES = 6;

/** 切り取りの確認に使うページの番号。切らない表紙（0）を除き、等間隔に選ぶ。 */
export function samplePages(total: number): number[] {
  const last = total - 1;
  const count = Math.min(PREVIEW_PAGES, last);
  if (count <= 1) return last >= 1 ? [1] : [];
  return Array.from({ length: count }, (_, k) => 1 + Math.round((k * (last - 1)) / (count - 1)));
}
