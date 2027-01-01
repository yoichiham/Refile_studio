import { type AudioEncoder, type EncodeSettings, createEncoder } from './encoder';

/** 設定 → 音声（1秒分ずつ） → 終わり の順に送る。1つ送るたびに、できた分が返る。 */
export type EncodeRequest = { settings: EncodeSettings } | { channels: Float32Array[] } | 'finish';

let encoder: AudioEncoder;

function handle(request: EncodeRequest): Uint8Array {
  if (request === 'finish') return encoder.finish();
  if ('channels' in request) return encoder.encode(request.channels);
  encoder = createEncoder(request.settings);
  return encoder.start();
}

self.onmessage = ({ data }: MessageEvent<EncodeRequest>) => {
  // slice は、変換部品が使っている大きな作業領域ごと送らないため
  self.postMessage(handle(data).slice());
};
