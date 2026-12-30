import { drawToCanvas, loadImageElement } from '../../lib/image';
import { batchTargetSize } from '../image/logic';

/** 表示枠（130px）の 2 倍。高解像度の画面でもぼやけない大きさ。 */
const THUMBNAIL_EDGE = 260;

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
