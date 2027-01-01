import { useCallback, useRef, useState } from 'react';
import { type BatchFailure, type BatchItemResult, type BatchItemStatus, runBatch } from './batch';
import { downloadResults } from './download';

export interface BatchProgress {
  done: number;
  total: number;
  currentName: string;
}

export interface UseBatchRun {
  busy: boolean;
  /** 中止を受け付けて、今の1件が終わるのを待っている。 */
  stopping: boolean;
  /** 前回の変換を途中で中止した。 */
  cancelled: boolean;
  /** 中止したとき、それまでに変換できた分。 */
  finished: readonly BatchItemResult[];
  /** finished を保存する。 */
  saveFinished: () => Promise<void>;
  progress: BatchProgress | null;
  statuses: BatchItemStatus[];
  failures: BatchFailure[];
  /** バッチ全体を止めた失敗（ZIP 生成失敗など）。個々のファイルの失敗は failures 側。 */
  error: string | null;
  run: <T extends { name: string }>(
    files: readonly T[],
    convert: (file: T, index: number, signal?: AbortSignal) => Promise<BatchItemResult>,
    options: { zipName: string },
  ) => Promise<void>;
  cancel: () => void;
  reset: () => void;
}

/**
 * バッチ変換の進捗・状態をローカル state として保持するフック。
 * useToolState（セッションストア）には置かない — 更新のたびに全ツールの
 * 全コンシューマが再レンダーされる既知の制約があるため（session.tsx 参照）。
 * 出力 Blob もセッションには残さず、完了時にその場でダウンロードして手放す。
 * 中止したときだけは finished に残し、保存するかを利用者に選んでもらう。
 */
export function useBatchRun(): UseBatchRun {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<BatchProgress | null>(null);
  const [statuses, setStatuses] = useState<BatchItemStatus[]>([]);
  const [failures, setFailures] = useState<BatchFailure[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [stopping, setStopping] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [finished, setFinished] = useState<readonly BatchItemResult[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const zipNameRef = useRef('');

  /** 保存する。失敗は投げずに error で知らせる（呼び出し側はイベントハンドラのため）。 */
  const save = useCallback(async (results: readonly BatchItemResult[]) => {
    try {
      await downloadResults(results, zipNameRef.current);
    } catch (e) {
      // ここを握りつぶすと、呼び出し側に未処理の rejection が漏れるだけで、
      // ファイルもエラーも出ない「完全な無反応」になる。ZIP 生成の失敗が典型。
      setError(e instanceof Error ? e.message : 'ファイルの書き出しに失敗しました');
    }
  }, []);

  const reset = useCallback(() => {
    setStatuses([]);
    setFailures([]);
    setProgress(null);
    setError(null);
    setCancelled(false);
    setFinished([]);
  }, []);

  const run = useCallback(
    async <T extends { name: string }>(
      files: readonly T[],
      convert: (file: T, index: number, signal?: AbortSignal) => Promise<BatchItemResult>,
      options: { zipName: string },
    ) => {
      const controller = new AbortController();
      abortRef.current = controller;
      zipNameRef.current = options.zipName;
      reset();
      setBusy(true);
      setStatuses(files.map(() => 'pending'));
      try {
        const outcome = await runBatch(files, convert, {
          signal: controller.signal,
          onProgress: (done, total, current) => setProgress({ done, total, currentName: current.name }),
          onStatus: (index, status) =>
            setStatuses((prev) => {
              const next = [...prev];
              next[index] = status;
              return next;
            }),
        });
        setFailures(outcome.failures);
        if (outcome.cancelled) {
          setCancelled(true);
          setFinished(outcome.results);
        } else {
          await save(outcome.results);
        }
      } finally {
        setBusy(false);
        setStopping(false);
        setProgress(null);
        abortRef.current = null;
      }
    },
    [reset, save],
  );

  const cancel = useCallback(() => {
    if (!abortRef.current) return;
    setStopping(true);
    abortRef.current.abort();
  }, []);

  const saveFinished = useCallback(() => save(finished), [save, finished]);

  return {
    busy,
    stopping,
    cancelled,
    finished,
    saveFinished,
    progress,
    statuses,
    failures,
    error,
    run,
    cancel,
    reset,
  };
}
