import { describe, expect, it, vi } from 'vitest';
import * as image from '../../lib/image';
import { readPhotoInfo, withTakenAt } from '../../lib/photo/exif';
import { convertImage, loadSourceImage } from './convert';

vi.mock('../../lib/image');

const TAKEN_AT = '2024:08:15 10:20:30';
const plain = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xda, 0, 2])], { type: 'image/jpeg' });
const element = { naturalWidth: 40, naturalHeight: 30 } as HTMLImageElement;

describe('画像の変換', () => {
  it('撮影日時を読み取り、変換後の画像に入れる', async () => {
    vi.mocked(image.loadImageElement).mockResolvedValue(element);
    vi.mocked(image.canvasToBlob).mockResolvedValue(plain);
    const photo = new File([await withTakenAt(plain, TAKEN_AT)], 'a.jpg', { type: 'image/jpeg' });

    const source = await loadSourceImage(photo);
    expect(source).toEqual({ element, takenAt: TAKEN_AT });
    const { blob, ext } = await convertImage(source, { width: 20, height: 15, format: 'jpeg', quality: 80 });
    expect(ext).toBe('jpg');
    expect(readPhotoInfo(new Uint8Array(await blob.arrayBuffer())).takenAt).toBe(TAKEN_AT);
    expect(image.canvasToBlob).toHaveBeenCalledWith(undefined, 'image/jpeg', 0.8);
  });
});
