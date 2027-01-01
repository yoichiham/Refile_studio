import { heicTo } from 'heic-to/csp';
import type { HeicReply } from './decode';

// 画面とは別のスレッドで HEIC を画像に戻す。終わらなくなっても、スレッドごと止められる。
self.onmessage = async ({ data: file }: MessageEvent<Blob>) => {
  try {
    const image = await heicTo({ blob: file, type: 'bitmap' });
    self.postMessage({ image } satisfies HeicReply, { transfer: [image] });
  } catch (e) {
    self.postMessage({ error: String(e) } satisfies HeicReply);
  }
};
