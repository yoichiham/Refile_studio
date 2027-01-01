import { describe, expect, it } from 'vitest';
import { LINK_COLOR, markdownToContent } from './markdown';
import { BORDER_WIDTH, CELL_PADDING, CONTENT_HEIGHT, CONTENT_WIDTH } from './page';

describe('markdownToContent', () => {
  it('見出しをレベル別 style 付きテキストにする', () => {
    expect(markdownToContent('# 見出し1')).toContainEqual({ text: '見出し1', style: 'h1' });
    expect(markdownToContent('### 見出し3')).toContainEqual({ text: '見出し3', style: 'h3' });
  });

  it('段落の強調を bold / italics の run にする', () => {
    const content = markdownToContent('これは **太字** と *斜体*');
    const para = content.find((c) => (c as { style?: string }).style === 'paragraph');
    expect(para).toEqual({
      text: ['これは ', { text: '太字', bold: true }, ' と ', { text: '斜体', italics: true }],
      style: 'paragraph',
    });
  });

  it('箇条書きを ul にする', () => {
    expect(markdownToContent('- a\n- b')).toContainEqual({ ul: ['a', 'b'], style: 'list' });
  });

  it('番号付きリストを ol にする', () => {
    expect(markdownToContent('1. a\n2. b')).toContainEqual({ ol: ['a', 'b'], style: 'list' });
  });

  it('途中で途切れた番号を、続きの番号から始める', () => {
    const lists = markdownToContent('1. a\n\n説明\n\n2. b').filter((c) => 'ol' in c);
    expect(lists).toEqual([
      { ol: ['a'], style: 'list' },
      { ol: ['b'], start: 2, style: 'list' },
    ]);
  });

  it('コードブロックを、背景つきの枠に入れる', () => {
    const [block] = markdownToContent('```\nconst x = 1;\n```');
    expect(block).toMatchObject({
      table: { body: [[{ text: 'const x = 1;', style: 'code' }]] },
      layout: 'codeBox',
    });
  });

  it('打ち消し線とリンクを残す', () => {
    const [paragraph] = markdownToContent('~~旧~~ [公式](https://example.com/) ~~[両方](https://a.jp)~~');
    const link = { color: LINK_COLOR, decoration: 'underline' };
    expect(paragraph.text).toEqual([
      { text: '旧', decoration: 'lineThrough' },
      ' ',
      { text: '公式', link: 'https://example.com/', ...link },
      ' ',
      { text: '両方', link: 'https://a.jp', ...link, decoration: ['underline', 'lineThrough'] },
    ]);
  });

  it('見出しへのリンクは、PDF の中でも飛べる', () => {
    const [paragraph, , second] = markdownToContent('[下へ](#例-1)\n\n# 例\n\n# 例');
    expect(second).toEqual({ text: '例', style: 'h1', id: 'heading-2' });
    expect(paragraph.text).toEqual([
      { text: '下へ', linkToDestination: 'heading-2', color: LINK_COLOR, decoration: 'underline' },
    ]);
  });

  it('開けないリンク先は、ただの文字にする', () => {
    expect(markdownToContent('[別の資料](./b.md)')).toEqual([{ text: '別の資料', style: 'paragraph' }]);
  });

  it('埋め込まれた画像は文の間に入れ、読み込まない画像は代わりの文字にする', () => {
    const source = 'data:image/png;base64,AAAA';
    const images = new Map([[source, { dataUrl: 'data:x', width: 100, height: 50 }]]);
    expect(markdownToContent(`前\n![点](${source})\n後`, images)).toEqual([
      { text: '前', style: 'paragraph' },
      { image: 'data:x', width: 75, style: 'image' },
      { text: '後', style: 'paragraph' },
    ]);
    expect(markdownToContent('![地図](https://example.com/map.png)')).toEqual([
      { text: '［画像: 地図］', style: 'paragraph' },
    ]);
  });

  it('大きな画像は、ページに収まる大きさにする', () => {
    const source = 'data:image/png;base64,AAAA';
    const widthOf = (width: number, height: number) => {
      const images = new Map([[source, { dataUrl: 'data:x', width, height }]]);
      return markdownToContent(`![](${source})`, images)[0].width as number;
    };
    expect(widthOf(4000, 1000)).toBeCloseTo(CONTENT_WIDTH);
    expect(widthOf(1000, 4000) * 4).toBeCloseTo(CONTENT_HEIGHT);
  });

  it('入れ子のリストは、前後の項目との間を空けない', () => {
    expect(markdownToContent('- 親\n  - 子')).toEqual([
      { ul: [{ stack: [{ text: '親' }, { ul: ['子'] }] }], style: 'list' },
    ]);
  });

  it('区切り線は本文の幅に収める', () => {
    const [line] = markdownToContent('---') as { canvas: { x2: number }[] }[];
    expect(line.canvas[0].x2).toBeCloseTo(CONTENT_WIDTH);
  });

  it('表を pdfmake table（ヘッダ太字）にする', () => {
    const content = markdownToContent('| A | B |\n| --- | --- |\n| 1 | 2 |');
    const table = content.find((c) => 'table' in (c as object)) as {
      table: { body: unknown[] };
    };
    expect(table.table.body).toEqual([
      [
        { text: 'A', bold: true },
        { text: 'B', bold: true },
      ],
      ['1', '2'],
    ]);
  });

  it('表の文字揃えを残し、幅は本文いっぱいにする', () => {
    const [content] = markdownToContent('| 項目 | 金額 |\n|:--|--:|\n| 交通費 | 24,000 |');
    const { body, widths } = content.table as { body: unknown[][]; widths: number[] };
    expect(body).toEqual([
      [
        { text: '項目', bold: true, alignment: 'left' },
        { text: '金額', bold: true, alignment: 'right' },
      ],
      [
        { text: '交通費', alignment: 'left' },
        { text: '24,000', alignment: 'right' },
      ],
    ]);
    const padding = 2 * (CELL_PADDING * 2) + 3 * BORDER_WIDTH;
    expect(widths[0] + widths[1] + padding).toBeCloseTo(CONTENT_WIDTH);
  });

  it('未対応記法を含んでも落ちず、内容を返す', () => {
    const content = markdownToContent('テキスト\n\n> 引用文');
    expect(content.length).toBeGreaterThan(0);
  });
});
