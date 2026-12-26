import { memo, useMemo } from 'react';
import type { MoveSide, ZipImage } from './logic';

export interface ThumbGridProps {
  images: readonly ZipImage[];
  order: readonly string[];
  names: ReadonlyMap<string, string>;
  thumbs: ReadonlyMap<string, string | null>;
  highlighted: ReadonlySet<string>;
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
  onMove,
}: ThumbCardProps) {
  return (
    <li className="thumb">
      <div className="thumb-img-wrap">
        {thumb ? (
          <img src={thumb} alt={originalName} />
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
          ←
        </button>
        <button
          type="button"
          aria-label={`${originalName} を後ろへ移動`}
          onClick={() => next !== undefined && onMove(path, next, 'after')}
          disabled={next === undefined}
        >
          →
        </button>
      </div>
    </li>
  );
});

/** 並び順どおりのサムネイル一覧。 */
export function ThumbGrid({ images, order, names, thumbs, onMove }: ThumbGridProps) {
  const originalNames = useMemo(() => new Map(images.map((i) => [i.path, i.name])), [images]);

  return (
    <ol className="thumb-grid">
      {order.map((path, index) => (
        <ThumbCard
          key={path}
          path={path}
          originalName={originalNames.get(path)!}
          newName={names.get(path)!}
          thumb={thumbs.get(path)}
          previous={order[index - 1]}
          next={order[index + 1]}
          onMove={onMove}
        />
      ))}
    </ol>
  );
}
