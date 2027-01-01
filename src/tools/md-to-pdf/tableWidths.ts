/** 文字の幅の見積もり（全角1文字を1とする）。複数行なら一番長い行。 */
export function textWidth(text: string): number {
  const lines = text.split('\n').map((line) => {
    // U+2000 より前は英数字など、幅の狭い文字
    const narrow = [...line].filter((c) => c < '\u2000').length;
    return [...line].length - narrow * 0.4;
  });
  return Math.max(...lines);
}

/**
 * 表の列の幅を決める。wanted は、中身を1行で見せるのに要る幅。
 * 合計は必ず available になる（プレビューと同じ全幅。紙からはみ出して切れることもない）。
 */
export function columnWidths(wanted: readonly number[], available: number): number[] {
  const total = wanted.reduce((sum, width) => sum + width, 0);
  if (total <= available) return wanted.map((width) => (width / total) * available);

  // 短い列から順に1行分を渡し、残りを長い列で等分する。均等に縮めると「交通/費」のように割れる
  const widths = [...wanted];
  const shortestFirst = wanted.map((_, i) => i).sort((a, b) => wanted[a] - wanted[b]);
  let rest = available;
  shortestFirst.forEach((column, i) => {
    widths[column] = Math.min(wanted[column], rest / (shortestFirst.length - i));
    rest -= widths[column];
  });
  return widths;
}
