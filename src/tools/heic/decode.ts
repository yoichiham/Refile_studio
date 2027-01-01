import { PartLoadError } from '../../lib/part';
import { HEIC_CONVERT_ERROR, HEIC_TIMEOUT_ERROR } from './logic';

export type HeicReply = { image: ImageBitmap } | { error: string };

/** 1枚にかけてよい時間。48MP の写真でも数秒で終わるため、超えたら止まったとみなす。 */
export const HEIC_TIMEOUT_MS = 120_000;

/** 使い終わってから Worker を片付けるまでの時間。大きな写真では数百MBを持ち続けるため。 */
export const HEIC_IDLE_MS = 10_000;

/** 次の変換で使い回す Worker。変換中のものは、中止でほかの変換を巻き込まないよう、ここに置かない */
let idleWorker: Worker | null = null;
let idleTimer: ReturnType<typeof setTimeout> | undefined;

/** 手の空いている Worker を片付ける。次に変換するときは作り直す。 */
export function dropIdleWorker(): void {
  clearTimeout(idleTimer);
  idleWorker?.terminate();
  idleWorker = null;
}

/**
 * HEIC を画像に戻す。変換部品は約 3.2MB あるため、使うときに初めて読み込む。
 * 中止と時間切れでは Worker ごと止める（部品が固まっていても、次の変換に響かせない）。
 */
export function decodeHeic(file: Blob, signal?: AbortSignal): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    clearTimeout(idleTimer);
    const worker =
      idleWorker ?? new Worker(new URL('./heic.worker.ts', import.meta.url), { type: 'module' });
    idleWorker = null;

    const finish = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.onmessage = null;
      worker.onerror = null;
    };
    const abandon = (reason: unknown) => {
      finish();
      worker.terminate();
      reject(reason);
    };
    const onAbort = () => abandon(signal!.reason);
    const timer = setTimeout(() => abandon(new Error(HEIC_TIMEOUT_ERROR)), HEIC_TIMEOUT_MS);

    signal?.addEventListener('abort', onAbort);
    worker.onerror = (event) => abandon(new PartLoadError(event.message));
    worker.onmessage = ({ data }: MessageEvent<HeicReply>) => {
      finish();
      dropIdleWorker();
      idleWorker = worker;
      idleTimer = setTimeout(dropIdleWorker, HEIC_IDLE_MS);
      if ('image' in data) resolve(data.image);
      else reject(new Error(HEIC_CONVERT_ERROR, { cause: data.error }));
    };
    worker.postMessage(file);
  });
}
