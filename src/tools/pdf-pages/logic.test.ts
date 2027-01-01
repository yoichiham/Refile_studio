import { describe, expect, it } from 'vitest';
import {
  applySelection,
  combineRotation,
  initialOrder,
  pagePdfName,
  parsePageMove,
  rotateBy,
} from './logic';

describe('parsePageMove', () => {
  const order = [3, 1, 2, 5]; // 4 は削除済み
  const parse = (source: string, target: string) => parsePageMove(source, target, order, 5);

  it('元のページ番号で、単独・範囲・カンマ・全角を受け付ける', () => {
    expect(parse('5', '1')).toEqual({ moved: [5], target: 1 });
    expect(parse('1-2', '５')).toEqual({ moved: [1, 2], target: 5 });
    expect(parse('1，3', '5')).toEqual({ moved: [1, 3], target: 5 });
  });

  it('番号として読めなければ、例を示す', () => {
    for (const bad of ['', 'a', '3-1', '1 2', '1-99999999']) {
      expect(parse(bad, '5')).toEqual({ error: 'ページの指定が正しくありません（例: 30 または 30-32）' });
    }
    expect(parse('1', '2-3')).toEqual({ error: 'ページの指定が正しくありません（例: 30 または 30-32）' });
  });

  it('ないページと、削除したページを区別して知らせる', () => {
    expect(parse('9', '1')).toEqual({ error: '9 ページはありません（全 5 ページ）' });
    expect(parse('1-4', '5')).toEqual({ error: '4 ページは削除されています' });
    expect(parse('1', '4')).toEqual({ error: '4 ページは削除されています' });
  });

  it('移動先が動かすページに含まれるとエラー', () => {
    expect(parse('1-3', '2')).toEqual({ error: '移動先には、動かすページ以外を指定してください' });
  });
});

describe('pagePdfName', () => {
  it('総数の桁でゼロ埋めした個別PDF名', () => {
    expect(pagePdfName(1, 9)).toBe('page_1.pdf');
    expect(pagePdfName(2, 12)).toBe('page_02.pdf');
  });
});

describe('rotateBy', () => {
  it('90度ずつ加算', () => {
    expect(rotateBy(0, 90)).toBe(90);
  });
  it('270から90加算で0に戻る（360で正規化）', () => {
    expect(rotateBy(270, 90)).toBe(0);
  });
  it('負の delta で逆回転できる', () => {
    expect(rotateBy(0, -90)).toBe(270);
  });
  it('180+180で0に戻る', () => {
    expect(rotateBy(180, 180)).toBe(0);
  });
  it('360を超える delta も正規化される', () => {
    expect(rotateBy(90, 450)).toBe(180);
  });
});

describe('combineRotation', () => {
  it('元PDFの既存回転に相対回転を加算する', () => {
    expect(combineRotation(90, 90)).toBe(180);
  });
  it('加算結果が360を超えたら正規化される', () => {
    expect(combineRotation(270, 180)).toBe(90);
  });
  it('相対回転0なら元の角度のまま', () => {
    expect(combineRotation(90, 0)).toBe(90);
  });
});

describe('initialOrder', () => {
  it('1始まりの連番を返す', () => {
    expect(initialOrder(3)).toEqual([1, 2, 3]);
  });
  it('0ページなら空配列', () => {
    expect(initialOrder(0)).toEqual([]);
  });
});

describe('applySelection', () => {
  it('order の並び順を保ったまま selected に含まれるものだけ残す', () => {
    expect(applySelection([3, 1, 2], [1, 2])).toEqual([1, 2]);
  });
  it('selected が空なら空配列', () => {
    expect(applySelection([1, 2, 3], [])).toEqual([]);
  });
  it('selected が order 全体を含むなら order のまま', () => {
    expect(applySelection([3, 1, 2], [1, 2, 3])).toEqual([3, 1, 2]);
  });
});
