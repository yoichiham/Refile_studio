import type { ReactNode } from 'react';
import { Icon } from '../../app/icons';
import { compareLikeExplorer } from '../explorerOrder';
import { type MoveSide, isSameOrder, moveItems } from './logic';
import { useDragReorder } from './useDragReorder';

const keys = new WeakMap<File, string>();
let keyCount = 0;

/** ファイルごとに変わらない目印。並び替えても同じ行とみなされ、縮小画像を作り直さずに済む。 */
function keyOf(file: File): string {
  let key = keys.get(file);
  if (!key) {
    keyCount += 1;
    key = `file-${keyCount}`;
    keys.set(file, key);
  }
  return key;
}

interface SortableFileListProps {
  files: readonly File[];
  onChange: (files: File[]) => void;
  /** 行の左に出す縮小画像 */
  renderThumb: (file: File) => ReactNode;
  /** 書き出し中など、並びを変えられたくないとき */
  disabled?: boolean;
}

/** 上から順に1つにまとめるファイルの一覧。ドラッグ・名前順・↑↓で並び替えられる。 */
export function SortableFileList({
  files,
  onChange,
  renderThumb,
  disabled = false,
}: SortableFileListProps) {
  const move = (id: string, target: string, side: MoveSide) => {
    const byKey = new Map(files.map((file) => [keyOf(file), file]));
    onChange([...moveItems(files, [byKey.get(id)!], byKey.get(target)!, side)]);
  };
  const { dropMark, listProps } = useDragReorder('y', move);

  const sorted = [...files].sort((a, b) => compareLikeExplorer(a.name, b.name));

  return (
    <>
      {files.length > 1 && (
        <div className="list-controls">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => onChange(sorted)}
            disabled={disabled || isSameOrder(files, sorted)}
          >
            名前順に並べる
          </button>
          <span className="field-note">ドラッグでも並び替えられます</span>
        </div>
      )}
      <ol className="file-list is-sortable" {...listProps}>
        {files.map((file, index) => {
          const key = keyOf(file);
          const mark = dropMark?.id === key ? ` is-drop-${dropMark.side}` : '';
          return (
            <li key={key} data-drag-id={key} draggable={!disabled} className={mark.trim() || undefined}>
              {renderThumb(file)}
              <span className="file-order">{index + 1}.</span>
              <span className="file-name">{file.name}</span>
              <button
                type="button"
                aria-label="上へ移動"
                onClick={() => move(key, keyOf(files[index - 1]), 'before')}
                disabled={disabled || index === 0}
              >
                <Icon name="arrow-up" size={14} />
              </button>
              <button
                type="button"
                aria-label="下へ移動"
                onClick={() => move(key, keyOf(files[index + 1]), 'after')}
                disabled={disabled || index === files.length - 1}
              >
                <Icon name="arrow-down" size={14} />
              </button>
              <button
                type="button"
                onClick={() => onChange(files.filter((other) => other !== file))}
                disabled={disabled}
              >
                外す
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
