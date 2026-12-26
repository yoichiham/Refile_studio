import { useEffect, useReducer } from 'react';
import { createThumbnail } from './thumbnail';
import type { ZipSession } from './zip';

const REFRESH_MS = 200;
const EMPTY: ReadonlyMap<string, string | null> = new Map();

/**
 * サムネイルを 1 枚ずつ作り、できた分から返す（path → data URL、null は表示できない画像）。
 *
 * 結果は session.thumbs に直接書き、再描画はこのフックの中だけで 200ms ごとに行う。
 * useToolState は更新のたびに全利用箇所を再描画するため、1 枚ごとの進捗には使わない。
 * ツールを離れると止まり、戻ると session.thumbs にない画像から再開する。
 */
export function useZipThumbnails(session: ZipSession | null): ReadonlyMap<string, string | null> {
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!session) return;
    const { zip, thumbs } = session;
    let stopped = false;
    let dirty = false;
    const timer = setInterval(() => {
      if (!dirty) return;
      dirty = false;
      refresh();
    }, REFRESH_MS);

    const run = async () => {
      for (const { path } of zip.images) {
        if (stopped) return;
        if (thumbs.has(path)) continue;
        let thumb: string | null;
        try {
          const image = await zip.readImage(path);
          if (stopped) return; // 取り出し中にツールを離れたら、重い縮小処理に進まない
          thumb = await createThumbnail(image);
        } catch {
          thumb = null; // 壊れた画像。並び替えと書き出しの対象には残す
        }
        thumbs.set(path, thumb);
        dirty = true;
      }
      clearInterval(timer);
      if (!stopped) refresh();
    };
    void run();

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [session]);

  return session?.thumbs ?? EMPTY;
}
