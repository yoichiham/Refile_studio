import { useCallback, useEffect, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Dropzone } from '../../lib/components/Dropzone';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob, downloadResults } from '../../lib/download';
import { rejectionMessage, partitionFiles } from '../../lib/fileIntake';
import { withExtension } from '../../lib/filename';
import { formatBytes } from '../../lib/format';
import { describePageSelection, parsePageRange } from '../../lib/pageRange';
import { loadEditablePdf } from '../../lib/pdfEdit';
import { PDF_LOAD_ERROR } from '../../lib/pdfErrors';
import { PDF_ACCEPT, validatePdfFile } from '../../lib/pdfValidation';
import { MoveForm } from '../../lib/reorder/MoveForm';
import { ThumbSizeSwitch } from '../../lib/reorder/ThumbSizeSwitch';
import { type MoveSide, moveItems } from '../../lib/reorder/logic';
import { type Thumbnails, useThumbnails } from '../../lib/reorder/useThumbnails';
import { useThumbGrid } from '../../lib/reorder/useThumbGrid';
import { useLatestRequest } from '../../lib/useLatestRequest';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import {
  EMPTY_SELECTION_ERROR,
  applySelection,
  initialOrder,
  parsePageMove,
  rotateBy,
} from './logic';
import { PageGrid } from './PageGrid';
import { openPageThumbnails } from './render';
import { type RotationMap, extractToSinglePdf, splitToPdfs } from './build';

/** 作業中の PDF。ツールを切り替えても残るよう、セッションストアに置く。 */
interface PdfSession {
  file: File;
  totalPages: number;
  /** 作成済みの縮小画像（元のページ番号 → data URL） */
  thumbs: Thumbnails<number>;
}

/** ページへの操作の結果。1回の操作ごとに積み、「1つ戻す」で前の状態に戻る。 */
interface PageEdit {
  /** 並び順。値は元のページ番号 */
  order: readonly number[];
  rotations: RotationMap;
}

const NO_EDIT: PageEdit = { order: [], rotations: {} };
const NONE: ReadonlySet<number> = new Set();
const pageNumbers = ({ totalPages }: PdfSession) => initialOrder(totalPages);
const openThumbnails = ({ file }: PdfSession) => openPageThumbnails(file);

/** PDF のページを並び替え・回転・削除して書き出すツール（SPEC §6.7）。 */
export function PdfPagesTool() {
  const [session, setSession] = useToolState<PdfSession | null>('pages.session', null);
  // 先頭が開いたときの状態、末尾が今の状態
  const [history, setHistory] = useToolState<readonly PageEdit[]>('pages.history', []);
  const { order, rotations } = history[history.length - 1] ?? NO_EDIT;
  const [selectRangeInput, setSelectRangeInput] = useState('');
  // 別の PDF を開いたら、番号の入力欄を空に戻すための数
  const [openCount, setOpenCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [highlighted, setHighlighted] = useState<ReadonlySet<number>>(NONE);
  const { size, changeSize, gridRef, controlsRef, scrollToMoved } = useThumbGrid('pages.thumbSize');
  const { begin, isCurrent, invalidate } = useLatestRequest();
  useThumbnails(session, pageNumbers, openThumbnails);

  // ツールを離れたら読み込みを捨てる。戻ってから始めた作業を、古い結果で上書きしないため
  useEffect(() => invalidate, [invalidate]);

  const totalPages = session?.totalPages ?? 0;
  const selectRangeResult = totalPages > 0 ? parsePageRange(selectRangeInput, totalPages) : null;
  const selectRangeError = selectRangeResult && 'error' in selectRangeResult ? selectRangeResult.error : null;

  const handleFiles = async (files: File[]) => {
    const { valid, rejected } = partitionFiles(files, validatePdfFile);
    setError(rejectionMessage(rejected));
    const file = valid[0];
    if (!file) return;
    setLoading(true);
    const token = begin();
    try {
      // 保存できない PDF は、並び替えを始める前に断る
      const doc = await loadEditablePdf(await file.arrayBuffer());
      // 読み込み中に別のPDFが選び直されていたら、この結果は捨てる
      if (!isCurrent(token)) return;
      setSession({ file, totalPages: doc.getPageCount(), thumbs: new Map() });
      setHistory([{ order: initialOrder(doc.getPageCount()), rotations: {} }]);
      setSelectRangeInput('');
      setOpenCount((n) => n + 1);
      setStatus('');
      setHighlighted(NONE);
    } catch (e) {
      // 今の作業は残す（誤って壊れた PDF を落としただけで失わせない）
      if (!isCurrent(token)) return;
      const reason = e instanceof Error ? e.message : PDF_LOAD_ERROR;
      setError(`${file.name} を開けませんでした。${reason}`);
    } finally {
      if (isCurrent(token)) setLoading(false);
    }
  };

  const clearFeedback = useCallback(() => {
    setError('');
    setStatus('');
    setHighlighted(NONE);
  }, []);

  /** 今の状態を変えて積む。change が同じものを返したら何もしない。 */
  const edit = useCallback(
    (change: (current: PageEdit) => PageEdit) => {
      clearFeedback();
      setHistory((prev) => {
        const current = prev[prev.length - 1];
        const next = change(current);
        return next === current ? prev : [...prev, next];
      });
    },
    [clearFeedback, setHistory],
  );

  const movePages = useCallback(
    (moved: readonly number[], target: number, side: MoveSide) => {
      edit((current) => {
        const next = moveItems(current.order, moved, target, side);
        return next === current.order ? current : { ...current, order: next };
      });
      setHighlighted(new Set(moved));
    },
    [edit],
  );

  const moveCard = useCallback(
    (page: number, target: number, side: MoveSide) => movePages([page], target, side),
    [movePages],
  );

  const rotatePage = useCallback(
    (page: number, delta: number) =>
      edit((current) => ({
        ...current,
        rotations: {
          ...current.rotations,
          [page]: rotateBy(current.rotations[page] ?? 0, delta),
        },
      })),
    [edit],
  );

  const removePage = useCallback(
    (page: number) =>
      edit((current) => ({ ...current, order: current.order.filter((n) => n !== page) })),
    [edit],
  );

  const moveByNumber = (source: string, target: string, side: MoveSide) => {
    clearFeedback();
    const move = parsePageMove(source, target, order, totalPages);
    if ('error' in move) {
      setError(move.error);
      return;
    }
    if (moveItems(order, move.moved, move.target, side) === order) {
      setStatus('すでにその位置にあります');
      return;
    }
    movePages(move.moved, move.target, side);
    scrollToMoved();
    const sideLabel = side === 'after' ? '後ろ' : '前';
    setStatus(`${source} ページを ${target} ページの${sideLabel}へ移動しました`);
  };

  const undo = () => {
    clearFeedback();
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  const applyRangeSelection = () => {
    if (!selectRangeResult || 'error' in selectRangeResult) return;
    const { pages } = selectRangeResult;
    edit((current) => {
      const next = applySelection(current.order, pages);
      // 1ページも減らないときは積まない（「1つ戻す」を押しても何も変わらなくなるため）
      return next.length === current.order.length ? current : { ...current, order: next };
    });
    setSelectRangeInput('');
  };

  const restoreAllPages = () => edit(() => ({ order: initialOrder(totalPages), rotations: {} }));

  const runExport = async (mode: 'single' | 'split') => {
    if (!session) return;
    const { file } = session;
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

  useToolHeader(
    { icon: <Icon name="pages" />, title: 'PDF ページ操作', meta: session?.file.name },
    [session],
  );

  return (
    <div className="tool-content">
      <Dropzone
        accept={PDF_ACCEPT}
        onFiles={handleFiles}
        label="PDF をドラッグ&ドロップ、またはクリックして選択"
        selectedLabel={session ? `${session.file.name} ・ ${formatBytes(session.file.size)}` : undefined}
      />

      {loading && <Loading label="PDF を読み込み中…" />}

      {session ? (
        <>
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
                  ? describePageSelection(selectRangeResult.pages, totalPages)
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

          <p className="field-note">
            番号は元のページ番号です。30-32 のように複数ページをまとめて動かせます。
          </p>
          {/* ページが多いと縦に長くなるため、操作と結果の表示は常に見える位置に固定する */}
          <div className="sticky-controls" ref={controlsRef}>
            <MoveForm
              key={openCount}
              noun="ページ"
              unit="ページ"
              examples={['30', '2']}
              disabled={order.length < 2}
              onMove={moveByNumber}
            >
              <ThumbSizeSwitch label="ページの表示サイズ" size={size} onChange={changeSize} />
              <button
                type="button"
                className="btn btn-secondary"
                onClick={undo}
                disabled={history.length <= 1}
              >
                1つ戻す
              </button>
            </MoveForm>

            <p className="field-note status-line" role="status">
              <span>
                {order.length} / {totalPages} ページ
              </span>
              {status && <span>{status}</span>}
            </p>
            <ErrorMessage>{error || undefined}</ErrorMessage>
          </div>

          <div ref={gridRef}>
            {order.length > 0 ? (
              <PageGrid
                order={order}
                rotations={rotations}
                thumbs={session.thumbs}
                highlighted={highlighted}
                size={size}
                onMove={moveCard}
                onRotate={rotatePage}
                onRemove={removePage}
              />
            ) : (
              <div className="empty-state">
                <p>すべてのページを削除しました。</p>
                <button type="button" className="btn btn-secondary" onClick={restoreAllPages}>
                  全ページを復元
                </button>
              </div>
            )}
          </div>

          <div className="sticky-footer">
            <div className="btn-row">
              <button type="button" className="btn" onClick={() => runExport('single')} disabled={busy}>
                1つの PDF にまとめる
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => runExport('split')}
                disabled={busy}
              >
                各ページを個別 PDF（ZIP）
              </button>
              {busy && <Loading label="書き出し中…" />}
            </div>
          </div>
        </>
      ) : (
        <ErrorMessage>{error || undefined}</ErrorMessage>
      )}
    </div>
  );
}
