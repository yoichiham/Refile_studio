import { memo } from 'react';
import { Icon } from '../../app/icons';
import type { ThumbSize } from '../../lib/reorder/ThumbSizeSwitch';
import type { MoveSide } from '../../lib/reorder/logic';
import { useDragReorder } from '../../lib/reorder/useDragReorder';
import type { Thumbnails } from '../../lib/reorder/useThumbnails';
import type { RotationMap } from './build';
import type { Rotation } from './logic';

interface PageActions {
  onMove: (page: number, target: number, side: MoveSide) => void;
  onRotate: (page: number, delta: number) => void;
  onRemove: (page: number) => void;
}

interface PageGridProps extends PageActions {
  /** 並び順。値は元のページ番号 */
  order: readonly number[];
  rotations: RotationMap;
  thumbs: Thumbnails<number>;
  highlighted: ReadonlySet<number>;
  size: ThumbSize;
}

interface PageCardProps extends PageActions {
  page: number;
  position: number;
  rotation: Rotation;
  /** undefined は作成中、null は表示できないページ */
  thumb: string | null | undefined;
  previous: number | undefined;
  next: number | undefined;
  isMoved: boolean;
  dropMark: MoveSide | undefined;
}

/** 数百ページあっても変わったカードだけを再描画するため memo で包む。 */
const PageCard = memo(function PageCard({
  page,
  position,
  rotation,
  thumb,
  previous,
  next,
  isMoved,
  dropMark,
  onMove,
  onRotate,
  onRemove,
}: PageCardProps) {
  return (
    <li
      className={`thumb${isMoved ? ' is-moved' : ''}${dropMark ? ` is-drop-${dropMark}` : ''}`}
      data-drag-id={page}
      draggable
    >
      <div className="thumb-img-wrap">
        {thumb ? (
          <img
            src={thumb}
            alt={`ページ ${page}`}
            draggable={false}
            style={rotation ? { transform: `rotate(${rotation}deg)` } : undefined}
          />
        ) : (
          <span className="thumb-placeholder">{thumb === null ? '表示できません' : ''}</span>
        )}
      </div>
      <div className="thumb-meta">
        {position} 番目（元 p.{page}）
      </div>
      <div className="thumb-actions">
        <button type="button" aria-label="左に90度回転" onClick={() => onRotate(page, -90)}>
          <Icon name="rotate-left" size={14} />
        </button>
        <button type="button" aria-label="右に90度回転" onClick={() => onRotate(page, 90)}>
          <Icon name="rotate-right" size={14} />
        </button>
        <button
          type="button"
          aria-label="前へ移動"
          onClick={() => previous !== undefined && onMove(page, previous, 'before')}
          disabled={previous === undefined}
        >
          <Icon name="arrow-left" size={14} />
        </button>
        <button
          type="button"
          aria-label="後ろへ移動"
          onClick={() => next !== undefined && onMove(page, next, 'after')}
          disabled={next === undefined}
        >
          <Icon name="arrow-right" size={14} />
        </button>
      </div>
      <div className="thumb-actions is-delete">
        <button type="button" onClick={() => onRemove(page)}>
          削除
        </button>
      </div>
    </li>
  );
});

/** 並び順どおりのページ一覧。カードをドラッグして並び替えられる。 */
export function PageGrid({
  order,
  rotations,
  thumbs,
  highlighted,
  size,
  onMove,
  onRotate,
  onRemove,
}: PageGridProps) {
  const { dropMark, listProps } = useDragReorder('x', (id, target, side) =>
    onMove(Number(id), Number(target), side),
  );

  return (
    <ol className={`thumb-grid is-pages is-${size}`} {...listProps}>
      {order.map((page, index) => (
        <PageCard
          key={page}
          page={page}
          position={index + 1}
          rotation={rotations[page] ?? 0}
          thumb={thumbs.get(page)}
          previous={order[index - 1]}
          next={order[index + 1]}
          isMoved={highlighted.has(page)}
          dropMark={dropMark?.id === String(page) ? dropMark.side : undefined}
          onMove={onMove}
          onRotate={onRotate}
          onRemove={onRemove}
        />
      ))}
    </ol>
  );
}
