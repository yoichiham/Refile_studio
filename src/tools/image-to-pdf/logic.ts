/** A4縦のサイズ（pt） */
export const A4 = { width: 595.28, height: 841.89 };
/** 余白 20mm（pt） */
export const MARGIN = (20 * 72) / 25.4;

export const NO_IMAGES_ERROR = '画像を選択してください';

/**
 * 画像をボックス内にアスペクト比維持でフィットさせ、中央寄せの矩形を返す（SPEC §6.5）。
 * 戻り値の x/y はボックス左下原点からのオフセット。
 */
export function fitContain(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
): { width: number; height: number; x: number; y: number } {
  const scale = Math.min(boxW / imgW, boxH / imgH);
  const width = imgW * scale;
  const height = imgH * scale;
  return { width, height, x: (boxW - width) / 2, y: (boxH - height) / 2 };
}

/** 90度回して表示する向きかどうか（Exif の 5〜8）。 */
const isTurned = (orientation: number) => orientation >= 5;

/** 向きの情報どおりに表示したときの大きさ。 */
export function displaySize(
  { width, height }: { width: number; height: number },
  orientation: number,
): { width: number; height: number } {
  return isTurned(orientation) ? { width: height, height: width } : { width, height };
}

/** PDF の座標変換。1×1 の画像の点 (u, v) を (a*u + c*v + e, b*u + d*v + f) に置く。 */
export type Matrix = [a: number, b: number, c: number, d: number, e: number, f: number];

/**
 * 写真の向きの情報（Exif の Orientation、1〜8）に合わせて回し、枠いっぱいに置く座標変換を返す。
 * 画素を描き直さないため、画質が落ちず、大きな写真でも速い。
 */
export function placeImage(
  orientation: number,
  { x, y, width, height }: { x: number; y: number; width: number; height: number },
): Matrix {
  const right = x + width;
  const top = y + height;
  switch (orientation) {
    case 2: // 左右反転
      return [-width, 0, 0, height, right, y];
    case 3: // 180度
      return [-width, 0, 0, -height, right, top];
    case 4: // 上下反転
      return [width, 0, 0, -height, x, top];
    case 5: // 左右反転して左へ90度
      return [0, -height, -width, 0, right, top];
    case 6: // 右へ90度（スマホの縦持ち）
      return [0, -height, width, 0, x, top];
    case 7: // 左右反転して右へ90度
      return [0, height, width, 0, x, y];
    case 8: // 左へ90度
      return [0, height, -width, 0, right, y];
    default:
      return [width, 0, 0, height, x, y];
  }
}
