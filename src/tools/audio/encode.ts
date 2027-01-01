import { PartLoadError } from '../../lib/part';
import type { EncodeRequest } from './audio.worker';
import {
  type AudioFormat,
  type Mp3Bitrate,
  AUDIO_DECODE_ERROR,
  AUDIO_ENCODE_ERROR,
  audioFormatInfo,
} from './logic';

/** 変換後のサンプルレート（Hz）。元の音源によらず揃える */
const SAMPLE_RATE = 48_000;

/** 変換の部品に1回に渡す音声の長さ（1秒分）。渡すたびに、進み具合を知らせる。 */
const BLOCK_FRAMES = SAMPLE_RATE;

export interface ConvertOptions {
  signal: AbortSignal;
  /** 進み具合（0〜1）。音声を読み込み終えてから呼ばれる。 */
  onProgress: (ratio: number) => void;
}

export interface AudioConvertResult {
  blob: Blob;
  ext: string;
}

/**
 * ブラウザ内蔵デコーダで音声を AudioBuffer に展開する（形式対応はブラウザ依存）。
 * AudioContext は、つないでいる機器の設定（Bluetooth の通話用なら 16kHz など）に合わせて
 * 音質を落としてしまうため、機器を使わない OfflineAudioContext で読み込む。
 */
async function decodeAudio(file: File): Promise<AudioBuffer> {
  const data = await file.arrayBuffer();
  try {
    return await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(data);
  } catch {
    throw new Error(AUDIO_DECODE_ERROR);
  }
}

/** 音声を少しずつ Worker に渡して、できたファイルの中身を集める。 */
async function encodeInWorker(
  worker: Worker,
  buffer: AudioBuffer,
  format: AudioFormat,
  kbps: Mp3Bitrate,
  onProgress: ConvertOptions['onProgress'],
): Promise<Uint8Array[]> {
  const ask = (request: EncodeRequest) =>
    new Promise<Uint8Array>((resolve) => {
      worker.onmessage = ({ data }) => resolve(data);
      worker.postMessage(request);
    });
  const { numberOfChannels: numChannels, sampleRate, length: frames } = buffer;
  const channels = Array.from({ length: numChannels }, (_, ch) => buffer.getChannelData(ch));

  const parts = [await ask({ settings: { format, kbps, sampleRate, numChannels, frames } })];
  for (let start = 0; start < frames; start += BLOCK_FRAMES) {
    const end = Math.min(start + BLOCK_FRAMES, frames);
    parts.push(await ask({ channels: channels.map((channel) => channel.slice(start, end)) }));
    onProgress(end / frames);
  }
  parts.push(await ask('finish'));
  return parts;
}

/**
 * 音声ファイルを指定形式に変換する。時間のかかる処理は Worker で行い、画面を固まらせない。
 * signal で中止すると、途中でもすぐに signal.reason を投げて止まる。
 */
export async function convertAudio(
  file: File,
  format: AudioFormat,
  kbps: Mp3Bitrate,
  { signal, onProgress }: ConvertOptions,
): Promise<AudioConvertResult> {
  const worker = new Worker(new URL('./audio.worker.ts', import.meta.url), { type: 'module' });
  const stopped = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason));
    // 部品を読み込めなかったときは、message が付かない
    worker.onerror = ({ message }) =>
      reject(message ? new Error(AUDIO_ENCODE_ERROR, { cause: message }) : new PartLoadError());
  });
  const convert = async () => {
    const buffer = await decodeAudio(file);
    return encodeInWorker(worker, buffer, format, kbps, onProgress);
  };
  try {
    const parts = await Promise.race([convert(), stopped]);
    const { mime, ext } = audioFormatInfo(format);
    return { blob: new Blob(parts as BlobPart[], { type: mime }), ext };
  } finally {
    worker.terminate();
  }
}
