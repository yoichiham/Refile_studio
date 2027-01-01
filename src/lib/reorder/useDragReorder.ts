import { type DragEvent, useState } from 'react';
import { type Axis, type MoveSide, dropSide } from './logic';

/** ドラッグイベントが起きた項目を返す。項目の隙間なら null。 */
function itemAt(e: DragEvent): HTMLElement | null {
  const node = e.target as Node;
  const element = node instanceof Element ? node : node.parentElement;
  return element?.closest<HTMLElement>('[data-drag-id]') ?? null;
}

/**
 * 一覧をドラッグで並び替える。一覧の要素に listProps を、各項目に draggable と data-drag-id を付ける。
 * dropMark は、挿入位置の線を出す項目とその側。
 */
export function useDragReorder(
  axis: Axis,
  onMove: (id: string, target: string, side: MoveSide) => void,
) {
  // 項目のドラッグ中だけ値が入る。外から来たファイルのドラッグでは null のまま
  const [dragging, setDragging] = useState<string | null>(null);
  const [dropAt, setDropAt] = useState<{ id: string; side: MoveSide } | null>(null);

  const endDrag = () => {
    setDragging(null);
    setDropAt(null);
  };

  const onDragStart = (e: DragEvent) => {
    const id = itemAt(e)?.dataset.dragId;
    if (id === undefined) return;
    // Firefox はデータがないとドラッグを始めない。独自の型にして、他の入力欄やアプリに文字が落ちるのを防ぐ
    e.dataTransfer.setData('application/x-refile-item', id);
    e.dataTransfer.effectAllowed = 'move';
    setDragging(id);
  };

  // dragenter と dragover の両方で使う。dragenter を受け付けないと、素早く放したときに drop が起きない
  const onDragOver = (e: DragEvent) => {
    if (dragging === null) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    const item = itemAt(e);
    if (!item) return; // 項目の隙間では直前の挿入位置を保つ
    const id = item.dataset.dragId!;
    const side = dropSide(e, item.getBoundingClientRect(), axis);
    setDropAt((prev) => (prev?.id === id && prev.side === side ? prev : { id, side }));
  };

  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropAt(null);
  };

  const onDrop = (e: DragEvent) => {
    if (dragging === null) return;
    e.preventDefault();
    if (dropAt && dropAt.id !== dragging) onMove(dragging, dropAt.id, dropAt.side);
    endDrag();
  };

  return {
    dropMark: dropAt && dropAt.id !== dragging ? dropAt : null,
    listProps: {
      onDragStart,
      onDragEnter: onDragOver,
      onDragOver,
      onDragLeave,
      onDrop,
      onDragEnd: endDrag,
    },
  };
}
