import { useState } from 'react';
import { BatchPanel } from '../../lib/components/BatchPanel';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { uniqueName } from '../../lib/batch';
import { timestampFileName, withExtension } from '../../lib/filename';
import type { UseBatchRun } from '../../lib/useBatchRun';
import { useToolState } from '../../app/session';
import { FormatFields } from './FormatFields';
import { convertImage, loadSourceImage } from './convert';
import {
  type BatchFormat,
  type BatchResizeSpec,
  FORMATS,
  LONG_EDGE_ERROR,
  PERCENT_PRESETS,
  batchTargetSize,
  parseLongEdge,
  resolveFormat,
} from './logic';

const BATCH_FORMATS: readonly { value: BatchFormat; label: string }[] = [
  { value: 'same', label: '元と同じ' },
  ...FORMATS,
];

interface ImageBatchProps {
  files: readonly File[];
  batch: UseBatchRun;
}

/** 複数枚をまとめて変換する画面。縦横比の違う画像に、同じように使える指定だけを並べる。 */
export function ImageBatch({ files, batch }: ImageBatchProps) {
  const [resizeMode, setResizeMode] = useToolState<BatchResizeSpec['kind']>(
    'image.batchResizeMode',
    'percent',
  );
  const [percent, setPercent] = useToolState<number>('image.batchPercent', 100);
  const [longEdge, setLongEdge] = useToolState('image.longEdge', '1600');
  const [format, setFormat] = useToolState<BatchFormat>('image.batchFormat', 'same');
  const [quality, setQuality] = useToolState('image.quality', 92);
  const [error, setError] = useState('');

  const changeResizeMode = (mode: BatchResizeSpec['kind']) => {
    setResizeMode(mode);
    setError('');
  };

  const changeLongEdge = (value: string) => {
    setLongEdge(value);
    setError('');
  };

  const handleConvert = async () => {
    const px = parseLongEdge(longEdge);
    if (resizeMode === 'longEdge' && px === null) {
      setError(LONG_EDGE_ERROR);
      return;
    }
    const size: BatchResizeSpec =
      resizeMode === 'longEdge' ? { kind: 'longEdge', px: px! } : { kind: 'percent', percent };
    const taken = new Set<string>();
    await batch.run(
      files,
      async (file) => {
        const source = await loadSourceImage(file);
        const { element } = source;
        try {
          const { blob, ext } = await convertImage(source, {
            ...batchTargetSize(element.naturalWidth, element.naturalHeight, size),
            format: resolveFormat(format, file.type),
            quality,
          });
          return { name: uniqueName(taken, withExtension(file.name, ext)), blob };
        } finally {
          // 早期解放（多数の画像を逐次処理する間、参照が積み上がらないように）
          element.src = '';
        }
      },
      { zipName: timestampFileName('zip') },
    );
  };

  return (
    <>
      <h3 className="section-label" style={{ marginTop: 24 }}>
        リサイズ（一括）
      </h3>
      <div className="segmented">
        <button
          type="button"
          className={`seg${resizeMode === 'percent' ? ' is-active' : ''}`}
          onClick={() => changeResizeMode('percent')}
        >
          パーセント指定
        </button>
        <button
          type="button"
          className={`seg${resizeMode === 'longEdge' ? ' is-active' : ''}`}
          onClick={() => changeResizeMode('longEdge')}
        >
          長辺を指定
        </button>
      </div>

      {resizeMode === 'percent' ? (
        <div className="presets">
          {PERCENT_PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              className={`preset${percent === p ? ' is-active' : ''}`}
              onClick={() => setPercent(p)}
            >
              {p}%
            </button>
          ))}
        </div>
      ) : (
        <div className="field" style={{ maxWidth: 200 }}>
          <label className="field-label" htmlFor="batch-long-edge">
            長辺 (px)
          </label>
          <input
            id="batch-long-edge"
            type="number"
            min={1}
            max={9999}
            value={longEdge}
            onChange={(e) => changeLongEdge(e.target.value)}
          />
        </div>
      )}
      <p className="field-note">
        複数ファイルへの一括適用のため、縦横比を保つ指定のみ選べます（幅・高さの個別指定や
        YouTube サムネイルは、画像ごとに縦横比が異なると歪んでしまうため使えません）。元の長辺より大きい値を指定しても拡大はしません。
      </p>

      <FormatFields
        formats={BATCH_FORMATS}
        format={format}
        onFormat={setFormat}
        quality={quality}
        onQuality={setQuality}
      />

      <ErrorMessage>{error || undefined}</ErrorMessage>
      <BatchPanel files={files} batch={batch} onConvert={handleConvert} />
    </>
  );
}
