import { type FormEvent, type ReactNode, useState } from 'react';
import type { MoveSide } from './logic';

interface MoveFormProps {
  /** 動かすものの呼び名（例: 画像） */
  noun: string;
  /** 番号の後ろに付ける単位（例: ページ）。付けないときは省く */
  unit?: string;
  /** 動かすものと移動先の入力例 */
  examples: [source: string, target: string];
  disabled?: boolean;
  onMove: (source: string, target: string, side: MoveSide) => void;
  /** 右端に並べる操作（表示サイズ、1つ戻すなど） */
  children?: ReactNode;
}

/** 「100 を 119 の後ろへ移動」と、番号で動かす入力欄。 */
export function MoveForm({
  noun,
  unit = '',
  examples,
  disabled = false,
  onMove,
  children,
}: MoveFormProps) {
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [side, setSide] = useState<MoveSide>('after');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onMove(source.trim(), target.trim(), side);
  };

  return (
    <form className="move-form" onSubmit={handleSubmit}>
      <input
        type="text"
        aria-label={`動かす${noun}の番号`}
        placeholder={`例: ${examples[0]}`}
        value={source}
        onChange={(e) => setSource(e.target.value)}
        disabled={disabled}
      />
      {unit}を
      <input
        type="text"
        aria-label="移動先の番号"
        placeholder={`例: ${examples[1]}`}
        value={target}
        onChange={(e) => setTarget(e.target.value)}
        disabled={disabled}
      />
      {unit}の
      <select
        aria-label="前か後ろか"
        value={side}
        onChange={(e) => setSide(e.target.value as MoveSide)}
        disabled={disabled}
      >
        <option value="after">後ろ</option>
        <option value="before">前</option>
      </select>
      へ
      <button type="submit" className="btn" disabled={!source.trim() || !target.trim()}>
        移動
      </button>
      <span className="move-form-end">{children}</span>
    </form>
  );
}
