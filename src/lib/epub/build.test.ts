import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type EpubSource, buildEpub } from './build';
import { prepareImage } from './image';
import type { EpubOptions } from './logic';

// jsdom は画像を読み込めない。1バイト目が 0 の画像は壊れているものとして扱う
vi.mock('./image', () => ({ prepareImage: vi.fn() }));

const OPTIONS: EpubOptions = { title: '1巻', direction: 'rtl', shifted: false };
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
    expect(onPage.mock.calls).toEqual([
      [1, 2],
      [2, 2],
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
