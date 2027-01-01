import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readCodePoints, replaceMissingGlyphs } from './glyphs';

const file = readFileSync('public/fonts/NotoSansJP-Regular.ttf');
const font = readCodePoints(new Uint8Array(file).buffer);
const replace = (content: unknown) => replaceMissingGlyphs(content, font, () => 1);
const box = (glyph: string, more = {}) => ({
  text: '\u3000',
  glyph,
  preserveLeadingSpaces: true,
  preserveTrailingSpaces: true,
  ...more,
});

describe('readCodePoints', () => {
  it('同梱のフォントにある文字とない文字を見分ける', () => {
    const has = (text: string) => font.has(text.codePointAt(0)!);
    expect(['あ', '漢', 'a', '①', '𠮷'].map(has)).toEqual([true, true, true, true, true]);
    expect(['🎯', '✅', 'ř'].map(has)).toEqual([false, false, false]);
  });
});

describe('replaceMissingGlyphs', () => {
  it('フォントにある文字だけなら、そのまま返す', () => {
    const content = [{ text: 'こんにちは', style: 'h1' }, { ul: ['a', { text: ['b', 'c'] }] }];
    expect(replace(content)).toEqual(content);
  });

  it('絵文字を、同じ幅の空きに置き換える。前後の文字の装飾は保つ', () => {
    expect(replace({ text: [{ text: '完了✅です', bold: true }, '👍'], style: 'p' })).toEqual({
      text: [
        { text: '完了', bold: true },
        box('✅', { bold: true }),
        { text: 'です', bold: true },
        box('👍'),
      ],
      style: 'p',
    });
  });

  it('見た目が1文字の並び（国旗・家族・囲み数字）は、まとめて1つにする', () => {
    expect(replace({ text: '🇯🇵👨‍👩‍👧1️⃣❤️' })).toEqual({
      text: [box('🇯🇵'), box('👨‍👩‍👧'), box('1️⃣'), box('❤️')],
    });
  });

  it('リスト・表・引用の中も置き換える', () => {
    const content = { stack: [{ ol: ['🎯'] }, { table: { widths: ['*'], body: [['a', '✅']] } }] };
    expect(replace(content)).toEqual({
      stack: [
        { ol: [{ text: [box('🎯')] }] },
        { table: { widths: ['*'], body: [['a', { text: [box('✅')] }]] } },
      ],
    });
  });

  it('幅の狭い文字は、半分の幅の空きにする', () => {
    const narrow = replaceMissingGlyphs({ text: 'Dvořák' }, font, () => 0.5);
    expect(narrow).toEqual({ text: ['Dvo', { ...box('ř'), text: '\u2002' }, 'ák'] });
  });

  it('見えない文字（ゼロ幅スペースなど）は取り除く', () => {
    expect(replace({ text: 'a\u200bb' })).toEqual({ text: ['a', 'b'] });
  });
});
