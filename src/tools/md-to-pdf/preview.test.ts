import { describe, expect, it } from 'vitest';
import { renderPreview } from './preview';

const dom = (markdown: string) => {
  const root = document.createElement('div');
  root.innerHTML = renderPreview(markdown).html;
  return root;
};

describe('renderPreview', () => {
  it('外部の画像は読み込まず、代わりの文字を出す', () => {
    const preview = renderPreview('![地図](https://example.com/map.png?q=secret)');
    expect(preview.skippedImages).toBe(true);
    const root = dom('![地図](https://example.com/map.png?q=secret) ![](a.png)');
    expect(root.querySelector('img')).toBeNull();
    expect(root.innerHTML).not.toContain('example.com');
    expect(root.textContent).toBe('［画像: 地図］ ［画像］\n');
  });

  it('文書に埋め込まれた画像は表示する', () => {
    const source = 'data:image/png;base64,AAAA';
    expect(dom(`![点](${source})`).querySelector('img')).toHaveAttribute('src', source);
    expect(renderPreview(`![点](${source})`).skippedImages).toBe(false);
  });

  it('外部へのリンクは別のタブで開く', () => {
    const link = dom('[公式](https://example.com/)').querySelector('a');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('見出しへのリンクは残し、開けない相対パスはリンクにしない', () => {
    expect(dom('[下へ](#a)').querySelector('a')).toHaveAttribute('href', '#a');
    expect(dom('[別の資料](./b.md)').querySelector('a')).not.toHaveAttribute('href');
  });

  it('改行はそのまま改行になる', () => {
    expect(dom('a\nb').querySelector('br')).not.toBeNull();
  });
});
