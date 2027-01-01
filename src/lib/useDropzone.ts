import { useCallback, useEffect, useState, type DragEvent } from 'react';
import { takeHandedOver } from './handOver';

interface DropzoneProps {
  onDragOver: (e: DragEvent<HTMLElement>) => void;
  onDragLeave: (e: DragEvent<HTMLElement>) => void;
  onDrop: (e: DragEvent<HTMLElement>) => void;
}

interface UseDropzoneResult {
  isOver: boolean;
  dropzoneProps: DropzoneProps;
}

/**
 * 全ツール共通のドラッグ&ドロップ受け取りフック（SPEC §7）。
 * ドロップされた File 配列を onFiles に渡す。クリック選択と併用する前提。
 */
export function useDropzone(onFiles: (files: File[]) => void): UseDropzoneResult {
  const [isOver, setIsOver] = useState(false);

  // ホームなどから渡されたファイルも、ここに落とされたものとして扱う
  useEffect(() => {
    // 開発時は、画面が用意された直後に一度片付けられる（StrictMode）。落ち着いてから受け取る
    const timer = setTimeout(() => {
      const files = takeHandedOver();
      if (files.length > 0) onFiles(files);
    });
    return () => clearTimeout(timer);
    // 開いたときに1度だけ見る
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onDragOver = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsOver(true);
  }, []);

  const onDragLeave = useCallback((e: DragEvent<HTMLElement>) => {
    e.preventDefault();
    setIsOver(false);
  }, []);

  const onDrop = useCallback(
    (e: DragEvent<HTMLElement>) => {
      e.preventDefault();
      setIsOver(false);
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) {
        onFiles(files);
      }
    },
    [onFiles],
  );

  return { isOver, dropzoneProps: { onDragOver, onDragLeave, onDrop } };
}
