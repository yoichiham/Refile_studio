import type { ReadingDirection } from './logic';
import { useEpubSettings } from './useEpubSettings';

const DIRECTIONS: readonly { value: ReadingDirection; label: string }[] = [
  { value: 'rtl', label: '右開き' },
  { value: 'ltr', label: '左開き' },
];

/** 綴じ方向などの設定欄（両方の画面で使う）。 */
export function EpubSettings({ disabled }: { disabled: boolean }) {
  const { direction, setDirection, shifted, setShifted, trim, setTrim } = useEpubSettings();
  return (
    <div className="epub-settings">
      <div className="segmented" role="group" aria-label="綴じ方向">
        {DIRECTIONS.map(({ value, label }) => (
          <button
            key={value}
            type="button"
            className={`seg${direction === value ? ' is-active' : ''}`}
            aria-pressed={direction === value}
            onClick={() => setDirection(value)}
            disabled={disabled}
          >
            {label}
          </button>
        ))}
      </div>
      <label className="check" title="見開きの絵が左右で合わないときにオンにします">
        <input
          type="checkbox"
          checked={shifted}
          onChange={(e) => setShifted(e.target.checked)}
          disabled={disabled}
        />
        見開きの組み合わせを1ページずらす
      </label>
      <label className="check" title="ページの周りの白や黒の余白を自動で切ります。表紙は切りません">
        <input
          type="checkbox"
          checked={trim}
          onChange={(e) => setTrim(e.target.checked)}
          disabled={disabled}
        />
        余白を切り落とす
      </label>
    </div>
  );
}
