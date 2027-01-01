import { parseNumbers } from '../../lib/reorder/logic';

export const EMPTY_SELECTION_ERROR = 'ページを1つ以上残してください';

export const PAGE_FORMAT_ERROR = 'ページの指定が正しくありません（例: 30 または 30-32）';
export const TARGET_IN_MOVED_ERROR = '移動先には、動かすページ以外を指定してください';

/** 番号として読む上限。「1-99999999」のような打ち間違いで、巨大な範囲を作らないため */
const MAX_PAGE_NUMBER = 99_999;

/**
 * 「30-32 ページを 2 ページの後ろへ」の入力を解釈する。番号は常に元のページ番号を指す
 * （今の位置で数えると、続けて動かしたときに番号がずれて別のページが動くため）。
 */
export function parsePageMove(
  source: string,
  target: string,
  order: readonly number[],
  totalPages: number,
): { moved: number[]; target: number } | { error: string } {
  const moved = parseNumbers(source, MAX_PAGE_NUMBER, 1);
  const to = parseNumbers(target, MAX_PAGE_NUMBER, 1);
  if (!moved || !to || to.length !== 1) return { error: PAGE_FORMAT_ERROR };
  const all = [...moved, ...to];
  const outside = all.find((n) => n > totalPages);
  if (outside !== undefined) return { error: `${outside} ページはありません（全 ${totalPages} ページ）` };
  const removed = all.find((n) => !order.includes(n));
  if (removed !== undefined) return { error: `${removed} ページは削除されています` };
  if (moved.includes(to[0])) return { error: TARGET_IN_MOVED_ERROR };
  return { moved, target: to[0] };
}

/** 個別分割時のページ PDF 名（総数の桁でゼロ埋め）。 */
export function pagePdfName(position: number, total: number): string {
  const width = String(total).length;
  return `page_${String(position).padStart(width, '0')}.pdf`;
}

export type Rotation = 0 | 90 | 180 | 270;

/** 現在の回転角に delta（90刻み）を加算し 0/90/180/270 に正規化する。 */
export function rotateBy(current: Rotation, delta: number): Rotation {
  return (((current + delta) % 360) + 360) % 360 as Rotation;
}

/**
 * 元PDFの既存回転（pdf-lib の page.getRotation().angle）に相対回転を加算する。
 * 絶対値でセットしてはいけない — 元から /Rotate 90 のPDF（スキャナ出力等）に
 * setRotation(degrees(90)) を当てると「何も回らない」バグになる。
 */
export function combineRotation(baseAngle: number, delta: Rotation): number {
  return ((baseAngle + delta) % 360 + 360) % 360;
}

/** 1始まりの連番配列を返す（ページ順序の初期値・全ページ復元に使用）。 */
export function initialOrder(totalPages: number): number[] {
  return Array.from({ length: Math.max(0, totalPages) }, (_, i) => i + 1);
}

/** order の並び順を保ったまま、selected に含まれるページ番号だけを残す。 */
export function applySelection(order: readonly number[], selected: readonly number[]): number[] {
  const selectedSet = new Set(selected);
  return order.filter((n) => selectedSet.has(n));
}
