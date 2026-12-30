import { type DragEvent, memo, useMemo, useState } from 'react';
import { Icon } from '../../app/icons';
import { type MoveSide, type ZipImage, dropSide } from './logic';

/** 表示サイズ。実際の大きさは styles.css の .thumb-grid.is-* で決める。 */
export type ThumbSize = 'small' | 'medium' | 'large';

export interface ThumbGridProps {
  images: readonly ZipImage[];
  order: readonly string[];
  names: ReadonlyMap<string, string>;
  thumbs: ReadonlyMap<string, string | null>;
  highlighted: ReadonlySet<string>;
  size: ThumbSize;
  onMove: (path: string, target: string, side: MoveSide) => void;
}

interface ThumbCardProps {
  path: string;
  originalName: string;
  newName: string;
  /** undefined は作成中、null は表示できない画像 */
  thumb: string | null | undefined;
  previous: string | undefined;
  next: string | undefined;
  isMoved: boolean;
  /** ドラッグ中の画像が入る側。挿入位置の線を出す */
  dropMark: MoveSide | undefined;
  onMove: ThumbGridProps['onMove'];
}

/** 1000 枚あっても変わったカードだけを再描画するため memo で包む。 */
const ThumbCard = memo(function ThumbCard({
  path,
  originalName,
  newName,
  thumb,
  previous,
  next,
  isMoved,
  dropMark,
  onMove,
}: ThumbCardProps) {
  return (
    <li
      className={`thumb${isMoved ? ' is-moved' : ''}${dropMark ? ` is-drop-${dropMark}` : ''}`}
      data-path={path}
      draggable
    >
      <div className="thumb-img-wrap">
        {thumb ? (
          <img src={thumb} alt={originalName} draggable={false} />
        ) : (
          <span className="thumb-placeholder">{thumb === null ? '表示できません' : ''}</span>
        )}
      </div>
      <div className="thumb-name">{newName}</div>
      {newName !== originalName && (
        <div className="thumb-meta thumb-original">元 {originalName}</div>
      )}
      <div className="thumb-actions">
        <button
          type="button"
          aria-label={`${originalName} を前へ移動`}
          onClick={() => previous !== undefined && onMove(path, previous, 'before')}
          disabled={previous === undefined}
        >
          <Icon name="arrow-left" size={14} />
        </button>
        <button
          type="button"
          aria-label={`${originalName} を後ろへ移動`}
          onClick={() => next !== undefined && onMove(path, next, 'after')}
          disabled={next === undefined}
        >
          <Icon name="arrow-right" size={14} />
        </button>
      </div>
    </li>
  );
});

/** ドラッグイベントが起きたカードを返す。カードの隙間なら null。 */
function cardAt(e: DragEvent): HTMLElement | null {
  const node = e.target as Node;
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest<HTMLElement>('[data-path]') ?? null;
}

/** 並び順どおりのサムネイル一覧。カードをドラッグして並び替えられる。 */
export function ThumbGrid({
  images,
  order,
  names,
  thumbs,
  highlighted,
  size,
  onMove,
}: ThumbGridProps) {
  // カードのドラッグ中だけ値が入る。外から来たファイルのドラッグでは null のまま
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ path: string; side: MoveSide } | null>(null);
  const originalNames = useMemo(() => new Map(images.map((i) => [i.path, i.name])), [images]);

  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };

  const handleDragStart = (e: DragEvent) => {
    const path = cardAt(e)?.dataset.path;
    if (path === undefined) return;
    // Firefox はデータがないとドラッグを始めない。独自の型にして、他の入力欄やアプリに文字が落ちるのを防ぐ
    e.dataTransfer.setData('application/x-refile-zip-image', path);
    e.dataTransfer.effectAllowed = 'move';
    setDragging(path);
  };

  // dragenter と dragover の両方で使う。dragenter を受け付けないと、素早く放したときに drop が起きない
  const handleDragOver = (e: DragEvent) => {
    if (dragging === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const card = cardAt(e);
    if (!card) return; // カードの隙間では直前の挿入位置を保つ
    const path = card.dataset.path!;
    const side = dropSide(e.clientX, card.getBoundingClientRect());
    setDropAt((prev) => (prev?.path === path && prev.side === side ? prev : { path, side }));
  };

  const handleDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(null);
  };

  const handleDrop = (e: DragEvent) => {
    if (dragging === null) return;
    e.preventDefault();
    if (dropAt && dropAt.path !== dragging) onMove(dragging, dropAt.path, dropAt.side);
    endDrag();
  };

  return (
    <ol
      className={`thumb-grid is-${size}`}
      onDragStart={handleDragStart}
      onDragEnter={handleDragOver}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={endDrag}
    >
      {order.map((path, index) => (
        <ThumbCard
          key={path}
          path={path}
          originalName={originalNames.get(path)!}
          newName={names.get(path)!}
          thumb={thumbs.get(path)}
          previous={order[index - 1]}
          next={order[index + 1]}
          isMoved={highlighted.has(path)}
          dropMark={dropAt?.path === path && path !== dragging ? dropAt.side : undefined}
          onMove={onMove}
        />
      ))}
    </ol>
  );
}
