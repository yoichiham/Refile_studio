import { useMemo, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Dropzone } from '../../lib/components/Dropzone';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob, downloadResults } from '../../lib/download';
import { rejectionMessage, partitionFiles } from '../../lib/fileIntake';
import { withExtension } from '../../lib/filename';
import { formatBytes } from '../../lib/format';
import { describePageSelection, parsePageRange } from '../../lib/pageRange';
import { PDF_LOAD_ERROR } from '../../lib/pdfErrors';
import { validatePdfFile } from '../../lib/pdfValidation';
import { useLatestRequest } from '../../lib/useLatestRequest';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import {
  EMPTY_SELECTION_ERROR,
  type Rotation,
  applySelection,
  initialOrder,
  movePage,
  removeAt,
  rotateBy,
} from './logic';
import { type PageThumbnail, renderThumbnails } from './render';
import { type RotationMap, extractToSinglePdf, splitToPdfs } from './build';

/** ページへの操作の結果。1回の操作ごとに積み、「1つ戻す」で前の状態に戻る。 */
interface PageEdit {
  order: number[];
  rotations: RotationMap;
}

const NO_EDIT: PageEdit = { order: [], rotations: {} };

export function PdfPagesTool() {
  const [file, setFile] = useToolState<File | null>('pages.file', null);
  const [pages, setPages] = useToolState<PageThumbnail[]>('pages.thumbs', []);
  const [history, setHistory] = useToolState<PageEdit[]>('pages.history', []);
  const { order, rotations } = history[history.length - 1] ?? NO_EDIT;
  const [selectRangeInput, setSelectRangeInput] = useState('');
  const [loadingThumbs, setLoadingThumbs] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useLatestRequest();

  const thumbById = useMemo(() => {
    const map = new Map<number, string>();
    pages.forEach((p) => map.set(p.pageNumber, p.thumbnail));
    return map;
  }, [pages]);

  const selectRangeResult = pages.length > 0 ? parsePageRange(selectRangeInput, pages.length) : null;
  const selectRangeError = selectRangeResult && 'error' in selectRangeResult ? selectRangeResult.error : null;

  const handleFiles = async (files: File[]) => {
    const { valid, rejected } = partitionFiles(files, validatePdfFile);
    if (rejected.length > 0) setError(rejectionMessage(rejected));
    const f = valid[0];
    if (!f) return;
    setFile(f);
    setError('');
    setPages([]);
    setHistory([]);
    setSelectRangeInput('');
    setLoadingThumbs(true);
    const token = request.begin();
    try {
      const thumbs = await renderThumbnails(await f.arrayBuffer());
      // 描画中に別のPDFが選び直されていたら、このサムネイルは捨てる。
      // 反映すると「表示中のページ」と runExport が読む file が別文書になり、
      // 誤った文書にページ順・削除・回転が適用される。
      if (!request.isCurrent(token)) return;
      setPages(thumbs);
      setHistory([{ order: thumbs.map((p) => p.pageNumber), rotations: {} }]);
    } catch (e) {
      if (!request.isCurrent(token)) return;
      setError(e instanceof Error ? e.message : PDF_LOAD_ERROR);
      setFile(null);
    } finally {
      if (request.isCurrent(token)) setLoadingThumbs(false);
    }
  };

  const edit = (change: Partial<PageEdit>) => {
    setError('');
    setHistory((prev) => [...prev, { order, rotations, ...change }]);
  };

  const undo = () => {
    setError('');
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const rotatePage = (pageNumber: number, delta: number) => {
    const angle = rotateBy((rotations[pageNumber] ?? 0) as Rotation, delta);
    edit({ rotations: { ...rotations, [pageNumber]: angle } });
  };

  const applyRangeSelection = () => {
    if (!selectRangeResult || 'error' in selectRangeResult) return;
    const next = applySelection(order, selectRangeResult.pages);
    // 1ページも減らないときは積まない（「1つ戻す」を押しても何も変わらなくなるため）
    if (next.length < order.length) edit({ order: next });
    setSelectRangeInput('');
  };

  const restoreAllPages = () => edit({ order: initialOrder(pages.length), rotations: {} });

  const runExport = async (mode: 'single' | 'split') => {
    if (!file) return;
    if (order.length === 0) {
      setError(EMPTY_SELECTION_ERROR);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      if (mode === 'single') {
        downloadBlob(await extractToSinglePdf(data, order, rotations), withExtension(file.name, 'pdf'));
      } else {
        const parts = await splitToPdfs(data, order, rotations);
        await downloadResults(parts, withExtension(file.name, 'zip'));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : PDF_LOAD_ERROR);
    } finally {
      setBusy(false);
    }
  };

  useToolHeader({ icon: <Icon name="pages" />, title: 'PDF ページ操作', meta: file?.name }, [file]);

  return (
    <div className="tool-content">
      <Dropzone
        accept="application/pdf"
        onFiles={handleFiles}
        label="PDF をドラッグ&ドロップ、またはクリックして選択"
        selectedLabel={file ? `${file.name} ・ ${formatBytes(file.size)}` : undefined}
      />

      {loadingThumbs && <Loading label="ページを読み込み中…" />}

      {pages.length > 0 && (
        <div className="field" style={{ maxWidth: 320, marginTop: 16 }}>
          <label className="field-label" htmlFor="page-range-select">
            範囲でページを絞り込む
          </label>
          <input
            id="page-range-select"
            type="text"
            placeholder="例: 1-5,10,20-25"
            value={selectRangeInput}
            onChange={(e) => setSelectRangeInput(e.target.value)}
          />
          <p className="field-note" style={selectRangeError ? { color: 'var(--danger)' } : undefined}>
            {selectRangeError ??
              (selectRangeResult && 'pages' in selectRangeResult
                ? describePageSelection(selectRangeResult.pages, pages.length)
                : '')}
          </p>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={applyRangeSelection}
            disabled={!selectRangeInput || !!selectRangeError}
          >
            この範囲だけ残す
          </button>
        </div>
      )}

      {pages.length > 0 && (
        <div className="page-controls">
          <span role="status">
            {order.length} / {pages.length} ページ
          </span>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={undo}
            disabled={history.length <= 1}
          >
            1つ戻す
          </button>
        </div>
      )}

      {order.length > 0 && (
        <div className="thumb-grid is-pages">
          {order.map((pageNumber, index) => (
            <div className="thumb" key={pageNumber}>
              <div className="thumb-img-wrap">
                <img
                  src={thumbById.get(pageNumber)}
                  alt={`ページ ${pageNumber}`}
                  style={
                    rotations[pageNumber] ? { transform: `rotate(${rotations[pageNumber]}deg)` } : undefined
                  }
                />
              </div>
              <div className="thumb-meta">
                {index + 1} 番目（元 p.{pageNumber}）
              </div>
              <div className="thumb-actions">
                <button type="button" aria-label="左に90度回転" onClick={() => rotatePage(pageNumber, -90)}>
                  <Icon name="rotate-left" size={14} />
                </button>
                <button type="button" aria-label="右に90度回転" onClick={() => rotatePage(pageNumber, 90)}>
                  <Icon name="rotate-right" size={14} />
                </button>
                <button
                  type="button"
                  aria-label="前へ移動"
                  onClick={() => edit({ order: movePage(order, index, -1) })}
                  disabled={index === 0}
                >
                  <Icon name="arrow-left" size={14} />
                </button>
                <button
                  type="button"
                  aria-label="後ろへ移動"
                  onClick={() => edit({ order: movePage(order, index, 1) })}
                  disabled={index === order.length - 1}
                >
                  <Icon name="arrow-right" size={14} />
                </button>
              </div>
              <div className="thumb-actions is-delete">
                <button type="button" onClick={() => edit({ order: removeAt(order, index) })}>
                  削除
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {pages.length > 0 && order.length === 0 && (
        <div className="empty-state">
          <p>すべてのページを削除しました。</p>
          <button type="button" className="btn btn-secondary" onClick={restoreAllPages}>
            全ページを復元
          </button>
        </div>
      )}

      <ErrorMessage>{error || undefined}</ErrorMessage>

      {busy && <Loading label="書き出し中…" />}

      {file && (
        <div className="btn-row">
          <button type="button" className="btn" onClick={() => runExport('single')} disabled={busy}>
            1つの PDF にまとめる
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => runExport('split')} disabled={busy}>
            各ページを個別 PDF（ZIP）
          </button>
        </div>
      )}
    </div>
  );
}
