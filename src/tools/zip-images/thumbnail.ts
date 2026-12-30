import { drawToCanvas, loadImageElement } from '../../lib/image';
import { batchTargetSize } from '../image/logic';

/**
 * 「大」の表示枠（320px、styles.css の .thumb-grid.is-large）の 2 倍。高解像度の画面でもぼやけない。
 * 表示サイズを切り替えるたびに作り直さなくて済むよう、常にこの大きさで作る。
 */
const THUMBNAIL_EDGE = 640;

/**
 * 画像 1 枚を縮小した JPEG の data URL を作る。
 * 原寸のまま 100 枚以上を並べるとメモリを圧迫するため、一覧には必ずこれを使う。
 */
export async function createThumbnail(image: Blob): Promise<string> {
  const img = await loadImageElement(image);
  const { width, height } = batchTargetSize(img.naturalWidth, img.naturalHeight, {
    kind: 'longEdge',
    px: THUMBNAIL_EDGE,
  });
  return drawToCanvas(img, width, height, '#ffffff').toDataURL('image/jpeg', 0.7);
}
