import { useId } from 'react';
import { PHOTO_INFO_NOTE } from '../../lib/photo/exif';

interface FormatFieldsProps<T extends string> {
  formats: readonly { value: T; label: string }[];
  format: T;
  onFormat: (format: T) => void;
  /** 1〜100 */
  quality: number;
  onQuality: (quality: number) => void;
}

/** 書き出す形式と品質を選ぶ欄（1枚のときと、まとめて変換するときで共用）。 */
export function FormatFields<T extends string>({
  formats,
  format,
  onFormat,
  quality,
  onQuality,
}: FormatFieldsProps<T>) {
  const qualityId = useId();
  return (
    <>
      <h3 className="section-label" style={{ marginTop: 22 }}>
        フォーマット
      </h3>
      <div className="segmented">
        {formats.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className={`seg${format === value ? ' is-active' : ''}`}
            onClick={() => onFormat(value)}
          >
            {label}
          </button>
        ))}
      </div>

      {format === 'same' && (
        <p className="field-note">それぞれ元の形式で保存します（GIF と BMP は PNG になります）。</p>
      )}
      {format === 'png' ? (
        <p className="field-note">PNG は可逆（ロスレス）形式のため、品質の指定はありません。</p>
      ) : (
        <div className="field" style={{ maxWidth: 360 }}>
          <div className="slider-row">
            <label className="field-label" style={{ margin: 0 }} htmlFor={qualityId}>
              {format === 'same' ? '品質（JPEG と WebP）' : '品質'}
            </label>
            <span className="slider-value">{quality}%</span>
          </div>
          <input
            id={qualityId}
            type="range"
            min={1}
            max={100}
            value={quality}
            onChange={(e) => onQuality(Number(e.target.value))}
          />
          <div className="slider-scale">
            <span>低品質（小さいサイズ）</span>
            <span>高品質（大きいサイズ）</span>
          </div>
        </div>
      )}
      <p className="field-note">{PHOTO_INFO_NOTE}</p>
    </>
  );
}
