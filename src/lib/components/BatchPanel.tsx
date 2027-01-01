import {
  BATCH_STATUS_LABELS,
  type BatchFailure,
  batchSummaryMessage,
  cancelledMessage,
} from '../batch';
import type { UseBatchRun } from '../useBatchRun';
import { ErrorMessage } from './ErrorMessage';
import { ProgressBar } from './ProgressBar';

interface BatchPanelProps {
  files: readonly File[];
  batch: UseBatchRun;
  onConvert: () => void;
}

/** 複数ファイルの一括変換の、一覧・結果・操作ボタン（画像変換と HEIC 変換で共用）。 */
export function BatchPanel({ files, batch, onConvert }: BatchPanelProps) {
  const { busy, cancelled, failures, finished, progress } = batch;
  const settled = !busy;
  return (
    <>
      <ul className="file-list">
        {files.map((file, index) => {
          const status = batch.statuses[index] ?? 'pending';
          return (
            <li key={`${file.name}-${index}`}>
              <span className="file-order">{index + 1}.</span>
              <span className="file-name">{file.name}</span>
              <span className={`batch-status is-${status}`}>{BATCH_STATUS_LABELS[status]}</span>
            </li>
          );
        })}
      </ul>

      {batch.error && <ErrorMessage>{batch.error}</ErrorMessage>}

      {settled && cancelled && (
        <ErrorMessage tone="warn">
          <div>{cancelledMessage(finished.length)}</div>
          {failures.length > 0 && <div>{failures.length} 件は変換できませんでした</div>}
          <FailureList failures={failures} />
        </ErrorMessage>
      )}

      {settled && !cancelled && failures.length > 0 && (
        <ErrorMessage tone="warn">
          <div>{batchSummaryMessage(files.length - failures.length, failures.length)}</div>
          <FailureList failures={failures} />
        </ErrorMessage>
      )}

      <div className="btn-row">
        <button type="button" className="btn" onClick={onConvert} disabled={busy}>
          変換してダウンロード
        </button>
        {settled && finished.length > 0 && (
          <button type="button" className="btn btn-secondary" onClick={() => void batch.saveFinished()}>
            変換できた {finished.length} 件を保存
          </button>
        )}
        {busy && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={batch.cancel}
            disabled={batch.stopping}
          >
            {batch.stopping ? '中止しています…' : '中止'}
          </button>
        )}
      </div>

      {progress && (
        <ProgressBar
          done={progress.done}
          total={progress.total}
          label={`変換中… ${progress.done} / ${progress.total} 件（${progress.currentName}）`}
        />
      )}
    </>
  );
}

function FailureList({ failures }: { failures: readonly BatchFailure[] }) {
  if (failures.length === 0) return null;
  return (
    <ul className="failure-list">
      {failures.map((failure, index) => (
        <li key={`${failure.fileName}-${index}`}>
          <span className="failure-name">{failure.fileName}</span>
          <span className="failure-reason">{failure.message}</span>
        </li>
      ))}
    </ul>
  );
}
