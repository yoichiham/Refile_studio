import { Mp3Encoder } from '@breezystack/lamejs';
import { type AudioFormat, type Mp3Bitrate, floatTo16BitPCM } from './logic';

export interface EncodeSettings {
  format: AudioFormat;
  /** MP3 のときだけ使う */
  kbps: Mp3Bitrate;
  sampleRate: number;
  numChannels: number;
  /** 音声全体の長さ（チャンネルごとのサンプル数） */
  frames: number;
}

/** 音声を少しずつ受け取り、できたところから順にファイルの中身を返す。 */
export interface AudioEncoder {
  start: () => Uint8Array;
  /** チャンネルごとの音声（-1〜1）を渡す。 */
  encode: (channels: Float32Array[]) => Uint8Array;
  finish: () => Uint8Array;
}

const BYTES_PER_SAMPLE = 2;

/** 16bit PCM の WAV（RIFF/WAVE）のヘッダを作る。 */
function wavHeader({ numChannels, sampleRate, frames }: EncodeSettings): Uint8Array {
  const bytes = new Uint8Array(44);
  const view = new DataView(bytes.buffer);
  const write = (offset: number, text: string) => bytes.set(new TextEncoder().encode(text), offset);
  const blockAlign = numChannels * BYTES_PER_SAMPLE;
  const dataSize = frames * blockAlign;

  write(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  write(8, 'WAVEfmt ');
  view.setUint32(16, 16, true); // fmt の長さ
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true);
  write(36, 'data');
  view.setUint32(40, dataSize, true);
  return bytes;
}

/** チャンネルごとの音声を、16bit に直して交互に並べる。 */
function interleave(channels: Float32Array[]): Uint8Array {
  const samples = new Int16Array(channels[0].length * channels.length);
  channels.map(floatTo16BitPCM).forEach((channel, ch) => {
    channel.forEach((sample, i) => {
      samples[i * channels.length + ch] = sample;
    });
  });
  return new Uint8Array(samples.buffer);
}

/** Worker（audio.worker.ts）の中で使う。MP3 の変換部品が大きいため、画面側から読み込まないこと。 */
export function createEncoder(settings: EncodeSettings): AudioEncoder {
  const nothing = () => new Uint8Array();
  if (settings.format === 'wav') {
    return { start: () => wavHeader(settings), encode: interleave, finish: nothing };
  }
  const { numChannels, sampleRate, kbps } = settings;
  const mp3 = new Mp3Encoder(Math.min(2, numChannels), sampleRate, kbps);
  return {
    start: nothing,
    encode: ([left, right]) =>
      mp3.encodeBuffer(floatTo16BitPCM(left), right && floatTo16BitPCM(right)),
    finish: () => mp3.flush(),
  };
}
