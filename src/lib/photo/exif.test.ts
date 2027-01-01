import { describe, expect, it } from 'vitest';
import { readPhotoInfo, withTakenAt } from './exif';
import { ascii, heic, u16, u32 } from './testHeif';

const TAKEN_AT = '2024:08:15 10:20:30';
const NONE = { orientation: 1, takenAt: null };

/** 向き・撮影日時・位置情報を持つ Exif の中身（TIFF）。スマホの写真と同じ構成。 */
function tiff({ orientation = 6, takenAt = TAKEN_AT, little = false } = {}): number[] {
  const order = (bytes: number[]) => (little ? [...bytes].reverse() : bytes);
  const s = (n: number) => order(u16(n));
  const l = (n: number) => order(u32(n));
  const entry = (tag: number, type: number, count: number, value: number[]) => [
    ...s(tag),
    ...s(type),
    ...l(count),
    ...value,
  ];
  const exifAt = 8 + 2 + 12 * 3 + 4;
  const dateAt = exifAt + 2 + 12 + 4;
  const gpsAt = dateAt + 20;
  return [
    ...ascii(little ? 'II' : 'MM'),
    ...s(42),
    ...l(8),
    ...s(3),
    ...entry(0x0112, 3, 1, [...s(orientation), 0, 0]),
    ...entry(0x8769, 4, 1, l(exifAt)),
    ...entry(0x8825, 4, 1, l(gpsAt)),
    ...l(0),
    ...s(1),
    ...entry(0x9003, 2, 20, l(dateAt)),
    ...l(0),
    ...ascii(takenAt),
    0,
    ...s(1),
    ...entry(0x0001, 2, 2, [...ascii('N'), 0, 0, 0]),
    ...l(0),
  ];
}

const segment = (marker: number, body: number[]) => [0xff, marker, ...u16(body.length + 2), ...body];
const JFIF = segment(0xe0, [...ascii('JFIF'), 0, 1, 2, 0, 0, 1, 0, 1, 0, 0]);
const JPEG_REST = [...segment(0xdb, [0, 1, 2, 3]), ...segment(0xda, [1, 2]), 9, 9, 0xff, 0xd9];
const jpeg = (...segments: number[][]) =>
  new Uint8Array([0xff, 0xd8, ...segments.flat(), ...JPEG_REST]);
const exifSegment = (body: number[]) => segment(0xe1, [...ascii('Exif'), 0, 0, ...body]);

const pngChunk = (type: string, body: number[]) => [
  ...u32(body.length),
  ...ascii(type),
  ...body,
  0,
  0,
  0,
  0,
];
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...pngChunk('IHDR', Array(13).fill(1))];
const PNG_REST = [...pngChunk('IDAT', [1, 2, 3]), ...pngChunk('IEND', [])];

const le32 = (n: number) => [...u32(n)].reverse();
const riffChunk = (type: string, body: number[]) => [
  ...ascii(type),
  ...le32(body.length),
  ...body,
  ...(body.length % 2 ? [0] : []),
];
const webp = (...chunks: number[][]) => {
  const body = [...ascii('WEBP'), ...chunks.flat()];
  return new Uint8Array([...ascii('RIFF'), ...le32(body.length), ...body]);
};
/** 300×200 の非可逆の WebP（先頭の見出しだけ本物） */
const VP8 = riffChunk('VP8 ', [0x10, 0, 0, 0x9d, 0x01, 0x2a, 0x2c, 0x01, 0xc8, 0x00, 7, 7, 7]);

describe('readPhotoInfo', () => {
  it('JPEG から、表示の向きと撮影日時を読む', () => {
    expect(readPhotoInfo(jpeg(exifSegment(tiff())))).toEqual({ orientation: 6, takenAt: TAKEN_AT });
  });

  it('並び順（エンディアン）が逆の写真も、ほかの情報が前にある写真も読める', () => {
    const photo = jpeg(JFIF, exifSegment(tiff({ orientation: 8, little: true })));
    expect(readPhotoInfo(photo)).toEqual({ orientation: 8, takenAt: TAKEN_AT });
  });

  it('PNG と WebP からも読める', () => {
    const png = new Uint8Array([...PNG_HEAD, ...pngChunk('eXIf', tiff()), ...PNG_REST]);
    expect(readPhotoInfo(png).takenAt).toBe(TAKEN_AT);
    expect(readPhotoInfo(webp(VP8, riffChunk('EXIF', tiff()))).takenAt).toBe(TAKEN_AT);
    const prefixed = riffChunk('EXIF', [...ascii('Exif'), 0, 0, ...tiff()]);
    expect(readPhotoInfo(webp(VP8, prefixed)).takenAt).toBe(TAKEN_AT);
  });

  it('HEIC からも読める（Exif の前に見出しがある形・ない形・別の置き場所）', () => {
    const iphone = [...u32(6), ...ascii('Exif'), 0, 0, ...tiff()];
    expect(readPhotoInfo(heic(iphone)).takenAt).toBe(TAKEN_AT);
    expect(readPhotoInfo(heic([...u32(0), ...tiff()])).takenAt).toBe(TAKEN_AT);
    expect(readPhotoInfo(heic(iphone, { inIdat: true })).takenAt).toBe(TAKEN_AT);
  });

  it('情報がない・途中で切れている・画像でないときは「なし」として扱う', () => {
    expect(readPhotoInfo(jpeg(JFIF))).toEqual(NONE);
    expect(readPhotoInfo(new Uint8Array(ascii('こんにちは')))).toEqual(NONE);
    expect(readPhotoInfo(new Uint8Array())).toEqual(NONE);
    const whole = jpeg(exifSegment(tiff()));
    for (let length = 0; length < whole.length; length += 1) {
      expect(() => readPhotoInfo(whole.subarray(0, length))).not.toThrow();
    }
    const file = heic([...u32(6), ...ascii('Exif'), 0, 0, ...tiff()]);
    for (let length = 0; length < file.length; length += 1) {
      expect(() => readPhotoInfo(file.subarray(0, length))).not.toThrow();
    }
  });

  it('ありえない向きや、空の日時は使わない', () => {
    expect(readPhotoInfo(jpeg(exifSegment(tiff({ orientation: 0 })))).orientation).toBe(1);
    expect(readPhotoInfo(jpeg(exifSegment(tiff({ orientation: 9 })))).orientation).toBe(1);
    const blank = tiff({ takenAt: '    :  :     :  :  ' });
    expect(readPhotoInfo(jpeg(exifSegment(blank))).takenAt).toBeNull();
    const zero = tiff({ takenAt: '0000:00:00 00:00:00' });
    expect(readPhotoInfo(jpeg(exifSegment(zero))).takenAt).toBeNull();
  });
});

describe('withTakenAt', () => {
  const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
  // 基準値は Python の struct / zlib で仕様どおりに組み立てたもの
  const DATE_TIFF =
    '4d4d002a00000008' +
    '000187690004000000010000001a00000000' +
    '000290000007000000043032333290030002000000140000003800000000' +
    '323032343a30383a31352031303a32303a333000';
  const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

  it('撮影日時がなければ、画像をそのまま返す', async () => {
    const blob = new Blob([jpeg(JFIF)], { type: 'image/jpeg' });
    expect(await withTakenAt(blob, null)).toBe(blob);
  });

  it('JPEG に撮影日時だけを入れる（画像の中身は変えない）', async () => {
    const source = jpeg(JFIF);
    const out = await withTakenAt(new Blob([source], { type: 'image/jpeg' }), TAKEN_AT);
    expect(out.type).toBe('image/jpeg');
    const bytes = await bytesOf(out);
    expect(readPhotoInfo(bytes)).toEqual({ orientation: 1, takenAt: TAKEN_AT });
    expect(hex(bytes)).toBe(
      hex(source.subarray(0, 2 + JFIF.length)) +
        'ffe10054' +
        '457869660000' +
        DATE_TIFF +
        hex(source.subarray(2 + JFIF.length)),
    );
  });

  it('PNG に入れる（チャンクの検査値も正しい）', async () => {
    const source = new Uint8Array([...PNG_HEAD, ...PNG_REST]);
    const bytes = await bytesOf(await withTakenAt(new Blob([source], { type: 'image/png' }), TAKEN_AT));
    expect(readPhotoInfo(bytes).takenAt).toBe(TAKEN_AT);
    const added = hex(bytes.subarray(PNG_HEAD.length, bytes.length - PNG_REST.length));
    expect(added).toBe(`0000004c65584966${DATE_TIFF}1b49125f`);
    expect(hex(bytes.subarray(bytes.length - PNG_REST.length))).toBe(hex(new Uint8Array(PNG_REST)));
  });

  it('WebP に入れる（付加情報を持てる形に直し、大きさを書く）', async () => {
    const source = webp(VP8);
    const bytes = await bytesOf(await withTakenAt(new Blob([source], { type: 'image/webp' }), TAKEN_AT));
    expect(readPhotoInfo(bytes).takenAt).toBe(TAKEN_AT);
    const head = riffChunk('VP8X', [0x08, 0, 0, 0, 0x2b, 0x01, 0, 0xc7, 0, 0]);
    const text = hex(bytes);
    expect(text.slice(24)).toBe(
      hex(new Uint8Array([...head, ...VP8])) + `455849464c000000${DATE_TIFF}`,
    );
    // RIFF の見出しに書く長さは、全体から 8 バイト引いたもの
    expect([...bytes.subarray(4, 8)]).toEqual(le32(bytes.length - 8));
  });

  it('透過を持つ WebP は、透過の印を残す', async () => {
    const extended = riffChunk('VP8X', [0x10, 0, 0, 0, 0x2b, 0x01, 0, 0xc7, 0, 0]);
    const alpha = webp(extended, riffChunk('ALPH', [1, 2]), VP8);
    const a = await bytesOf(await withTakenAt(new Blob([alpha], { type: 'image/webp' }), TAKEN_AT));
    expect(a[20]).toBe(0x18);
    expect(readPhotoInfo(a).takenAt).toBe(TAKEN_AT);

    // 可逆の WebP（300×200、透過あり）
    const dims = (299 | (199 << 14) | (1 << 28)) >>> 0;
    const lossless = webp(riffChunk('VP8L', [0x2f, ...le32(dims), 1, 2, 3]));
    const b = await bytesOf(await withTakenAt(new Blob([lossless], { type: 'image/webp' }), TAKEN_AT));
    expect([...b.subarray(20, 30)]).toEqual([0x18, 0, 0, 0, 0x2b, 0x01, 0, 0xc7, 0, 0]);
    expect(readPhotoInfo(b).takenAt).toBe(TAKEN_AT);
  });
});
