import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasToBlob, drawToCanvas, loadImageElement } from '../image';
import { inspectImage, prepareImage, sniffImageType } from './image';

// jsdom は画像を読み込めないため、読み込みと変換だけ差し替える
vi.mock('../image', () => ({
  loadImageElement: vi.fn(),
  drawToCanvas: vi.fn(() => 'canvas'),
  canvasToBlob: vi.fn(),
}));

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2, 3];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1];
const GIF = [...new TextEncoder().encode('GIF89a'), 1];
const WEBP = [...new TextEncoder().encode('RIFF0000WEBP')];
const BMP = [...new TextEncoder().encode('BM'), 1, 2, 3, 4];

const blob = (bytes: number[]) => new Blob([new Uint8Array(bytes)]);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(loadImageElement).mockResolvedValue({
    naturalWidth: 1000,
    naturalHeight: 1500,
  } as HTMLImageElement);
  vi.mocked(canvasToBlob).mockResolvedValue(blob([...JPEG, 9]));
});

describe('sniffImageType', () => {
  it('先頭のバイトで形式を見分ける', () => {
    const sniff = (bytes: number[]) => sniffImageType(new Uint8Array(bytes));
    expect(sniff(JPEG)).toBe('jpeg');
    expect(sniff(PNG)).toBe('png');
    expect(sniff(GIF)).toBe('gif');
    expect(sniff(WEBP)).toBeNull();
    expect(sniff(BMP)).toBeNull();
    expect(sniff([])).toBeNull();
    expect(sniff([0xff, 0xd8])).toBeNull();
  });
});

describe('prepareImage', () => {
  it.each([
    ['jpeg', JPEG],
    ['png', PNG],
    ['gif', GIF],
  ])('%s はバイト列を変えない', async (type, bytes) => {
    const result = await prepareImage(blob(bytes));
    expect(result).toEqual({ width: 1000, height: 1500, type, bytes: new Uint8Array(bytes) });
    expect(canvasToBlob).not.toHaveBeenCalled();
  });

  it.each([
    ['WebP', WEBP],
    ['BMP', BMP],
  ])('%s は白背景の JPEG に変換する', async (_, bytes) => {
    const result = await prepareImage(blob(bytes));
    expect(drawToCanvas).toHaveBeenCalledWith(expect.anything(), 1000, 1500, '#ffffff');
    expect(canvasToBlob).toHaveBeenCalledWith('canvas', 'image/jpeg', 0.92);
    expect(result).toEqual({
      width: 1000,
      height: 1500,
      type: 'jpeg',
      bytes: new Uint8Array([...JPEG, 9]),
    });
  });

  const trim = { left: 100, top: 200, right: 50, bottom: 80 };
  const area = { sx: 100, sy: 200, sw: 850, sh: 1220 };

  it('余白を切った JPEG は JPEG で保存する', async () => {
    const result = await prepareImage(blob(JPEG), trim);
    expect(drawToCanvas).toHaveBeenCalledWith(expect.anything(), 850, 1220, '#ffffff', area);
    expect(canvasToBlob).toHaveBeenCalledWith('canvas', 'image/jpeg', 0.92);
    expect(result).toMatchObject({ width: 850, height: 1220, type: 'jpeg' });
  });

  it.each([
    ['png', PNG],
    ['gif', GIF],
  ])('余白を切った %s は、劣化のない PNG で保存する', async (_, bytes) => {
    vi.mocked(canvasToBlob).mockResolvedValue(blob([...PNG, 9]));
    const result = await prepareImage(blob(bytes), trim);
    expect(drawToCanvas).toHaveBeenCalledWith(expect.anything(), 850, 1220, undefined, area);
    expect(canvasToBlob).toHaveBeenCalledWith('canvas', 'image/png', 0.92);
    expect(result).toMatchObject({ width: 850, height: 1220, type: 'png' });
  });

  it('WebP は変換と切り抜きを1回で行う', async () => {
    await prepareImage(blob(WEBP), trim);
    expect(canvasToBlob).toHaveBeenCalledTimes(1);
    expect(drawToCanvas).toHaveBeenCalledWith(expect.anything(), 850, 1220, '#ffffff', area);
  });

  it('読めない画像では失敗する', async () => {
    vi.mocked(loadImageElement).mockRejectedValue(new Error('画像を読み込めませんでした'));
    await expect(prepareImage(blob(JPEG))).rejects.toThrow('画像を読み込めませんでした');
  });
});

describe('inspectImage', () => {
  it('縮小した画像で余白を調べ、元の寸法での切る量を返す', async () => {
    // 1000×1500 を長辺 1000 に縮小した 667×1000。外側 100px が白、内側が黒
    const [w, h] = [667, 1000];
    const data = new Uint8ClampedArray(w * h * 4).fill(255);
    for (let y = 100; y < h - 100; y++)
      for (let x = 100; x < w - 100; x++) data.fill(0, (y * w + x) * 4, (y * w + x) * 4 + 3);
    vi.mocked(drawToCanvas).mockReturnValue({
      getContext: () => ({ getImageData: () => ({ data }) }),
    } as unknown as HTMLCanvasElement);

    const result = await inspectImage(blob(JPEG));
    expect(drawToCanvas).toHaveBeenCalledWith(expect.anything(), w, h, '#ffffff');
    // 余裕は 1500 の 0.5% = 8px、縦横とも 100px → 150px、左右は 15% の 150px まで
    expect(result).toEqual({
      width: 1000,
      height: 1500,
      margins: { left: 142, top: 142, right: 142, bottom: 142 },
    });
  });
});
