import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyUpdate, watchForUpdate } from './appUpdate';

/** 本物の登録情報の代わり。新しい版の受け取りはテストから起こす。 */
class FakeRegistration extends EventTarget {
  installing: EventTarget | null = null;
  waiting: (EventTarget & { postMessage: ReturnType<typeof vi.fn> }) | null = null;
  update = vi.fn(async () => {});

  /** 新しい版が見つかり、受け取り終えて待っている状態にする。 */
  receiveUpdate() {
    const worker = Object.assign(new EventTarget(), { postMessage: vi.fn() });
    this.installing = worker;
    this.dispatchEvent(new Event('updatefound'));
    this.installing = null;
    this.waiting = worker;
    worker.dispatchEvent(new Event('statechange'));
  }
}

let registration: FakeRegistration;
let container: EventTarget & { controller: object | null };
let stop = () => {};
const onReady = vi.fn();
const watch = async () => {
  stop = watchForUpdate(onReady);
  await Promise.resolve();
};

beforeEach(() => {
  onReady.mockClear();
  registration = new FakeRegistration();
  container = Object.assign(new EventTarget(), {
    controller: {},
    register: async () => registration,
    getRegistration: async () => registration,
  });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
});

afterEach(() => {
  stop();
  vi.useRealTimers();
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

describe('watchForUpdate', () => {
  it('新しい版を受け取り終えたら知らせる', async () => {
    await watch();
    expect(onReady).not.toHaveBeenCalled();
    registration.receiveUpdate();
    expect(onReady).toHaveBeenCalledOnce();
  });

  it('開いたときに新しい版が待っていれば、すぐに知らせる', async () => {
    registration.receiveUpdate();
    await watch();
    expect(onReady).toHaveBeenCalledOnce();
  });

  it('初めて開いたときは、もう新しい版なので知らせない', async () => {
    container.controller = null;
    await watch();
    registration.receiveUpdate();
    expect(onReady).not.toHaveBeenCalled();
  });

  it('開いたままのタブに戻ってきたとき、1時間たっていれば調べ直す', async () => {
    vi.useFakeTimers();
    await watch();
    const comeBack = () => document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(59 * 60_000);
    comeBack();
    expect(registration.update).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    comeBack();
    comeBack();
    expect(registration.update).toHaveBeenCalledOnce();
  });

  it('Service Worker を使えないブラウザでは何もしない', () => {
    Reflect.deleteProperty(navigator, 'serviceWorker');
    expect(() => watchForUpdate(onReady)()).not.toThrow();
  });
});

describe('applyUpdate', () => {
  it('新しい版に切り替わってから、読み込み直す', async () => {
    const reload = vi.fn();
    registration.receiveUpdate();
    await applyUpdate(reload);
    expect(registration.waiting!.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).not.toHaveBeenCalled();
    container.dispatchEvent(new Event('controllerchange'));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('別のタブですでに切り替わっていれば、すぐに読み込み直す', async () => {
    const reload = vi.fn();
    await applyUpdate(reload);
    expect(reload).toHaveBeenCalledOnce();
  });
});
