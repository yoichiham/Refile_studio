import { useToolState } from '../../app/session';
import type { ReadingDirection } from './logic';

/** EPUB の設定。「ZIP → EPUB 変換」と「ZIP 画像並び替え」で同じ値を使う。 */
export function useEpubSettings() {
  const [direction, setDirection] = useToolState<ReadingDirection>('epub.direction', 'rtl');
  const [shifted, setShifted] = useToolState('epub.shifted', false);
  const [trim, setTrim] = useToolState('epub.trim', false);
  return { direction, setDirection, shifted, setShifted, trim, setTrim };
}
