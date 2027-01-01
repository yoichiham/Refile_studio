import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PartLoadError } from '../../lib/part';
import './audio.worker';
import { convertAudio } from './encode';
import { AUDIO_DECODE_ERROR, AUDIO_ENCODE_ERROR } from './logic';

const SAMPLE_RATE = 8000;
const SECONDS = 20;

/** 別スレッドの代わりに、本物の audio.worker.ts を同じスレッドで動かす。 */
class FakeWorker {
  static created: FakeWorker[] = [];
  onmessage!: (event: { data: unknown }) => void;
  onerror!: (event: { message?: string }) => void;
  terminated = false;

  constructor() {
    FakeWorker.created.push(this);
  }
  postMessage(data: unknown) {
    queueMicrotask(() => self.onmessage!({ data } as MessageEvent));
  }
  terminate() {
    this.terminated = true;
  }
}

const file = new File(['audio'], 'song.flac');
const convert = (format: 'mp3' | 'wav', signal = new AbortController().signal) => {
  const progress: number[] = [];
  const result = convertAudio(file, format, 128, { signal, onProgress: (p) => progress.push(p) });
  return { result, progress };
};

const channel = new Float32Array(SAMPLE_RATE * SECONDS).map((_, i) => Math.sin(i / 17));
let decode: () => Promise<unknown>;
let decodeRate = 0;

beforeEach(() => {
  FakeWorker.created = [];
  decode = async () => ({
    numberOfChannels: 2,
    sampleRate: SAMPLE_RATE,
    length: channel.length,
    getChannelData: () => channel,
  });
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('postMessage', (data: unknown) => FakeWorker.created[0].onmessage({ data }));
  vi.stubGlobal(
    'OfflineAudioContext',
    class {
      constructor(_channels: number, _length: number, sampleRate: number) {
        decodeRate = sampleRate;
      }
      decodeAudioData = () => decode();
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('convertAudio', () => {
  it('別スレッドで変換し、進み具合を知らせ、終わったら片付ける', async () => {
    const { result, progress } = convert('wav');
    const { blob, ext } = await result;
    expect(ext).toBe('wav');
    expect(blob.type).toBe('audio/wav');
    expect(blob.size).toBe(44 + SAMPLE_RATE * SECONDS * 2 * 2);
    expect(progress.length).toBeGreaterThan(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    expect(progress.at(-1)).toBe(1);
    expect(FakeWorker.created[0].terminated).toBe(true);
  });

  it('MP3 にも変換できる', async () => {
    const { blob, ext } = await convert('mp3').result;
    expect(ext).toBe('mp3');
    expect(blob.size).toBeGreaterThan(SECONDS * 1000);
  });

  it('つないでいるスピーカーの設定に関係なく、いつも 48kHz で読み込む', async () => {
    await convert('wav').result;
    expect(decodeRate).toBe(48_000);
  });

  it('中止すると、読み込みの途中でもすぐに止まる', async () => {
    decode = () => new Promise(() => {});
    const controller = new AbortController();
    const { result } = convert('mp3', controller.signal);
    controller.abort();
    await expect(result).rejects.toBe(controller.signal.reason);
    expect(FakeWorker.created[0].terminated).toBe(true);
  });

  it('ブラウザが読めない形式なら、そう知らせる', async () => {
    decode = () => Promise.reject(new Error('EncodingError'));
    await expect(convert('mp3').result).rejects.toThrow(AUDIO_DECODE_ERROR);
    expect(FakeWorker.created[0].terminated).toBe(true);
  });

  it('変換部品を読み込めないときと、変換中の失敗を区別する', async () => {
    decode = () => new Promise(() => {});
    const missing = convert('mp3').result;
    FakeWorker.created[0].onerror({});
    await expect(missing).rejects.toBeInstanceOf(PartLoadError);

    const broken = convert('mp3').result;
    FakeWorker.created[1].onerror({ message: 'RangeError' });
    await expect(broken).rejects.toThrow(AUDIO_ENCODE_ERROR);
  });
});
