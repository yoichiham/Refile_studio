import { parsePageRange } from '../pageRange';

export type MoveSide = 'before' | 'after';

/** 並ぶ向き。'x' は左から右、'y' は上から下。 */
export type Axis = 'x' | 'y';

/**
 * moved を、今の並び順を保ったまま target の前後へ移す。
 * 並びが変わらなければ order をそのまま返す（呼び出し側は === で判定できる）。
 */
export function moveItems<T>(
  order: readonly T[],
  moved: readonly T[],
  target: T,
  side: MoveSide,
): readonly T[] {
  const movedSet = new Set(moved);
  if (movedSet.has(target)) return order;
  const next = order.filter((item) => !movedSet.has(item));
  const at = next.indexOf(target) + (side === 'after' ? 1 : 0);
  next.splice(at, 0, ...order.filter((item) => movedSet.has(item)));
  return isSameOrder(order, next) ? order : next;
}

export function isSameOrder<T>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((item, i) => item === b[i]);
}

/** 項目の手前の半分に落としたら前、残りの半分なら後ろに入れる。 */
export function dropSide(
  point: { clientX: number; clientY: number },
  rect: { left: number; width: number; top: number; height: number },
  axis: Axis,
): MoveSide {
  const isBefore =
    axis === 'x'
      ? point.clientX < rect.left + rect.width / 2
      : point.clientY < rect.top + rect.height / 2;
  return isBefore ? 'before' : 'after';
}

/**
 * 表示サイズを変えたあとも画面の同じ位置に残すカードを選ぶ（なければ -1）。
 * preferred の番号を先頭から見て、見えていればそれを、なければ見えている最初のカードを選ぶ。
 * viewTop〜viewBottom に中央が入っていれば「見えている」とみなす。
 */
export function pickAnchor(
  cards: readonly { top: number; bottom: number }[],
  preferred: readonly number[],
  viewTop: number,
  viewBottom: number,
): number {
  const isVisible = (card: { top: number; bottom: number } | undefined) => {
    if (!card) return false;
    const center = (card.top + card.bottom) / 2;
    return center > viewTop && center < viewBottom;
  };
  return preferred.find((index) => isVisible(cards[index])) ?? cards.findIndex(isVisible);
}

/** 番号の入力（「30」「100-102」「1,5」）を、昇順の数の並びにする。読めなければ null。 */
export function parseNumbers(input: string, max: number, min: number): number[] | null {
  const halfWidth = input.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  // 空欄は parsePageRange では「全ページ」の意味になるため、先に弾く
  if (halfWidth.trim() === '') return null;
  // parsePageRange は空白を取り除くため、「1 2」が 12 番になり別のものが動いてしまう
  if (/\d\s+\d/.test(halfWidth)) return null;
  const range = parsePageRange(halfWidth, max, min);
  return 'pages' in range ? range.pages : null;
}
