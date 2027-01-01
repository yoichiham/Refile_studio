import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PartLoadError } from '../../lib/part';
import { HEIC_IDLE_MS, HEIC_TIMEOUT_MS, decodeHeic, dropIdleWorker } from './decode';
import { HEIC_CONVERT_ERROR, HEIC_TIMEOUT_ERROR } from './logic';

/** 本物の Worker の代わり。受け取ったファイルを記録し、返事はテストから送る。 */
class FakeWorker {
  static created: FakeWorker[] = [];
  terminated = false;
  files: Blob[] = [];
  onmessage: ((event: { data: object }) => void) | null = null;
  onerror: ((event: { type: string }) => void) | null = null;

  constructor() {
    FakeWorker.created.push(this);
  }
  postMessage(file: Blob) {
    this.files.push(file);
  }
  terminate() {
    this.terminated = true;
  }
  reply(data: object) {
    this.onmessage!({ data });
  }
}

const bitmap = (name: string) => ({ name }) as unknown as ImageBitmap;
const file = (name = 'IMG_0001.heic') => new File(['heic'], name);

beforeEach(() => {
  FakeWorker.created = [];
  vi.stubGlobal('Worker', FakeWorker);
});

afterEach(() => {
  dropIdleWorker();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('decodeHeic', () => {
  it('Worker が返した画像を渡す', async () => {
    const source = file();
    const decoded = decodeHeic(source);
    const [worker] = FakeWorker.created;
    expect(worker.files).toEqual([source]);
    const image = bitmap('a');
    worker.reply({ image });
    await expect(decoded).resolves.toBe(image);
  });

  it('続けて変換するときは同じ Worker を使う（部品の準備を毎回やり直さない）', async () => {
    const first = decodeHeic(file());
    FakeWorker.created[0].reply({ image: bitmap('a') });
    await first;
    const second = decodeHeic(file());
    FakeWorker.created[0].reply({ image: bitmap('b') });
    await second;
    expect(FakeWorker.created).toHaveLength(1);
  });

  it('壊れたファイルは日本語のエラーにする', async () => {
    const decoded = decodeHeic(file());
    FakeWorker.created[0].reply({ error: 'HEIF image not found' });
    await expect(decoded).rejects.toThrow(HEIC_CONVERT_ERROR);
  });

  it('中止するとすぐに止まり、次の変換は新しい Worker で始める', async () => {
    const controller = new AbortController();
    const decoded = decodeHeic(file(), controller.signal);
    controller.abort();
    await expect(decoded).rejects.toBe(controller.signal.reason);
    expect(FakeWorker.created[0].terminated).toBe(true);

    const next = decodeHeic(file());
    expect(FakeWorker.created).toHaveLength(2);
    FakeWorker.created[1].reply({ image: bitmap('b') });
    await expect(next).resolves.toEqual({ name: 'b' });
  });

  it('同時に進めている別の変換は、中止に巻き込まれない', async () => {
    const controller = new AbortController();
    const kept = decodeHeic(file('IMG_0001.heic'));
    const stopped = decodeHeic(file('IMG_0002.heic'), controller.signal);
    controller.abort();
    await expect(stopped).rejects.toBe(controller.signal.reason);

    const [worker] = FakeWorker.created;
    expect(worker.terminated).toBe(false);
    worker.reply({ image: bitmap('a') });
    await expect(kept).resolves.toEqual({ name: 'a' });
  });

  it('同時に進めた変換が終わったら、Worker は1つだけ残す', async () => {
    const first = decodeHeic(file('IMG_0001.heic'));
    const second = decodeHeic(file('IMG_0002.heic'));
    expect(FakeWorker.created).toHaveLength(2);
    FakeWorker.created[0].reply({ image: bitmap('a') });
    FakeWorker.created[1].reply({ image: bitmap('b') });
    await expect(Promise.all([first, second])).resolves.toEqual([{ name: 'a' }, { name: 'b' }]);
    expect(FakeWorker.created.filter((worker) => !worker.terminated)).toHaveLength(1);
  });

  it('中止したあとに呼ばれたら、Worker を作らずに止まる', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(decodeHeic(file(), controller.signal)).rejects.toBe(controller.signal.reason);
    expect(FakeWorker.created).toHaveLength(0);
  });

  it('いつまでも終わらない変換は、時間切れの失敗として打ち切る', async () => {
    vi.useFakeTimers();
    const decoded = decodeHeic(file());
    const failed = expect(decoded).rejects.toThrow(HEIC_TIMEOUT_ERROR);
    await vi.advanceTimersByTimeAsync(HEIC_TIMEOUT_MS);
    await failed;
    expect(FakeWorker.created[0].terminated).toBe(true);
  });

  it('部品を読み込めなければ、再読み込みを案内するエラーにする', async () => {
    const decoded = decodeHeic(file());
    // 読み込みの失敗は、メッセージのない error イベントとして届く
    FakeWorker.created[0].onerror!({ type: 'error' });
    await expect(decoded).rejects.toBeInstanceOf(PartLoadError);
    expect(FakeWorker.created[0].terminated).toBe(true);
  });

  it('使い終わってしばらくしたら Worker を片付け、メモリを返す', async () => {
    vi.useFakeTimers();
    const decoded = decodeHeic(file());
    FakeWorker.created[0].reply({ image: bitmap('a') });
    await decoded;
    await vi.advanceTimersByTimeAsync(HEIC_IDLE_MS - 1);
    expect(FakeWorker.created[0].terminated).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(FakeWorker.created[0].terminated).toBe(true);
  });
});
