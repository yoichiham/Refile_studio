import { describe, expect, it } from 'vitest';
import { anchorName, createSlugger } from './anchors';

describe('createSlugger', () => {
  it('GitHub と同じ規則で、見出しからリンク先の名前を作る', () => {
    const slug = createSlugger();
    expect(slug('まとめ')).toBe('まとめ');
    expect(slug('1. Getting Started!')).toBe('1-getting-started');
    expect(slug('料金（税込）🎯')).toBe('料金税込');
  });

  it('同じ見出しが続いたら、2つ目から番号を付ける', () => {
    const slug = createSlugger();
    expect([slug('例'), slug('例'), slug('例')]).toEqual(['例', '例-1', '例-2']);
  });
});

describe('anchorName', () => {
  it('文書の中へのリンクだけ、行き先の名前を返す', () => {
    expect(anchorName('#%E3%81%BE%E3%81%A8%E3%82%81')).toBe('まとめ');
    expect(anchorName('#Getting-Started')).toBe('getting-started');
    expect(anchorName('https://example.com/#a')).toBeNull();
    expect(anchorName('#%E3')).toBeNull();
  });
});
