import { describe, expect, it } from 'vitest';
import { isDisplayP3 } from './heif';
import { ascii, heic, u16 } from './testHeif';

/** ICC プロファイルの名前は、UTF-16（ビッグエンディアン）で入っている */
const icc = (name: string) => [
  ...ascii('prof'),
  ...Array<number>(40).fill(0),
  ...[...name].flatMap((c) => u16(c.charCodeAt(0))),
];
const nclx = (primaries: number) => [...ascii('nclx'), ...u16(primaries), ...u16(13), ...u16(6), 0x80];

describe('isDisplayP3', () => {
  it('iPhone の写真（Display P3）を見分ける', () => {
    expect(isDisplayP3(heic([], { colors: [icc('Display P3')] }))).toBe(true);
    expect(isDisplayP3(heic([], { colors: [nclx(12)] }))).toBe(true);
  });

  it('プロファイルがあれば、番号での指定より優先する', () => {
    expect(isDisplayP3(heic([], { colors: [nclx(1), icc('Display P3')] }))).toBe(true);
    expect(isDisplayP3(heic([], { colors: [icc('sRGB IEC61966-2.1'), nclx(12)] }))).toBe(false);
  });

  it('ほかの色域・色の情報がない・HEIC でないときは違うと判断する', () => {
    expect(isDisplayP3(heic([], { colors: [nclx(1)] }))).toBe(false);
    expect(isDisplayP3(heic([]))).toBe(false);
    expect(isDisplayP3(new Uint8Array([0xff, 0xd8, 0xff]))).toBe(false);
    const file = heic([], { colors: [icc('Display P3')] });
    for (let length = 0; length < file.length; length += 1) {
      expect(() => isDisplayP3(file.subarray(0, length))).not.toThrow();
    }
  });
});
