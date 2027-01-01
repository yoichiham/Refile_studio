import { useEffect, useState } from 'react';
import { ImageUploadCard } from '../../lib/components/ImageUploadCard';
import { Loading } from '../../lib/components/Loading';
import { PreviewPane } from '../../lib/components/PreviewPane';
import { SizeCompare } from '../../lib/components/SizeCompare';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { BATCH_BUSY_ERROR, validateBatchCount } from '../../lib/batch';
import { downloadBlob } from '../../lib/download';
import { rejectionMessage, partitionFiles } from '../../lib/fileIntake';
import { withExtension } from '../../lib/filename';
import { formatBytes } from '../../lib/format';
import { useObjectUrl } from '../../lib/useObjectUrl';
import { useBatchRun } from '../../lib/useBatchRun';
import { useLatestRequest } from '../../lib/useLatestRequest';
import { validateImageFile } from '../../lib/validation';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { FormatFields } from './FormatFields';
import { ImageBatch } from './ImageBatch';
import { type ImageConvertResult, type SourceImage, convertImage, loadSourceImage } from './convert';
import {
  type CropRect,
  type OutputFormat,
  FORMATS,
  MAX_IMAGE_BATCH,
  PERCENT_PRESETS,
  YOUTUBE_THUMBNAIL,
  coverCropRect,
  findQualityForMaxSize,
  fitDimension,
  formatFromMime,
  qualityToPercent,
  scaleDimensions,
  validateDimensions,
} from './logic';

/** 設定を変えてから変換を始めるまでの間。スライダーを動かすたびに大きな写真を変換しないため */
const CONVERT_DELAY_MS = 150;

const loadError = (name: string) => `${name} を読み込めませんでした`;

/** リサイズとフォーマット変換を1画面で行う。1枚は詳細設定つき、複数枚は一括変換。 */
export function ImageConvert() {
  const [files, setFiles] = useToolState<File[]>('image.files', []);
  const [widthStr, setWidthStr] = useToolState('image.w', '');
  const [heightStr, setHeightStr] = useToolState('image.h', '');
  const [lock, setLock] = useToolState('image.lock', true);
  const [percent, setPercent] = useToolState<number | null>('image.percent', 100);
  const [format, setFormat] = useToolState<OutputFormat>('image.format', 'png');
  const [quality, setQuality] = useToolState('image.quality', 92);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [output, setOutput] = useState<ImageConvertResult | null>(null);
  const [converting, setConverting] = useState(false);
  // ファイルの受け取りの問題。設定を変えても消さない
  const [intakeError, setIntakeError] = useState('');
  const [error, setError] = useState('');
  const [outUrl, setOutUrl] = useObjectUrl();
  // YouTube サムネイル等のクロップモード。ツール切替後も保持し、戻った際に
  // 元画像が意図せず引き伸ばされる（クロップなしで再エンコードされる）事故を防ぐ
  const [cropRect, setCropRect] = useToolState<CropRect | null>('image.cropRect', null);
  const [ytBusy, setYtBusy] = useState(false);
  const batch = useBatchRun();
  const request = useLatestRequest();

  // 1枚のときだけ詳細設定UI（クロップ・YouTubeプリセット・プレビュー）を使う
  const file = files.length === 1 ? files[0] : null;
  const original = source?.element;

  // ツールを離れて戻ったときは、残しておいたファイルから読み込み直す
  useEffect(() => {
    if (!file || source) return;
    let cancelled = false;
    loadSourceImage(file).then(
      (loaded) => {
        if (!cancelled) setSource(loaded);
      },
      () => {
        if (!cancelled) setIntakeError(loadError(file.name));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [file, source]);

  const resetSingle = () => {
    // 読み込み中の画像が後から反映されないようにする
    request.invalidate();
    setLoading(false);
    setSource(null);
    setCropRect(null);
    setOutput(null);
    setOutUrl(null);
    setError('');
  };

  const handleFiles = async (incoming: File[]) => {
    if (batch.busy) {
      setIntakeError(BATCH_BUSY_ERROR);
      return;
    }
    const { valid, rejected } = partitionFiles(incoming, validateImageFile);
    const countError = validateBatchCount(valid.length, MAX_IMAGE_BATCH);
    const rejection = rejectionMessage(rejected);
    setIntakeError(countError ?? rejection);
    if (countError || valid.length === 0) return;
    if (valid.length > 1) {
      // D&D は既存の選択への追加ではなく置換（同じ設定をファイル群に適用するため）
      resetSingle();
      batch.reset();
      setFiles(valid);
      return;
    }

    const [next] = valid;
    const token = request.begin();
    setLoading(true);
    try {
      const loaded = await loadSourceImage(next);
      // 読み込み中に別の画像が選び直されていたら、この結果は捨てる。
      // 反映すると古い画像の画素が新しいファイル名で出力されてしまう。
      if (!request.isCurrent(token)) return;
      const { naturalWidth, naturalHeight } = loaded.element;
      resetSingle();
      batch.reset();
      setFiles([next]);
      setSource(loaded);
      setWidthStr(String(naturalWidth));
      setHeightStr(String(naturalHeight));
      setPercent(100);
      setFormat(formatFromMime(next.type));
    } catch {
      // 今の画像での作業は残す（誤って壊れた画像を落としただけで失わせない）
      if (!request.isCurrent(token)) return;
      setLoading(false);
      setIntakeError([rejection, loadError(next.name)].filter(Boolean).join('。'));
    }
  };

  // 設定変更のたびに出力（プレビュー＋サイズ）を再計算（単一モードのみ）
  useEffect(() => {
    if (!source) return;
    const width = Number.parseInt(widthStr, 10);
    const height = Number.parseInt(heightStr, 10);
    const discard = () => {
      setConverting(false);
      setOutput(null);
      setOutUrl(null);
    };
    const dimError = validateDimensions(width, height);
    if (dimError) {
      setError(dimError);
      // 寸法エラー中は古い変換結果を破棄する。残したままだと
      // エラー表示中でも「ダウンロード」ボタンが有効なままになってしまう
      discard();
      return;
    }
    setError('');
    setConverting(true);
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const spec = { width, height, format, quality, cropRect: cropRect ?? undefined };
        const result = await convertImage(source, spec);
        if (cancelled) return;
        setOutput(result);
        setOutUrl(result.blob);
        setConverting(false);
      } catch {
        if (cancelled) return;
        setError('画像の変換に失敗しました');
        discard();
      }
    }, CONVERT_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [source, widthStr, heightStr, format, quality, cropRect, setOutUrl]);

  const applyPercent = (p: number) => {
    if (!original) return;
    setCropRect(null);
    setPercent(p);
    const d = scaleDimensions(original.naturalWidth, original.naturalHeight, p);
    setWidthStr(String(d.width));
    setHeightStr(String(d.height));
  };

  const onWidth = (value: string) => {
    setCropRect(null);
    setPercent(null);
    setWidthStr(value);
    const w = Number.parseInt(value, 10);
    if (lock && original && Number.isFinite(w) && w > 0) {
      setHeightStr(String(fitDimension(original.naturalWidth, original.naturalHeight, w, null).height));
    }
  };

  const onHeight = (value: string) => {
    setCropRect(null);
    setPercent(null);
    setHeightStr(value);
    const h = Number.parseInt(value, 10);
    if (lock && original && Number.isFinite(h) && h > 0) {
      setWidthStr(String(fitDimension(original.naturalWidth, original.naturalHeight, null, h).width));
    }
  };

  // YouTube サムネイル（1280×720 中央クロップ・JPEG・2MB 以下）に一括設定
  const applyYoutubeThumbnail = async () => {
    if (!source || ytBusy) return;
    setYtBusy(true);
    try {
      const { width, height, maxBytes } = YOUTUBE_THUMBNAIL;
      const { naturalWidth, naturalHeight } = source.element;
      const rect = coverCropRect(naturalWidth, naturalHeight, width, height);
      // 保存するものと同じ条件（画面に出せる整数の品質、撮影日時つき）で容量を確かめる
      const sizeAt = async (q: number) => {
        const spec = { width, height, format: 'jpeg', quality: qualityToPercent(q), cropRect: rect } as const;
        return (await convertImage(source, spec)).blob.size;
      };
      const best = await findQualityForMaxSize(sizeAt, maxBytes);
      setCropRect(rect);
      setFormat('jpeg');
      setWidthStr(String(width));
      setHeightStr(String(height));
      setPercent(null);
      setQuality(qualityToPercent(best));
      setError('');
    } catch {
      setError('YouTube サムネイルを生成できませんでした');
    } finally {
      setYtBusy(false);
    }
  };

  const download = () => {
    if (file && output) downloadBlob(output.blob, withExtension(file.name, output.ext));
  };

  const clearFiles = () => {
    resetSingle();
    setFiles([]);
    batch.reset();
    setIntakeError('');
  };

  useToolHeader(
    {
      icon: <Icon name="convert" />,
      title: '画像変換',
      meta: files.length === 1 ? files[0].name : files.length > 1 ? `${files.length} 枚` : undefined,
      actions:
        files.length <= 1 ? (
          <button
            type="button"
            className="topbar-btn is-primary"
            onClick={download}
            disabled={!output || converting}
          >
            <Icon name="download" size={15} /> ダウンロード
          </button>
        ) : undefined,
    },
    [files, output, converting],
  );

  return (
    <>
      <ImageUploadCard
        selectedLabel={
          files.length > 1
            ? `${files.length} 枚選択中`
            : file && original
              ? `${file.name} ・ ${original.naturalWidth} × ${original.naturalHeight}px ・ ${formatBytes(file.size)}`
              : file?.name
        }
        onFiles={handleFiles}
        onClear={clearFiles}
        clearDisabled={batch.busy}
      />

      <ErrorMessage>{intakeError || undefined}</ErrorMessage>
      {loading && <Loading label="画像を読み込み中…" />}

      {file && original && (
        <div className="two-col">
          <div>
            <h3 className="section-label">リサイズ</h3>
            <div className="presets">
              {PERCENT_PRESETS.map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`preset${percent === p ? ' is-active' : ''}`}
                  onClick={() => applyPercent(p)}
                >
                  {p}%
                </button>
              ))}
            </div>

            <div className="preset-row">
              <button
                type="button"
                className={`preset preset-wide${cropRect ? ' is-active' : ''}`}
                onClick={applyYoutubeThumbnail}
                disabled={ytBusy}
              >
                {ytBusy ? (
                  '変換中…'
                ) : (
                  <>
                    <Icon name="play" size={14} /> YouTube サムネイル（2MB）
                  </>
                )}
              </button>
            </div>
            <p className="field-note">16:9 以外の画像は中央を基準にクロップされます。</p>

            <div className="row">
              <div className="field">
                <label className="field-label" htmlFor="img-w">
                  幅 (px)
                </label>
                <input id="img-w" type="number" min={1} max={9999} value={widthStr} onChange={(e) => onWidth(e.target.value)} />
              </div>
              <button
                type="button"
                className="preset"
                onClick={() => setLock((v) => !v)}
                title="アスペクト比の固定"
                aria-label={lock ? 'アスペクト比を固定中（クリックで解除）' : 'アスペクト比の固定を解除中（クリックで固定）'}
                aria-pressed={lock}
                style={{ marginBottom: 2 }}
              >
                <Icon name={lock ? 'lock' : 'unlock'} size={16} />
              </button>
              <div className="field">
                <label className="field-label" htmlFor="img-h">
                  高さ (px)
                </label>
                <input id="img-h" type="number" min={1} max={9999} value={heightStr} onChange={(e) => onHeight(e.target.value)} />
              </div>
            </div>

            <button type="button" className="link-button" onClick={() => applyPercent(100)}>
              <Icon name="rotate-left" size={14} /> 元のサイズに戻す
            </button>

            <FormatFields
              formats={FORMATS}
              format={format}
              onFormat={setFormat}
              quality={quality}
              onQuality={setQuality}
            />

            <ErrorMessage>{error || undefined}</ErrorMessage>

            {output && !error && (
              <div aria-busy={converting}>
                <SizeCompare
                  beforeBytes={file.size}
                  afterBytes={output.blob.size}
                  beforeLabel="元のサイズ"
                  afterLabel={`変換後 (${output.mime.slice('image/'.length).toUpperCase()})`}
                  beforeDim={`${original.naturalWidth} × ${original.naturalHeight}px`}
                  afterDim={`${output.width} × ${output.height}px`}
                />
              </div>
            )}
          </div>

          <div aria-busy={converting}>
            <h3 className="section-label">プレビュー</h3>
            <PreviewPane url={outUrl} />
          </div>
        </div>
      )}

      {files.length > 1 && <ImageBatch files={files} batch={batch} />}
    </>
  );
}
