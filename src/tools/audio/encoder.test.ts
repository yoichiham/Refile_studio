import { describe, expect, it } from 'vitest';
import { type EncodeSettings, createEncoder } from './encoder';

const settings = (more: Partial<EncodeSettings>): EncodeSettings => ({
  format: 'wav',
  kbps: 128,
  sampleRate: 48000,
  numChannels: 1,
  frames: 0,
  ...more,
});

/** blocks を順に渡し、できたファイルの中身をつなげて返す。 */
function encodeAll(options: EncodeSettings, blocks: Float32Array[][]): Uint8Array {
  const encoder = createEncoder(options);
  const parts = [encoder.start(), ...blocks.map((block) => encoder.encode(block)), encoder.finish()];
  return Uint8Array.from(parts.flatMap((part) => [...part]));
}

const ascii = (bytes: Uint8Array, offset: number, length: number) =>
  String.fromCharCode(...bytes.slice(offset, offset + length));
const u16 = (bytes: Uint8Array, offset: number) => new DataView(bytes.buffer).getUint16(offset, true);
const u32 = (bytes: Uint8Array, offset: number) => new DataView(bytes.buffer).getUint32(offset, true);

describe('WAV', () => {
  it('モノラルの RIFF/WAVE ヘッダとサンプルを正しく書き込む', () => {
    const wav = encodeAll(settings({ sampleRate: 8000, frames: 2 }), [[new Float32Array([0, 1])]]);
    expect([ascii(wav, 0, 4), ascii(wav, 8, 4), ascii(wav, 12, 4)]).toEqual(['RIFF', 'WAVE', 'fmt ']);
    expect(u32(wav, 4)).toBe(36 + 4);
    expect(u16(wav, 20)).toBe(1); // PCM
    expect(u16(wav, 22)).toBe(1); // チャンネル数
    expect(u32(wav, 24)).toBe(8000); // サンプルレート
    expect(u16(wav, 34)).toBe(16); // 1サンプルのビット数
    expect(ascii(wav, 36, 4)).toBe('data');
    expect(u32(wav, 40)).toBe(4); // 2サンプル × 2バイト
    expect([...wav.slice(44)]).toEqual([0, 0, 0xff, 0x7f]);
  });

  it('分けて渡したステレオの音声を、左右交互に並べてつなげる', () => {
    const wav = encodeAll(settings({ sampleRate: 44100, numChannels: 2, frames: 3 }), [
      [new Float32Array([1, 0]), new Float32Array([-1, 0])],
      [new Float32Array([0]), new Float32Array([1])],
    ]);
    expect(u32(wav, 28)).toBe(44100 * 2 * 2); // 1秒あたりのバイト数
    expect(u16(wav, 32)).toBe(2 * 2); // 1フレームのバイト数
    expect(u32(wav, 40)).toBe(3 * 2 * 2);
    expect([...new Int16Array(wav.buffer, 44)]).toEqual([32767, -32768, 0, 0, 0, 32767]);
  });
});

describe('MP3', () => {
  const second = new Float32Array(48000).map((_, i) => Math.sin(i / 17) / 2);

  it('指定したビットレートの MP3 を作る', () => {
    const mp3 = encodeAll(settings({ format: 'mp3', kbps: 128 }), [[second], [second]]);
    expect([...mp3.slice(0, 2)]).toEqual([0xff, 0xfb]); // 1つ目のフレームの先頭
    expect(mp3.length).toBeGreaterThan((128_000 / 8) * 2);
    expect(mp3.length).toBeLessThan((128_000 / 8) * 2.1);
  });

  it('3チャンネル以上の音声は、左右の2つだけを使う', () => {
    const stereo = encodeAll(settings({ format: 'mp3', numChannels: 2 }), [[second, second]]);
    const surround = encodeAll(settings({ format: 'mp3', numChannels: 6 }), [
      Array.from({ length: 6 }, () => second),
    ]);
    expect(surround).toEqual(stereo);
  });
});
