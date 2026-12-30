import {
  type FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Dropzone } from '../../lib/components/Dropzone';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import { partitionFiles, rejectionMessage } from '../../lib/fileIntake';
import { useLatestRequest } from '../../lib/useLatestRequest';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import {
  type MoveSide,
  type ZipContents,
  isSameOrder,
  listFiles,
  moveItems,
  outputZipName,
  parseMove,
  pickAnchor,
  planNames,
  titleFromZipName,
  validateZipFile,
} from './logic';
import { EpubExport } from './EpubExport';
import { ThumbGrid, type ThumbSize } from './ThumbGrid';
import { useZipThumbnails } from './useZipThumbnails';
import { ZIP_LOAD_ERROR, type ZipSession, openZip } from './zip';

const BUILD_ERROR = 'ZIP の作成に失敗しました';
const NONE: ReadonlySet<string> = new Set();
const THUMB_SIZES: readonly { value: ThumbSize; label: string }[] = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
];

/** 「150 枚の画像 ・ 画像以外の 1 件はそのまま残します（readme.txt）」 */
function contentsSummary({ images, others }: ZipContents): string {
  const count = `${images.length} 枚の画像`;
  if (others.length === 0) return count;
  return `${count} ・ 画像以外の ${others.length} 件はそのまま残します（${listFiles(others)}）`;
}

/** ZIP 内の連番画像を並び替え、名前を付け直して書き出すツール（SPEC §6.8）。 */
export function ZipImagesTool() {
  const [session, setSession] = useToolState<ZipSession | null>('zipImages.session', null);
  // 先頭が最初の並び、末尾が今の並び
  const [history, setHistory] = useToolState<readonly (readonly string[])[]>(
    'zipImages.history',
    [],
  );
  const [thumbSize, setThumbSize] = useToolState<ThumbSize>('zipImages.thumbSize', 'medium');
  const [epubTitle, setEpubTitle] = useToolState('zipImages.epubTitle', '');
  const [epubOpen, setEpubOpen] = useState(false);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [side, setSide] = useState<MoveSide>('after');
  const [loading, setLoading] = useState(false);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [highlighted, setHighlighted] = useState<ReadonlySet<string>>(NONE);
  // 番号で動かすたびに増やし、動いた画像までスクロールさせる
  const [scrollRequest, setScrollRequest] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const controlsRef = useRef<HTMLDivElement>(null);
  // 表示サイズを変えても同じ位置に残すカードと、その画面上の位置
  const anchorRef = useRef<{ card: Element; top: number } | null>(null);
  const { begin, isCurrent, invalidate } = useLatestRequest();
  const thumbs = useZipThumbnails(session);

  // ツールを離れたら読み込みを捨てる。戻ってから始めた作業を、古い結果で上書きしないため
  useEffect(() => invalidate, [invalidate]);

  useEffect(() => {
    if (scrollRequest === 0) return;
    const moved = gridRef.current?.querySelector('.is-moved');
    // jsdom には scrollIntoView がない
    moved?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
  }, [scrollRequest]);

  // 列数と高さが変わると見ていた場所を見失うため、同じカードを元の位置に戻す
  useLayoutEffect(() => {
    const anchor = anchorRef.current;
    if (anchor) window.scrollBy(0, anchor.card.getBoundingClientRect().top - anchor.top);
  }, [thumbSize]);

  const changeThumbSize = (size: ThumbSize) => {
    if (size === thumbSize) return;
    const viewTop = Math.max(0, controlsRef.current?.getBoundingClientRect().bottom ?? 0);
    const cards = [...(gridRef.current?.querySelectorAll('.thumb') ?? [])];
    const rects = cards.map((card) => card.getBoundingClientRect());
    // 前回と同じカードを優先する。毎回選び直すと、切り替えるたびに少しずつずれるため
    const preferred = [
      ...cards.flatMap((card, i) => (card.classList.contains('is-moved') ? [i] : [])),
      ...(anchorRef.current ? [cards.indexOf(anchorRef.current.card)] : []),
    ];
    const index = pickAnchor(rects, preferred, viewTop, window.innerHeight);
    anchorRef.current =
      index === -1 ? null : { card: cards[index], top: Math.max(rects[index].top, viewTop) };
    setThumbSize(size);
  };

  const order = history[history.length - 1];
  const plan = useMemo(
    () => (session && order ? planNames(session.zip.images, order) : null),
    [session, order],
  );

  const handleFiles = async (files: File[]) => {
    const { valid, rejected } = partitionFiles(files, validateZipFile);
    setError(rejected.length > 0 ? rejectionMessage(rejected) : '');
    const file = valid[0];
    if (!file) return;
    setLoading(true);
    const token = begin();
    try {
      const zip = await openZip(file);
      // 読み込み中に別の ZIP が選び直されていたら、この結果は捨てる
      if (!isCurrent(token)) return;
      setSession({ fileName: file.name, zip, thumbs: new Map() });
      setHistory([zip.images.map((image) => image.path)]);
      setEpubTitle(titleFromZipName(file.name));
      setSource('');
      setTarget('');
      setStatus('');
      setHighlighted(NONE);
    } catch (e) {
      // 今の並びは残す（誤って壊れた ZIP を落としただけで作業を失わせない）
      if (isCurrent(token)) setError(e instanceof Error ? e.message : ZIP_LOAD_ERROR);
    } finally {
      if (isCurrent(token)) setLoading(false);
    }
  };

  const clearFeedback = useCallback(() => {
    setError('');
    setStatus('');
    setHighlighted(NONE);
  }, []);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!session) return;
    clearFeedback();
    const move = parseMove(source, target, session.zip.images);
    if ('error' in move) {
      setError(move.error);
      return;
    }
    const next = moveItems(order, move.moved, move.target, side);
    if (next === order) {
      setStatus('すでにその位置にあります');
      return;
    }
    setHistory((prev) => [...prev, next]);
    setHighlighted(new Set(move.moved));
    setScrollRequest((n) => n + 1);
    const sideLabel = side === 'after' ? '後ろ' : '前';
    setStatus(`${source.trim()} を ${target.trim()} の${sideLabel}へ移動しました`);
  };

  const handleCardMove = useCallback(
    (path: string, to: string, toSide: MoveSide) => {
      clearFeedback();
      setHistory((prev) => {
        const current = prev[prev.length - 1];
        const next = moveItems(current, [path], to, toSide);
        return next === current ? prev : [...prev, next];
      });
      setHighlighted(new Set([path]));
    },
    [clearFeedback, setHistory],
  );

  const undo = () => {
    clearFeedback();
    setHistory((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
  };

  // 履歴を消さずに積む（誤って押しても「1つ戻す」で戻れるように）
  const reset = () => {
    clearFeedback();
    setHistory((prev) => [...prev, prev[0]]);
  };

  const handleDownload = async () => {
    if (!session || !plan) return;
    setError('');
    setBuilding(true);
    try {
      downloadBlob(await session.zip.build(order, plan.names), outputZipName(session.fileName));
    } catch {
      setError(BUILD_ERROR);
    } finally {
      setBuilding(false);
    }
  };

  useToolHeader(
    { icon: <Icon name="zip-images" />, title: 'ZIP 画像並び替え', meta: session?.fileName },
    [session],
  );

  const unchanged = !order || isSameOrder(order, history[0]);
  const hasNumbers = session?.zip.images.some((image) => image.number !== null) ?? false;

  return (
    <div className="tool-content">
      <Dropzone
        accept=".zip"
        onFiles={handleFiles}
        icon="zip-images"
        label="ZIP をドラッグ&ドロップ、またはクリックして選択"
        hint="連番の画像（JPEG / PNG / WebP / GIF / BMP）が入った ZIP。最大500MB・1000枚"
        selectedLabel={session?.fileName}
      />

      {loading && <Loading label="ZIP を読み込み中…" />}

      {session && plan ? (
        <>
          <p className="field-note">{contentsSummary(session.zip)}</p>

          <p className="field-note">
            {hasNumbers
              ? '番号は元のファイル名の番号です。100-102 のように複数枚をまとめて動かせます。'
              : 'ファイル名に番号がないため、ドラッグか ←→ で動かしてください'}
          </p>
          {/* 100 枚を超えると縦に長くなるため、操作と結果の表示は常に見える位置に固定する */}
          <div className="zip-controls" ref={controlsRef}>
            <form className="move-form" onSubmit={handleSubmit}>
              <input
                type="text"
                aria-label="動かす画像の番号"
                placeholder="例: 100"
                value={source}
                onChange={(e) => setSource(e.target.value)}
                disabled={!hasNumbers}
              />
              を
              <input
                type="text"
                aria-label="移動先の番号"
                placeholder="例: 119"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                disabled={!hasNumbers}
              />
              の
              <select
                aria-label="前か後ろか"
                value={side}
                onChange={(e) => setSide(e.target.value as MoveSide)}
                disabled={!hasNumbers}
              >
                <option value="after">後ろ</option>
                <option value="before">前</option>
              </select>
              へ
              <button type="submit" className="btn" disabled={!source.trim() || !target.trim()}>
                移動
              </button>
              <span className="move-form-end">
                <span className="segmented" role="group" aria-label="画像の表示サイズ">
                  <span className="move-form-label">表示</span>
                  {THUMB_SIZES.map(({ value, label }) => (
                    <button
                      key={value}
                      type="button"
                      className={`seg${thumbSize === value ? ' is-active' : ''}`}
                      aria-pressed={thumbSize === value}
                      onClick={() => changeThumbSize(value)}
                    >
                      {label}
                    </button>
                  ))}
                </span>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={undo}
                  disabled={history.length <= 1}
                >
                  1つ戻す
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={reset}
                  disabled={unchanged}
                >
                  最初の並びに戻す
                </button>
              </span>
            </form>

            {status && (
              <p className="field-note" role="status">
                {status}
              </p>
            )}
            <ErrorMessage>{error || undefined}</ErrorMessage>
          </div>

          <div ref={gridRef}>
            <ThumbGrid
              images={session.zip.images}
              order={order}
              names={plan.names}
              thumbs={thumbs}
              highlighted={highlighted}
              size={thumbSize}
              onMove={handleCardMove}
            />
          </div>

          <div className="zip-footer">
            {epubOpen && (
              <EpubExport
                session={session}
                order={order}
                title={epubTitle}
                onTitleChange={setEpubTitle}
              />
            )}
            <div className="btn-row">
              <button
                type="button"
                className="btn"
                onClick={handleDownload}
                disabled={unchanged || building}
              >
                ZIP をダウンロード
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                aria-expanded={epubOpen}
                onClick={() => setEpubOpen((open) => !open)}
              >
                {epubOpen ? 'EPUB の設定を閉じる' : 'EPUB をダウンロード'}
              </button>
              {building && <Loading label="ZIP を作成中…" />}
              {plan.renumbered && (
                <span className="field-note">
                  同じ名前の画像があるため、全体を 001 からの連番に振り直します
                </span>
              )}
            </div>
          </div>
        </>
      ) : (
        <ErrorMessage>{error || undefined}</ErrorMessage>
      )}
    </div>
  );
}
