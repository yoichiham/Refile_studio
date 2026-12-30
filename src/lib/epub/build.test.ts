import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type EpubSource, buildEpub, progressLabel, progressRatio } from './build';
import { inspectImage, prepareImage } from './image';
import type { EpubOptions } from './logic';

// jsdom は画像を読み込めない。1バイト目が 0 の画像は壊れているものとして扱う
vi.mock('./image', () => ({ prepareImage: vi.fn(), inspectImage: vi.fn() }));

const OPTIONS: EpubOptions = { title: '1巻', direction: 'rtl', shifted: false, trim: false };
const source = (name: string, bytes: number[]): EpubSource => ({
  name,
  read: () => Promise.resolve(new Blob([new Uint8Array(bytes)])),
});

const bytesOf = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer());
const ascii = (bytes: Uint8Array) => String.fromCharCode(...bytes);

beforeEach(() => {
  vi.mocked(prepareImage)
    .mockReset()
    .mockImplementation(async (image) => {
      const bytes = await bytesOf(image);
      if (bytes[0] === 0) throw new Error('画像を読み込めませんでした');
      return { width: 1000, height: 1500, type: bytes[0] === 2 ? 'png' : 'jpeg', bytes };
    });
});

describe('buildEpub', () => {
  it('先頭に無圧縮の mimetype を置く', async () => {
    const epub = await buildEpub([source('001.jpg', [1])], OPTIONS);
    expect(epub.type).toBe('application/epub+zip');
    const bytes = await bytesOf(epub);
    const view = new DataView(bytes.buffer);
    expect(view.getUint16(8, true)).toBe(0); // 圧縮方式：無圧縮
    expect(view.getUint16(28, true)).toBe(0); // 追加情報なし
    expect(ascii(bytes.slice(30, 58))).toBe('mimetypeapplication/epub+zip');
  });

  it('渡した順に、中身を変えずに入れる', async () => {
    const epub = await buildEpub(
      [source('003.jpg', [1, 33]), source('001.png', [2, 11]), source('002.jpg', [1, 22])],
      OPTIONS,
    );
    const zip = await JSZip.loadAsync(await bytesOf(epub));
    const image = (path: string) => zip.file(`OEBPS/images/${path}`)!.async('array');
    expect(await image('p0001.jpg')).toEqual([1, 33]);
    expect(await image('p0002.png')).toEqual([2, 11]);
    expect(await image('p0003.jpg')).toEqual([1, 22]);
    expect(await zip.file('OEBPS/text/p0002.xhtml')!.async('string')).toContain(
      '../images/p0002.png',
    );
  });

  it('OPF に載せたファイルと、実際に入れたファイルが一致する', async () => {
    const epub = await buildEpub([source('a.jpg', [1]), source('b.jpg', [1])], OPTIONS);
    const zip = await JSZip.loadAsync(await bytesOf(epub));
    const opf = new DOMParser().parseFromString(
      await zip.file('OEBPS/package.opf')!.async('string'),
      'application/xml',
    );
    const listed = [...opf.querySelectorAll('item')].map((i) => `OEBPS/${i.getAttribute('href')}`);
    expect(Object.keys(zip.files).sort()).toEqual(
      ['mimetype', 'META-INF/container.xml', 'OEBPS/package.opf', ...listed].sort(),
    );
    expect(await zip.file('META-INF/container.xml')!.async('string')).toContain(
      'OEBPS/package.opf',
    );
    expect(opf.querySelector('meta[property="dcterms:modified"]')?.textContent).toMatch(
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/,
    );
  });

  it('1枚入れるたびに進み具合を知らせる', async () => {
    const onPage = vi.fn();
    await buildEpub([source('a.jpg', [1]), source('b.jpg', [1])], OPTIONS, onPage);
    expect(onPage.mock.calls.flat()).toEqual([
      { phase: 'build', done: 1, total: 2 },
      { phase: 'build', done: 2, total: 2 },
    ]);
  });

  it('書き出しの失敗は日本語で伝える', async () => {
    const spy = vi.spyOn(JSZip.prototype, 'generateAsync');
    spy.mockRejectedValueOnce(new RangeError('Array buffer allocation failed'));
    await expect(buildEpub([source('a.jpg', [1])], OPTIONS)).rejects.toThrow(
      'EPUB の作成に失敗しました',
    );
    spy.mockRestore();
  });

  it('本ごとに違う識別子を付ける', async () => {
    const id = async () => {
      const zip = await JSZip.loadAsync(
        await bytesOf(await buildEpub([source('a.jpg', [1])], OPTIONS)),
      );
      return /urn:uuid:([0-9a-f-]{36})/.exec(
        await zip.file('OEBPS/package.opf')!.async('string'),
      )?.[1];
    };
    const first = await id();
    expect(first).toBeDefined();
    expect(await id()).not.toBe(first);
  });

  it('読めない画像があれば、ファイル名を示して失敗する', async () => {
    const message = '012.jpg を読み込めないため、EPUB を作成できませんでした';
    await expect(
      buildEpub([source('011.jpg', [1]), source('012.jpg', [0])], OPTIONS),
    ).rejects.toThrow(message);
    // ZIP から取り出せない場合も同じ
    const broken = { name: '012.jpg', read: () => Promise.reject(new Error('Corrupted zip')) };
    await expect(buildEpub([broken], OPTIONS)).rejects.toThrow(message);
  });
});

describe('進み具合の表示', () => {
  it('段階とページ数を示す', () => {
    expect(progressLabel({ phase: 'inspect', done: 3, total: 10 })).toBe(
      '余白を確認中 3 / 10 ページ',
    );
    expect(progressLabel({ phase: 'build', done: 3, total: 10 })).toBe('3 / 10 ページ');
  });

  it('余白を調べるときは、調べる段階を前半とする', () => {
    expect(progressRatio({ phase: 'build', done: 5, total: 10 }, false)).toBe(0.5);
    expect(progressRatio({ phase: 'inspect', done: 5, total: 10 }, true)).toBe(0.25);
    expect(progressRatio({ phase: 'build', done: 5, total: 10 }, true)).toBe(0.75);
  });
});

describe('buildEpub（余白を切り落とす）', () => {
  const TRIM = { ...OPTIONS, trim: true };
  const none = { left: 0, top: 0, right: 0, bottom: 0 };
  const sources = [1, 2, 3, 4].map((n) => source(`00${n}.jpg`, [1, n]));
  const trimsPassed = () => vi.mocked(prepareImage).mock.calls.map(([, trim]) => trim);

  const margins = (...list: ((typeof none & { width?: number }) | null)[]) => {
    vi.mocked(inspectImage).mockReset();
    for (const m of list) {
      const { width = 1000, ...rest } = m ?? {};
      vi.mocked(inspectImage).mockResolvedValueOnce({
        width,
        height: 1500,
        margins: m && ({ ...none, ...rest } as typeof none),
      });
    }
  };

  it('オフなら調べず、切りもしない', async () => {
    margins();
    await buildEpub(sources, OPTIONS);
    expect(inspectImage).not.toHaveBeenCalled();
    expect(trimsPassed()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('表紙・余白のないページ・白紙は切らず、見開きは上下をそろえる', async () => {
    const wide = { left: 100, top: 100, right: 100, bottom: 100 };
    const low = { left: 50, top: 60, right: 50, bottom: 150 };
    margins(wide, wide, low, null);
    await buildEpub(sources, TRIM);
    expect(trimsPassed()).toEqual([
      undefined,
      { ...wide, top: 60 },
      { ...low, bottom: 100 },
      undefined,
    ]);

    vi.mocked(prepareImage).mockClear();
    margins(none, none, none, none);
    await buildEpub(sources, TRIM);
    expect(trimsPassed()).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('ページの寸法は切ったあと、見開きの割り当ては切る前の寸法で決める', async () => {
    // 2枚目は 1600×1500 の横長だが、左右を切ると縦長になる
    margins(none, { left: 200, top: 0, right: 200, bottom: 0, width: 1600 }, none, none);
    vi.mocked(prepareImage).mockImplementation(async (image, trim) => ({
      width: trim ? 1200 : 1000,
      height: 1500,
      type: 'jpeg',
      bytes: await bytesOf(image),
    }));
    const zip = await JSZip.loadAsync(await bytesOf(await buildEpub(sources, TRIM)));
    const opf = await zip.file('OEBPS/package.opf')!.async('string');
    expect(opf).toContain('idref="page-0002" properties="rendition:page-spread-center"');
    expect(opf).toContain('idref="page-0003" properties="page-spread-right"');
    expect(opf).toContain('content="1200x1500"');
    expect(await zip.file('OEBPS/text/p0002.xhtml')!.async('string')).toContain(
      'width=1200, height=1500',
    );
  });

  it('調べる間も進み具合を知らせ、読めない画像では名前を示して失敗する', async () => {
    margins(none, none);
    const onPage = vi.fn();
    await buildEpub(sources.slice(0, 2), TRIM, onPage);
    expect(onPage.mock.calls.flat()).toEqual([
      { phase: 'inspect', done: 1, total: 2 },
      { phase: 'inspect', done: 2, total: 2 },
      { phase: 'build', done: 1, total: 2 },
      { phase: 'build', done: 2, total: 2 },
    ]);

    vi.mocked(inspectImage).mockReset().mockRejectedValue(new Error('画像を読み込めませんでした'));
    await expect(buildEpub(sources, TRIM)).rejects.toThrow(
      '001.jpg を読み込めないため、EPUB を作成できませんでした',
    );
  });
});
