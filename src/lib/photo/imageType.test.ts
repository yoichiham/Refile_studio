import { describe, expect, it } from 'vitest';
import { sniffImageType } from './imageType';

describe('sniffImageType', () => {
  it('拡張子ではなく、先頭のバイトで形式を見分ける', () => {
    const sniff = (bytes: number[]) => sniffImageType(new Uint8Array(bytes));
    const text = (value: string) => [...new TextEncoder().encode(value)];
    expect(sniff([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])).toBe('jpeg');
    expect(sniff([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1])).toBe('png');
    expect(sniff([...text('GIF89a'), 1])).toBe('gif');
    expect(sniff(text('RIFF0000WEBP'))).toBeNull();
    expect(sniff([...text('BM'), 1, 2, 3, 4])).toBeNull();
    expect(sniff([])).toBeNull();
    expect(sniff([0xff, 0xd8])).toBeNull();
  });
});
