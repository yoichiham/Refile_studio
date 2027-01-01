import { useEffect, useReducer } from 'react';

const REFRESH_MS = 200;

/** 縮小画像の置き場所。値は data URL、null は表示できないもの、未登録は作成中。 */
export type Thumbnails<K> = Map<K, string | null>;

export interface ThumbnailMaker<K> {
  /** 1枚作る。表示できないものは例外を投げる */
  make: (key: K) => Promise<string>;
  /** 作り終えたとき、または途中で止めたときに呼ばれる */
  close?: () => void;
}

/**
 * 縮小画像を 1 枚ずつ作り、できた分から session.thumbs に入れて再描画する。
 *
 * useToolState は更新のたびに全利用箇所を再描画するため、1 枚ごとの進捗には使わず、
 * 再描画はこのフックの中だけで 200ms ごとに行う。
 * ツールを離れると止まり、戻ると session.thumbs にないものから再開する。
 * keysOf と open には、描画のたびに変わらない関数を渡すこと（変わると最初からになる）。
 */
export function useThumbnails<K, S extends { thumbs: Thumbnails<K> }>(
  session: S | null,
  keysOf: (session: S) => readonly K[],
  open: (session: S) => ThumbnailMaker<K> | Promise<ThumbnailMaker<K>>,
): void {
  const [, refresh] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    if (!session) return;
    const { thumbs } = session;
    const missing = keysOf(session).filter((key) => !thumbs.has(key));
    if (missing.length === 0) return;
    let stopped = false;
    let dirty = false;
    const timer = setInterval(() => {
      if (!dirty) return;
      dirty = false;
      refresh();
    }, REFRESH_MS);

    const run = async () => {
      let maker: ThumbnailMaker<K>;
      try {
        maker = await open(session);
      } catch {
        // 1枚も作れない。作成中のままに見えないようにする
        if (!stopped) missing.forEach((key) => thumbs.set(key, null));
        return;
      }
      for (const key of missing) {
        if (stopped) break;
        // 壊れた画像などは null にする。並び替えと書き出しの対象には残す
        const thumb = await maker.make(key).catch(() => null);
        if (stopped) break;
        thumbs.set(key, thumb);
        dirty = true;
      }
      maker.close?.();
    };
    void run().then(() => {
      clearInterval(timer);
      if (!stopped) refresh();
    });

    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [session, keysOf, open]);
}
