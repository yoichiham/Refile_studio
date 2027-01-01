import { BORDER_WIDTH, CELL_PADDING, FONT_SIZE, MARGIN } from './page';

const LINE_COLOR = '#cccccc';
const CODE_BACKGROUND = '#f4f4f5';
/** 英数字を全角のちょうど半分の幅にする。コードや罫線の表の縦の位置が揃う */
const HALF_WIDTH = ['hwid'];

const grid = {
  hLineWidth: () => BORDER_WIDTH,
  vLineWidth: () => BORDER_WIDTH,
  hLineColor: () => LINE_COLOR,
  vLineColor: () => LINE_COLOR,
  paddingLeft: () => CELL_PADDING,
  paddingRight: () => CELL_PADDING,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

/** 表の形で描くもののレイアウト。createPdf の第2引数で渡す。 */
export const tableLayouts = {
  /** 表：薄いグレーの罫線 */
  tableGrey: grid,
  /** コードブロック：薄いグレーの背景と枠 */
  codeBox: {
    ...grid,
    fillColor: () => CODE_BACKGROUND,
    paddingLeft: () => 10,
    paddingRight: () => 10,
    paddingTop: () => 7,
    paddingBottom: () => 7,
  },
  /** 引用：左の線だけ */
  quoteBar: {
    ...grid,
    hLineWidth: () => 0,
    vLineWidth: (i: number) => (i === 0 ? 2 : 0),
    paddingLeft: () => 10,
    paddingRight: () => 0,
    paddingTop: () => 2,
    paddingBottom: () => 0,
  },
};

/** A4縦・余白20mm・白黒基調のシンプルな文書定義を作る（SPEC §6.1）。 */
export function buildDocDefinition(content: unknown): Record<string, unknown> {
  return {
    pageSize: 'A4',
    pageMargins: [MARGIN, MARGIN, MARGIN, MARGIN],
    defaultStyle: { font: 'NotoSansJP', fontSize: FONT_SIZE, lineHeight: 1.4, color: '#1a1a1a' },
    content,
    styles: {
      h1: { fontSize: 22, bold: true, margin: [0, 14, 0, 8] },
      h2: { fontSize: 18, bold: true, margin: [0, 12, 0, 6] },
      h3: { fontSize: 15, bold: true, margin: [0, 10, 0, 5] },
      h4: { fontSize: 13, bold: true, margin: [0, 8, 0, 4] },
      h5: { fontSize: 12, bold: true, margin: [0, 6, 0, 3] },
      h6: { fontSize: 11, bold: true, color: '#555555', margin: [0, 6, 0, 3] },
      paragraph: { margin: [0, 0, 0, 8] },
      list: { margin: [0, 0, 0, 8] },
      table: { margin: [0, 4, 0, 10] },
      image: { margin: [0, 4, 0, 10] },
      code: {
        fontSize: 10,
        lineHeight: 1.15,
        color: '#222222',
        preserveLeadingSpaces: true,
        fontFeatures: HALF_WIDTH,
      },
      codeInline: { background: CODE_BACKGROUND, fontFeatures: HALF_WIDTH },
      blockquote: { color: '#555555', margin: [0, 4, 0, 8] },
    },
  };
}
