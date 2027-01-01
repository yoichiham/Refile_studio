import { afterEach, describe, expect, it, vi } from 'vitest';
import * as image from '../../lib/image';
import { readPhotoInfo } from '../../lib/photo/exif';
import { convertHeic } from './convert';
import * as decoder from './decode';

vi.mock('./decode');

// 撮影日時（2024:08:15 10:20:30）を持つ JPEG の中身。読み取りは形式を中身で見分けるため、HEIC の代わりに使える
const withDate = Uint8Array.from(
  (
    'ffd8ffe10054457869660000' +
    '4d4d002a00000008000187690004000000010000001a00000000' +
    '000290000007000000043032333290030002000000140000003800000000' +
    '323032343a30383a31352031303a32303a333000ffda'
  ).match(/../g)!,
  (pair) => Number.parseInt(pair, 16),
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('convertHeic', () => {
  it('撮影日時を引き継ぎ、使い終わった画像を手放す', async () => {
    const bitmap = { width: 4, height: 3, close: vi.fn() } as unknown as ImageBitmap;
    vi.mocked(decoder.decodeHeic).mockResolvedValue(bitmap);
    const canvas = { width: 4, height: 3 } as HTMLCanvasElement;
    vi.spyOn(image, 'drawToCanvas').mockReturnValue(canvas);
    const encoded = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])], { type: 'image/jpeg' });
    const encode = vi.spyOn(image, 'canvasToBlob').mockResolvedValue(encoded);

    const file = new File([withDate], 'IMG_0001.heic');
    const signal = new AbortController().signal;
    const { blob, ext } = await convertHeic(file, 'jpeg', 0.92, signal);

    expect(ext).toBe('jpg');
    expect(readPhotoInfo(new Uint8Array(await blob.arrayBuffer())).takenAt).toBe('2024:08:15 10:20:30');
    expect(decoder.decodeHeic).toHaveBeenCalledWith(file, signal);
    expect(encode).toHaveBeenCalledWith(canvas, 'image/jpeg', 0.92);
    expect(bitmap.close).toHaveBeenCalled();
  });
});
