/** 見出しから、そこへのリンク（#まとめ）に使う名前を作る。規則は GitHub と同じ。 */
export function createSlugger(): (heading: string) => string {
  const counts = new Map<string, number>();
  return (heading) => {
    const name = heading
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replaceAll(' ', '-');
    const count = counts.get(name) ?? 0;
    counts.set(name, count + 1);
    return count === 0 ? name : `${name}-${count}`;
  };
}

/** 文書の中の見出しへのリンク（#まとめ）なら、行き先の名前を返す。それ以外は null。 */
export function anchorName(href: string): string | null {
  if (!href.startsWith('#')) return null;
  try {
    return decodeURIComponent(href.slice(1)).toLowerCase();
  } catch {
    return null;
  }
}

/** ブラウザや PDF から開けるリンクか。相対パス（./b.md）は、行き先のファイルがないため開けない。 */
export function isWebLink(href: string): boolean {
  return /^(https?:|mailto:|tel:)/i.test(href);
}
