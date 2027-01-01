import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useToolState } from '../../app/session';
import type { ThumbSize } from './ThumbSizeSwitch';
import { pickAnchor } from './logic';

/**
 * 縮小画像の一覧（.thumb のカードの並び）の、表示サイズとスクロールを受け持つ。
 * gridRef は一覧を囲む要素に、controlsRef は画面の上に固定する操作欄に付ける。
 */
export function useThumbGrid(storeKey: string) {
  const [size, setSize] = useToolState<ThumbSize>(storeKey, 'medium');
  // 番号で動かすたびに増やし、動いたカードまでスクロールさせる
  const [scrollRequest, setScrollRequest] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  // 表示サイズを変えても同じ位置に残すカードと、その画面上の位置
  const anchorRef = useRef<{ card: Element; top: number } | null>(null);

  useEffect(() => {
    if (scrollRequest === 0) return;
    const moved = gridRef.current?.querySelector('.is-moved');
    // jsdom には scrollIntoView がない
    moved?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [scrollRequest]);

  // 列数と高さが変わると見ていた場所を見失うため、同じカードを元の位置に戻す
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (anchor) window.scrollBy(0, anchor.card.getBoundingClientRect().top - anchor.top);
  }, [size]);

  const changeSize = (next: ThumbSize) => {
    if (next === size) return;
    const viewTop = Math.max(0, controlsRef.current?.getBoundingClientRect().bottom ?? 0);
    const cards = [...(gridRef.current?.querySelectorAll('.thumb') ?? [])];
    const rects = cards.map((card) => card.getBoundingClientRect());
    // 前回と同じカードを優先する。毎回選び直すと、切り替えるたびに少しずつずれるため
    const preferred = [
      ...cards.flatMap((card, i) => (card.classList.contains('is-moved') ? [i] : [])),
      ...(anchorRef.current ? [cards.indexOf(anchorRef.current.card)] : []),
    ];
    const index = pickAnchor(rects, preferred, viewTop, window.innerHeight);
    anchorRef.current =
      index === -1 ? null : { card: cards[index], top: Math.max(rects[index].top, viewTop) };
    setSize(next);
  };

  /** .is-moved の付いたカードが見えるところまで動かす。 */
  const scrollToMoved = useCallback(() => setScrollRequest((n) => n + 1), []);

  return { size, changeSize, gridRef, controlsRef, scrollToMoved };
}
