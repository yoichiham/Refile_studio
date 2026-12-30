import { useEffect, useState } from 'react';
import { Dropzone } from '../../lib/components/Dropzone';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { ProgressBar } from '../../lib/components/ProgressBar';
import {
  type BatchItemStatus,
  batchSummaryMessage,
  runBatch,
  uniqueName,
  validateBatchCount,
} from '../../lib/batch';
import { downloadBlob } from '../../lib/download';
import {
  EPUB_BUILD_ERROR,
  type EpubProgress,
  buildEpub,
  progressLabel,
  progressRatio,
} from '../../lib/epub/build';
import { EpubSettings } from '../../lib/epub/EpubSettings';
import { TrimPreview } from '../../lib/epub/TrimPreview';
import { useEpubSettings } from '../../lib/epub/useEpubSettings';
import { partitionFiles, rejectionMessage } from '../../lib/fileIntake';
import { withExtension } from '../../lib/filename';
import { formatBytes } from '../../lib/format';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { listFiles, titleFromZipName, validateZipFile } from '../zip-images/logic';
import { epubSources, openZip } from '../zip-images/zip';

const MAX_VOLUMES = 20;
const BUSY_ERROR = '変換中は ZIP を選び直せません。中止してから選んでください';

const STATUS_LABELS: Record<BatchItemStatus, string> = {
  pending: '待機中',
  running: '変換中…',
  done: '完了',
  error: '失敗',
};

interface Volume {
  id: string;
  /** ZIP のファイル名 */
  name: string;
  file: File;
  title: string;
  status: BatchItemStatus;
  /** 完了時は枚数と容量、失敗時は理由 */
  detail: string;
  /** EPUB に入れなかったファイル */
  skipped: readonly string[];
}

interface Run {
  controller: AbortController;
  /** ページ単位の進み具合の知らせ先。更新が多いため、セッションには値でなく宛先だけを置く */
  listener: { current: ((progress: EpubProgress | null) => void) | null };
}

/** 画像の入った ZIP を、固定レイアウトの EPUB に変換するツール（SPEC §6.9）。 */
export function ZipToEpubTool() {
  // 変換中にツールを離れても続きが見えるよう、状態はセッションに置く
  const [volumes, setVolumes] = useToolState<readonly Volume[]>('zipToEpub.volumes', []);
  const [run, setRun] = useToolState<Run | null>('zipToEpub.run', null);
  const { direction, shifted, trim } = useEpubSettings();
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState<Volume | null>(null);
  const [pages, setPages] = useState<EpubProgress | null>(null);
  const [stopping, setStopping] = useState(run?.controller.signal.aborted ?? false);

  useEffect(() => {
    if (!run) return;
    run.listener.current = setPages;
    return () => {
      run.listener.current = null;
    };
  }, [run]);

  const updateVolume = (id: string, patch: Partial<Volume>) =>
    setVolumes((prev) => prev.map((v) => (v.id === id ? { ...v, ...patch } : v)));

  const handleFiles = (files: File[]) => {
    if (run) {
      setError(BUSY_ERROR);
      return;
    }
    const { valid, rejected } = partitionFiles(files, validateZipFile);
    const countError = validateBatchCount(valid.length, MAX_VOLUMES);
    if (countError) {
      setError(countError);
      return;
    }
    setError(rejectionMessage(rejected));
    if (valid.length === 0) return;
    setVolumes(
      valid.map((file) => ({
        id: crypto.randomUUID(),
        name: file.name,
        file,
        title: titleFromZipName(file.name),
        status: 'pending',
        detail: '',
        skipped: [],
      })),
    );
  };

  const handleConvert = async () => {
    const controller = new AbortController();
    const listener: Run['listener'] = { current: null };
    setError('');
    setPages(null);
    setStopping(false);
    setRun({ controller, listener });
    setVolumes((prev) => prev.map((v) => ({ ...v, status: 'pending', detail: '', skipped: [] })));

    const taken = new Set<string>();
    const convert = async ({ id, name, file, title }: Volume) => {
      try {
        const { sources, others } = await openVolume(file);
        const options = { title: title.trim() || titleFromZipName(name), direction, shifted, trim };
        const epub = await buildEpub(sources, options, (progress) => listener.current?.(progress));
        // できた巻から保存して手放す。まとめて持つと、合計容量によってはメモリが足りなくなるため
        downloadBlob(epub, uniqueName(taken, withExtension(name, 'epub')));
        updateVolume(id, {
          detail: `${sources.length}ページ ・ ${formatBytes(epub.size)}`,
          skipped: others,
        });
      } catch (e) {
        updateVolume(id, { detail: e instanceof Error ? e.message : EPUB_BUILD_ERROR });
        throw e;
      }
    };
    await runBatch(volumes, convert, {
      signal: controller.signal,
      onStatus: (index, status) => {
        if (status === 'running') listener.current?.(null);
        updateVolume(volumes[index].id, { status });
      },
    });
    setRun(null);
  };

  const handleCancel = () => {
    run?.controller.abort();
    setStopping(true);
  };

  useToolHeader(
    {
      icon: <Icon name="zip-to-epub" />,
      title: 'ZIP → EPUB 変換',
      meta:
        volumes.length === 1
          ? volumes[0].name
          : volumes.length > 1
            ? `${volumes.length} 件`
            : undefined,
    },
    [volumes],
  );

  const busy = run !== null;
  const count = (status: BatchItemStatus) => volumes.filter((v) => v.status === status).length;
  const finished = count('done') + count('error');
  const current = volumes.find((v) => v.status === 'running');

  return (
    <div className="tool-content">
      <Dropzone
        accept=".zip"
        multiple
        onFiles={handleFiles}
        icon="zip-to-epub"
        label="ZIP をドラッグ&ドロップ、またはクリックして選択（複数可）"
        hint="漫画などの画像（JPEG / PNG / WebP / GIF / BMP）が入った ZIP。1件500MB・1000枚まで、一度に20件まで"
        selectedLabel={
          volumes.length === 1
            ? volumes[0].name
            : volumes.length > 1
              ? `${volumes.length} ファイル選択中`
              : undefined
        }
      />
      <ErrorMessage>{error || undefined}</ErrorMessage>

      {volumes.length > 0 && (
        <>
          <div className="btn-row">
            <button
              type="button"
              className="btn-delete"
              onClick={() => setVolumes([])}
              disabled={busy}
            >
              <Icon name="trash" size={14} /> 選択したファイルを削除
            </button>
          </div>

          <h3 className="section-label" style={{ marginTop: 22 }}>
            綴じ方向と見開き
          </h3>
          <EpubSettings disabled={busy} />

          <ul className="file-list">
            {volumes.map((volume, index) => (
              <li key={volume.id} className="volume">
                <span className="file-order">{index + 1}.</span>
                <span className="file-name">{volume.name}</span>
                <label className="volume-title">
                  タイトル
                  <input
                    type="text"
                    aria-label={`${volume.name} のタイトル`}
                    placeholder={titleFromZipName(volume.name)}
                    value={volume.title}
                    onChange={(e) => updateVolume(volume.id, { title: e.target.value })}
                    disabled={busy}
                  />
                </label>
                {trim && (
                  <button type="button" onClick={() => setPreviewing(volume)} disabled={busy}>
                    切り取りを確認
                  </button>
                )}
                <span className={`batch-status is-${volume.status}`}>
                  {STATUS_LABELS[volume.status]}
                </span>
                {volume.detail && <span className="volume-detail">{volume.detail}</span>}
                {volume.skipped.length > 0 && (
                  <span className="volume-detail is-warn">
                    EPUB に入れなかったファイルが {volume.skipped.length} 件あります（
                    {listFiles(volume.skipped)}）
                  </span>
                )}
              </li>
            ))}
          </ul>

          {!busy && count('error') > 0 && (
            <ErrorMessage tone="warn">
              {batchSummaryMessage(count('done'), count('error'))}
            </ErrorMessage>
          )}

          <div className="btn-row">
            <button type="button" className="btn" onClick={handleConvert} disabled={busy}>
              EPUB に変換
            </button>
            {busy && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCancel}
                disabled={stopping}
              >
                {stopping ? '中止しています…' : '中止'}
              </button>
            )}
          </div>
          {volumes.length > 1 && (
            <p className="field-note">
              1件できるごとに保存します。ブラウザに複数ファイルの保存を確認されたら、許可してください。
            </p>
          )}

          {current && (
            <ProgressBar
              done={finished + (pages ? progressRatio(pages, trim) : 0)}
              total={volumes.length}
              label={`変換中… ${finished} / ${volumes.length} 件（${current.name}${pages ? ` ・ ${progressLabel(pages)}` : ''}）`}
            />
          )}
        </>
      )}

      {previewing && (
        <TrimPreview
          title={previewing.name}
          load={async () => (await openVolume(previewing.file)).sources}
          onClose={() => setPreviewing(null)}
        />
      )}
    </div>
  );
}

/** ZIP を開き、エクスプローラーと同じ順に並べた画像と、EPUB に入れないファイルを返す。 */
async function openVolume(file: File) {
  const zip = await openZip(file);
  const order = zip.images.map((image) => image.path);
  return { sources: epubSources(zip, order), others: zip.others };
}
