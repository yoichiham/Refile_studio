/** 縮小画像の表示サイズ。実際の大きさは styles.css の .thumb-grid.is-* で決める。 */
export type ThumbSize = 'small' | 'medium' | 'large';

const SIZES: readonly { value: ThumbSize; label: string }[] = [
  { value: 'small', label: '小' },
  { value: 'medium', label: '中' },
  { value: 'large', label: '大' },
];

interface ThumbSizeSwitchProps {
  /** 読み上げ用の名前（例: 画像の表示サイズ） */
  label: string;
  size: ThumbSize;
  onChange: (size: ThumbSize) => void;
}

/** 縮小画像の表示サイズを選ぶボタン。 */
export function ThumbSizeSwitch({ label, size, onChange }: ThumbSizeSwitchProps) {
  return (
    <span className="segmented" role="group" aria-label={label}>
      <span className="move-form-label">表示</span>
      {SIZES.map(({ value, label: name }) => (
        <button
          key={value}
          type="button"
          className={`seg${size === value ? ' is-active' : ''}`}
          aria-pressed={size === value}
          onClick={() => onChange(value)}
        >
          {name}
        </button>
      ))}
    </span>
  );
}
