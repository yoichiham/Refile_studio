import { useCallback, useRef } from 'react';

export interface LatestRequest {
  /** 新しい要求を開始し、そのトークンを返す。以前のトークンはすべて無効になる。 */
  begin: () => number;
  /** そのトークンがまだ最新か（＝結果を反映してよいか）。 */
  isCurrent: (token: number) => boolean;
  /** 進行中の要求の結果をすべて破棄させる（設定変更・選択解除時など）。 */
  invalidate: () => void;
}

/**
 * 「await から戻ったとき、自分がまだ最新の要求か」を判定するための世代トークン。
 *
 * 非同期変換では、await の間に対象ファイルや出力設定が変わりうる。ガードしないと
 * 古い結果が新しい設定・新しいファイル名と結び付き、拡張子と中身が食い違った
 * ファイルを無言で出力してしまう（例：変換中に PNG へ切替 → JPEG の中身が .png になる）。
 *
 * state ではなく ref で持つ。再レンダーを起こさず、同一レンダー内で begin した
 * 直後でも isCurrent が正しく判定できる必要があるため。
 */
export function useLatestRequest(): LatestRequest {
  const tokenRef = useRef(0);
  const currentRef = useRef(0);

  const begin = useCallback(() => {
    tokenRef.current += 1;
    currentRef.current = tokenRef.current;
    return tokenRef.current;
  }, []);

  // 0 は「有効なトークンなし」を表す番兵。begin() は必ず 1 以上を返す。
  const isCurrent = useCallback((token: number) => currentRef.current !== 0 && currentRef.current === token, []);

  const invalidate = useCallback(() => {
    currentRef.current = 0;
  }, []);

  return { begin, isCurrent, invalidate };
}
