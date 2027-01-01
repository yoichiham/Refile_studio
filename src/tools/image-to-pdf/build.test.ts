import { PDFArray, PDFDocument, PDFRawStream, decodePDFRawStream } from 'pdf-lib';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as image from '../../lib/image';
import { imagesToPdf } from './build';

// jsdom は画像を描けないため、描き直しの部分だけ差し替える
vi.mock('../../lib/image');

const u16 = (n: number) => [n >> 8, n & 255];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** 大きさと向きの情報だけを持つ JPEG。PDF へは中身を変えずに入るため、これで足りる */
function jpeg(width: number, height: number, orientation = 1): number[] {
  const tiff = [...ascii('MM'), 0, 42, 0, 0, 0, 8, ...u16(1), ...u16(0x0112), ...u16(3), 0, 0, 0, 1];
  const exif = [...ascii('Exif'), 0, 0, ...tiff, ...u16(orientation), 0, 0, 0, 0, 0, 0];
  const frame = [8, ...u16(height), ...u16(width), 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1];
  return [
    ...[0xff, 0xd8, 0xff, 0xe1, ...u16(exif.length + 2), ...exif],
    ...[0xff, 0xc0, ...u16(frame.length + 2), ...frame, 0xff, 0xda, 0, 2, 0xff, 0xd9],
  ];
}

/** 1×1 の PNG */
const PNG = Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='),
  (c) => c.charCodeAt(0),
);

const file = (name: string, type: string, bytes: number[]) =>
  new File([new Uint8Array(bytes)], name, { type });

/** 作られた PDF の各ページの向きと、画像を置く位置の指定（6つの数字）を読む */
async function readPages(blob: Blob) {
  const doc = await PDFDocument.load(await blob.arrayBuffer());
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    const contents = page.node.Contents();
    const streams = contents instanceof PDFArray ? contents.asArray().map((ref) => doc.context.lookup(ref)) : [contents];
    const text = streams
      .map((s) => new TextDecoder().decode(decodePDFRawStream(s as PDFRawStream).decode()))
      .join('\n');
    const matrices = [...text.matchAll(/([-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+ [-\d.]+) cm/g)];
    return { isPortrait: height > width, matrix: matrices.at(-1)![1].split(' ').map(Number) };
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  const canvas = {} as HTMLCanvasElement;
  const element = { naturalWidth: 1, naturalHeight: 1 } as HTMLImageElement;
  vi.mocked(image.loadImageElement).mockResolvedValue(element);
  vi.mocked(image.drawToCanvas).mockReturnValue(canvas);
  vi.mocked(image.canvasToBlob).mockResolvedValue(new Blob([new Uint8Array(PNG)]));
});

describe('imagesToPdf', () => {
  it('縦に持って撮ったスマホの写真は、縦のページに起こして入れる', async () => {
    const [page] = await readPages(await imagesToPdf([file('a.jpg', 'image/jpeg', jpeg(400, 300, 6))]));
    expect(page.isPortrait).toBe(true);
    const [a, b, c, d] = page.matrix;
    expect([a, d]).toEqual([0, 0]);
    expect(b).toBeLessThan(0);
    expect(c).toBeGreaterThan(0);
    // 元の比率（4:3）のまま
    expect(-b / c).toBeCloseTo(4 / 3, 3);
    expect(image.drawToCanvas).not.toHaveBeenCalled();
  });

  it('横の写真は横のページに入れる', async () => {
    const [page] = await readPages(await imagesToPdf([file('a.jpg', 'image/jpeg', jpeg(400, 300))]));
    expect(page.isPortrait).toBe(false);
    expect(page.matrix[1]).toBe(0);
  });

  it('拡張子と中身の形式が違っていても入れられる', async () => {
    const blob = await imagesToPdf([
      file('png-inside.jpg', 'image/jpeg', PNG),
      file('jpeg-inside.png', 'image/png', jpeg(30, 40)),
    ]);
    expect(await readPages(blob)).toHaveLength(2);
    expect(image.drawToCanvas).not.toHaveBeenCalled();
  });

  it('PDF に直接入れられない形式は、描き直して入れる', async () => {
    const webp = file('a.webp', 'image/webp', ascii('RIFF0000WEBP'));
    expect(await readPages(await imagesToPdf([webp]))).toHaveLength(1);
    expect(image.loadImageElement).toHaveBeenCalledWith(webp);
  });

  it('使えない画像があれば、どのファイルかを示して止める', async () => {
    vi.mocked(image.loadImageElement).mockRejectedValue(new Error('画像を読み込めませんでした'));
    const files = [file('ok.jpg', 'image/jpeg', jpeg(30, 40)), file('broken.jpg', 'image/jpeg', [1, 2, 3])];
    await expect(imagesToPdf(files)).rejects.toThrow('broken.jpg を PDF に入れられませんでした');
  });
});
