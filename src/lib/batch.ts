export type BatchItemStatus = 'pending' | 'running' | 'done' | 'error';

export const BATCH_BUSY_ERROR = '変換中はファイルを選び直せません。中止してから選んでください';

/** 一覧に出す、1件ごとの状態。 */
export const BATCH_STATUS_LABELS: Record<BatchItemStatus, string> = {
  pending: '待機中',
  running: '変換中…',
  done: '完了',
  error: '失敗',
};

export interface BatchItemResult {
  name: string;
  blob: Blob;
}

export interface BatchFailure {
  fileName: string;
  message: string;
}

export interface BatchOutcome<R = BatchItemResult> {
  results: R[];
  failures: BatchFailure[];
  cancelled: boolean;
}

export interface RunBatchOptions<T> {
  onProgress?: (done: number, total: number, current: T) => void;
  onStatus?: (index: number, status: BatchItemStatus) => void;
  signal?: AbortSignal;
}

/**
 * ファイル配列を1件ずつ逐次変換する（並列にすると HEIC 50MB×複数枚等で
 * デコード済みビットマップが同時にメモリへ乗り実機で落ちるため）。
 * 1件の失敗で全体を止めず、成功分だけ results に積み上げて続行する。
 * convert には signal も渡す。途中で止められる変換は、signal.reason を投げて中止に応じる。
 */
export async function runBatch<T extends { name: string }, R = BatchItemResult>(
  files: readonly T[],
  convert: (file: T, index: number, signal?: AbortSignal) => Promise<R>,
  options: RunBatchOptions<T> = {},
): Promise<BatchOutcome<R>> {
  const { onProgress, onStatus, signal } = options;
  const results: R[] = [];
  const failures: BatchFailure[] = [];

  for (let i = 0; i < files.length; i++) {
    if (signal?.aborted) {
      return { results, failures, cancelled: true };
    }
    const file = files[i];
    onStatus?.(i, 'running');
    try {
      const result = await convert(file, i, signal);
      results.push(result);
      onStatus?.(i, 'done');
    } catch (e) {
      // 中止で止めた1件は失敗ではない。まだ変換していない状態に戻す
      if (signal?.aborted && e === signal.reason) {
        onStatus?.(i, 'pending');
        return { results, failures, cancelled: true };
      }
      failures.push({ fileName: file.name, message: e instanceof Error ? e.message : String(e) });
      onStatus?.(i, 'error');
    }
    onProgress?.(i + 1, files.length, file);
  }

  return { results, failures, cancelled: false };
}

/**
 * 出力名の衝突を "name (2).ext" 形式で回避する（iPhone の IMG_0001.HEIC
 * 重複のような、同名ファイルが複数選択された場合の対策）。
 * taken には既に確定した名前を都度追加していく想定。
 */
export function uniqueName(taken: Set<string>, name: string): string {
  if (!taken.has(name)) {
    taken.add(name);
    return name;
  }
  const dot = name.lastIndexOf('.');
  const base = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let n = 2;
  let candidate = `${base} (${n})${ext}`;
  while (taken.has(candidate)) {
    n++;
    candidate = `${base} (${n})${ext}`;
  }
  taken.add(candidate);
  return candidate;
}

/** バッチ処理結果の要約メッセージ。全成功なら空文字（表示しない想定）。 */
export function batchSummaryMessage(succeeded: number, failed: number): string {
  if (failed === 0) return '';
  const total = succeeded + failed;
  if (succeeded === 0) {
    return `${total} 件中 ${failed} 件が失敗しました`;
  }
  return `${total} 件中 ${failed} 件が失敗しました（変換できた ${succeeded} 件のみダウンロードしました）`;
}

/** 途中で中止したときの案内。 */
export function cancelledMessage(succeeded: number): string {
  return succeeded > 0
    ? `中止しました。変換できた ${succeeded} 件は保存できます`
    : '中止しました。変換できたファイルはありません';
}

/** 一度に処理できる件数の上限を検証する。 */
export function validateBatchCount(count: number, max: number): string | null {
  return count > max ? `一度に処理できるのは${max}件までです` : null;
}
