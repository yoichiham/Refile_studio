export const PART_LOAD_ERROR =
  '処理に必要な部品を読み込めませんでした。ページを再読み込みしてから、もう一度お試しください';

/** 後から読み込む部品（大きなライブラリなど）を読み込めなかったときのエラー。 */
export class PartLoadError extends Error {
  constructor(cause?: unknown) {
    super(PART_LOAD_ERROR, { cause });
    this.name = 'PartLoadError';
  }
}

/**
 * 部品を読み込む（動的 import を包む）。
 * サイトを更新したあとに開いたままのタブでは、古い部品がサーバーから消えていて失敗する。
 * 「ファイルが壊れている」といった見当違いの案内をしないよう、専用のエラーに変える。
 */
export async function loadPart<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new PartLoadError(cause);
  }
}
