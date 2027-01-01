/** フォントが持っている文字のコードポイントを、cmap（format 12）から読む。 */
export function readCodePoints(font: ArrayBuffer): Set<number> {
  const view = new DataView(font);
  const indexes = (count: number) => Array.from({ length: count }, (_, i) => i);
  // 先頭の表の一覧は、1件 16 バイト（名前・検査用の値・位置・長さ）
  const record = indexes(view.getUint16(4)).find((i) => view.getUint32(12 + i * 16) === 0x636d6170);
  const cmap = view.getUint32(12 + record! * 16 + 8);
  const table = indexes(view.getUint16(cmap + 2))
    .map((i) => cmap + view.getUint32(cmap + 4 + i * 8 + 4))
    .find((offset) => view.getUint16(offset) === 12)!;
  const codePoints = new Set<number>();
  for (const i of indexes(view.getUint32(table + 12))) {
    const last = view.getUint32(table + 16 + i * 12 + 4);
    for (let c = view.getUint32(table + 16 + i * 12); c <= last; c += 1) codePoints.add(c);
  }
  return codePoints;
}

/** 幅がなく、単独では何も見えない文字 */
const INVISIBLE = /^[\p{Cf}\p{Mn}\p{Me}]+$/u;
/** 改行とタブはフォントになくてよい */
const CONTROLS = new Set([0x09, 0x0a, 0x0d]);

type Part = string | { glyph: string };

/** 文字列を、フォントで描ける部分と描けない文字に分ける。 */
function splitText(text: string, font: ReadonlySet<number>): Part[] {
  const canDraw = (s: string) =>
    [...s].every((c) => font.has(c.codePointAt(0)!) || CONTROLS.has(c.codePointAt(0)!));
  if (canDraw(text)) return [text];
  const parts: Part[] = [];
  let drawable = '';
  const flush = () => {
    if (drawable) parts.push(drawable);
    drawable = '';
  };
  const graphemes = new Intl.Segmenter('ja', { granularity: 'grapheme' }).segment(text);
  for (const { segment } of graphemes) {
    if (canDraw(segment)) {
      drawable += segment;
      continue;
    }
    flush();
    if (!INVISIBLE.test(segment)) parts.push({ glyph: segment });
  }
  flush();
  return parts;
}

/** pdfmake の要素のうち、文字や別の要素が入っている場所 */
const CHILD_KEYS = ['stack', 'ul', 'ol', 'table', 'body'];

/**
 * フォントにない文字（絵文字など）を、同じ幅の空きに置き換える。そのままだと □ になるため。
 * 空きには元の文字を glyph として付け、組版のあとで描く（paintGlyphs.ts）。
 * widthOf は文字の幅（全角1文字を1とする）。
 */
export function replaceMissingGlyphs<T>(
  content: T,
  font: ReadonlySet<number>,
  widthOf: (glyph: string) => number,
): T {
  const toRuns = (text: string, props: object): unknown[] =>
    splitText(text, font).map((part) => {
      if (typeof part === 'string') return Object.keys(props).length > 0 ? { ...props, text: part } : part;
      return {
        ...props,
        // 全角または半角のスペース。pdfmake は行頭と行末の空白を詰めるため、残すよう指定する
        text: widthOf(part.glyph) < 0.75 ? '\u2002' : '\u3000',
        glyph: part.glyph,
        preserveLeadingSpaces: true,
        preserveTrailingSpaces: true,
      };
    });
  const isUnchanged = (runs: unknown[], text: string) => runs.length === 1 && runs[0] === text;

  /** text の中身。文字列または run の配列 */
  const walkText = (text: unknown): unknown => {
    if (typeof text === 'string') {
      const runs = toRuns(text, {});
      return isUnchanged(runs, text) ? text : runs;
    }
    if (!Array.isArray(text)) return text;
    return text.flatMap((run) => {
      if (typeof run === 'string') return toRuns(run, {});
      const { text: inner, ...props } = run as { text: string };
      return toRuns(inner, props);
    });
  };

  const walk = (node: unknown): unknown => {
    if (typeof node === 'string') {
      const runs = toRuns(node, {});
      return isUnchanged(runs, node) ? node : { text: runs };
    }
    if (Array.isArray(node)) return node.map(walk);
    if (typeof node !== 'object' || node === null) return node;
    return Object.fromEntries(
      Object.entries(node).map(([key, value]) => {
        if (key === 'text') return [key, walkText(value)];
        return [key, CHILD_KEYS.includes(key) ? walk(value) : value];
      }),
    );
  };
  return walk(content) as T;
}
