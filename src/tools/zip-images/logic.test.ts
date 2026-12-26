import { describe, expect, it } from 'vitest';
import { type ZipContents, classifyEntries, validateZipFile } from './logic';

const ok = (r: ZipContents | { error: string }) => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('validateZipFile', () => {
  it('拡張子で判定し、大文字も許可する', () => {
    expect(validateZipFile({ name: 'a.ZIP', size: 1 })).toBeNull();
    expect(validateZipFile({ name: 'a.rar', size: 1 })).toBe('ZIP ファイルを選択してください');
  });
  it('500MB ちょうどは許可し、超過はエラー', () => {
    expect(validateZipFile({ name: 'a.zip', size: 500 * 1024 * 1024 })).toBeNull();
    expect(validateZipFile({ name: 'a.zip', size: 500 * 1024 * 1024 + 1 })).toBe(
      'ファイルサイズは500MB以下にしてください',
    );
  });
});

describe('classifyEntries', () => {
  it('エクスプローラーと同じ自然順に並べ、番号を読み取る', () => {
    const { dir, images } = ok(
      classifyEntries(['b/10.jpg', 'b/page_001.png', 'b/2.JPG', 'b/cover.jpg']),
    );
    expect(dir).toBe('b/');
    expect(images.map((i) => [i.name, i.stem, i.ext, i.number])).toEqual([
      ['2.JPG', '2', '.JPG', 2],
      ['10.jpg', '10', '.jpg', 10],
      ['cover.jpg', 'cover', '.jpg', null],
      ['page_001.png', 'page_001', '.png', 1],
    ]);
  });
  it('000 は 0 番、99999 を超える数字は番号なしとして扱う', () => {
    const { images } = ok(classifyEntries(['000.jpg', '20261226.jpg']));
    expect(images.map((i) => i.number)).toEqual([0, null]);
  });
  it('OS の管理ファイルを除き、画像以外は others に残す', () => {
    const r = ok(
      classifyEntries([
        'a/1.jpg',
        'a/Thumbs.db',
        'a/desktop.ini',
        '.DS_Store',
        '__MACOSX/a/._1.jpg',
        'a/._1.jpg',
        'a/2.heic',
        'readme.txt',
      ]),
    );
    expect(r.images.map((i) => i.name)).toEqual(['1.jpg']);
    expect(r.others).toEqual(['a/2.heic', 'readme.txt']);
  });
  it('区切りが \\ でも同じフォルダとして扱う', () => {
    const r = ok(classifyEntries(['ch\\1.jpg', 'ch/2.jpg']));
    expect(r.dir).toBe('ch/');
    expect(r.images.map((i) => i.path)).toEqual(['ch\\1.jpg', 'ch/2.jpg']);
  });
  it('画像なし・複数フォルダ・1001 枚はエラー', () => {
    expect(classifyEntries(['readme.txt'])).toEqual({
      error: 'ZIPの中に画像が見つかりませんでした',
    });
    expect(classifyEntries(['a/1.jpg', 'b/1.jpg'])).toEqual({
      error: '画像が複数のフォルダに分かれているZIPには対応していません',
    });
    const many = Array.from({ length: 1001 }, (_, i) => `${i}.jpg`);
    expect(classifyEntries(many)).toEqual({ error: '一度に処理できるのは1000件までです' });
    expect('error' in classifyEntries(many.slice(0, 1000))).toBe(false);
  });
});
