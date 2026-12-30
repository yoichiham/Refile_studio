import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canvasToBlob, drawToCanvas, loadImageElement } from '../image';
import { prepareImage, sniffImageType } from './image';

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

  it('読めない画像では失敗する', async () => {
    vi.mocked(loadImageElement).mockRejectedValue(new Error('画像を読み込めませんでした'));
    await expect(prepareImage(blob(JPEG))).rejects.toThrow('画像を読み込めませんでした');
  });
});
