import { getDocument } from 'pdfjs-dist';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PART_LOAD_ERROR } from './part';
import { openPdf } from './pdfjs';

vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));

const answer = (promise: Promise<unknown>) => {
  const task = { promise, destroy: vi.fn().mockResolvedValue(undefined) };
  vi.mocked(getDocument).mockReturnValue(task as unknown as ReturnType<typeof getDocument>);
  return task;
};

beforeEach(() => vi.mocked(getDocument).mockReset());

describe('openPdf', () => {
  it('書体を埋め込んでいない PDF でも文字が出るよう、対応表と代わりの書体の場所を渡す', async () => {
    const pdf = { numPages: 1 };
    answer(Promise.resolve(pdf));
    const data = new ArrayBuffer(1);
    expect(await openPdf(data)).toBe(pdf);
    // 別スレッドから読みに行くため、絶対 URL で渡す
    expect(getDocument).toHaveBeenCalledWith({
      data,
      cMapUrl: 'http://localhost:3000/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: 'http://localhost:3000/pdfjs/standard_fonts/',
    });
  });

  it('開けない理由を日本語で知らせる', async () => {
    answer(Promise.reject(Object.assign(new Error('No password given'), { name: 'PasswordException' })));
    await expect(openPdf(new ArrayBuffer(1))).rejects.toThrow('パスワードで保護された PDF は開けません');
    answer(Promise.reject(new Error('Invalid PDF structure.')));
    await expect(openPdf(new ArrayBuffer(1))).rejects.toThrow('ファイルを読み込めませんでした');
  });

  it('開けなかったときは、別スレッドを残さない', async () => {
    const task = answer(Promise.reject(new Error('Invalid PDF structure.')));
    await expect(openPdf(new ArrayBuffer(1))).rejects.toThrow();
    expect(task.destroy).toHaveBeenCalled();
  });

  it('表示用の部品を読み込めないときは、ファイルのせいにしない', async () => {
    answer(Promise.reject(new Error('Setting up fake worker failed: "Failed to fetch".')));
    await expect(openPdf(new ArrayBuffer(1))).rejects.toThrow(PART_LOAD_ERROR);
  });
});
