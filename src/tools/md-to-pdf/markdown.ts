import MarkdownIt from 'markdown-it';
import type Token from 'markdown-it/lib/token.mjs';
import { anchorName, createSlugger, isWebLink } from './anchors';
import { type EmbeddedImage, imageNote } from './images';
import { BORDER_WIDTH, CELL_PADDING, CONTENT_HEIGHT, CONTENT_WIDTH, FONT_SIZE } from './page';
import { columnWidths, textWidth } from './tableWidths';

const md = new MarkdownIt(); // 既定プリセット（table・打ち消し線 有効）

export const LINK_COLOR = '#1a56db';
/** リストの記号と引用の線の分だけ、中身が狭くなる幅（pt） */
const INDENT = 24;
/** 表のセルに入れる画像の最大幅（pt） */
const CELL_IMAGE_WIDTH = 100;
/** 1px を何 pt にするか（CSS と同じ 96dpi） */
const PX = 0.75;

type Run = string | ({ text: string } & Record<string, unknown>);
// pdfmake のコンテンツ要素。厳密な型より読みやすさ優先で緩めに扱う。
type Content = Record<string, unknown>;

interface Context {
  images: ReadonlyMap<string, EmbeddedImage>;
  /** 見出しの名前（#まとめ）→ PDF の中での目印 */
  anchors: ReadonlyMap<string, string>;
  /** 見出しの開始トークン → PDF の中での目印。リンクされている見出しだけ */
  headingIds: ReadonlyMap<Token, string>;
}

const plainText = (token: Token) =>
  md.renderer.renderInlineAsText(token.children ?? [], md.options, {});

/** リンク先を pdfmake の指定にする。開けないリンクなら null（ただの文字になる）。 */
function linkTo(href: string, anchors: Context['anchors']): Content | null {
  if (isWebLink(href)) return { link: href, color: LINK_COLOR };
  const id = anchors.get(anchorName(href) ?? '');
  return id ? { linkToDestination: id, color: LINK_COLOR } : null;
}

/** インライントークンを、pdfmake の run と画像の並びに変換する。 */
function inlinePieces(token: Token, context: Context): (Run | EmbeddedImage)[] {
  const pieces: (Run | EmbeddedImage)[] = [];
  let bold = 0;
  let italics = 0;
  let struck = 0;
  let link: Content | null = null;

  const push = (text: string, props: Content = {}) => {
    const decoration = [...(link ? ['underline'] : []), ...(struck ? ['lineThrough'] : [])];
    const all = {
      ...(bold && { bold: true }),
      ...(italics && { italics: true }),
      ...link,
      ...(decoration.length > 0 && {
        decoration: decoration.length === 1 ? decoration[0] : decoration,
      }),
      ...props,
    };
    pieces.push(Object.keys(all).length > 0 ? { text, ...all } : text);
  };

  for (const child of token.children ?? []) {
    switch (child.type) {
      case 'text':
        if (child.content) push(child.content);
        break;
      case 'code_inline':
        push(child.content, { style: 'codeInline' });
        break;
      case 'strong_open':
        bold += 1;
        break;
      case 'strong_close':
        bold -= 1;
        break;
      case 'em_open':
        italics += 1;
        break;
      case 'em_close':
        italics -= 1;
        break;
      case 's_open':
        struck += 1;
        break;
      case 's_close':
        struck -= 1;
        break;
      case 'link_open':
        link = linkTo(child.attrGet('href') ?? '', context.anchors);
        break;
      case 'link_close':
        link = null;
        break;
      case 'image': {
        const image = context.images.get(child.attrGet('src') ?? '');
        if (image) pieces.push(image);
        else push(imageNote(plainText(child)));
        break;
      }
      case 'softbreak':
      case 'hardbreak':
        pieces.push('\n');
        break;
      default:
        break;
    }
  }
  return pieces;
}

/** 単一プレーン run なら文字列に畳む。 */
function collapse(runs: Run[]): Run | Run[] {
  return runs.length === 1 && typeof runs[0] === 'string' ? runs[0] : runs;
}

/** 画像を、置ける幅とページの高さに収まる大きさで置く。 */
function imageBlock({ dataUrl, width, height }: EmbeddedImage, available: number): Content {
  const fit = Math.min(width * PX, available, (CONTENT_HEIGHT * width) / height);
  return { image: dataUrl, width: fit, style: 'image' };
}

/** 1段落分の文字をブロックにする。pdfmake は文中に画像を置けないため、画像の前後で分ける。 */
function textBlocks(token: Token, context: Context, width: number, props: Content = {}): Content[] {
  const blocks: Content[] = [];
  let runs: Run[] = [];
  const flush = () => {
    // 画像との間の改行は、分けたことで要らなくなる
    if (runs[0] === '\n') runs.shift();
    if (runs[runs.length - 1] === '\n') runs.pop();
    if (runs.length > 0) blocks.push({ text: collapse(runs), ...props });
    runs = [];
  };
  for (const piece of inlinePieces(token, context)) {
    if (typeof piece === 'object' && 'dataUrl' in piece) {
      flush();
      blocks.push(imageBlock(piece as EmbeddedImage, width));
    } else {
      runs.push(piece as Run);
    }
  }
  flush();
  return blocks.length > 0 ? blocks : [{ text: '', ...props }];
}

/** リスト項目・表セル用。文字だけならその文字を、画像を含むなら縦に並べたものを返す。 */
function asCell(blocks: Content[]): Run | Content {
  if (blocks.length > 1 || !('text' in blocks[0])) return { stack: blocks };
  const text = blocks[0].text as Run | Run[];
  return Array.isArray(text) ? { text } : text;
}

function findClose(tokens: Token[], start: number, open: string, close: string): number {
  let depth = 0;
  for (let i = start; i < tokens.length; i += 1) {
    if (tokens[i].type === open) depth += 1;
    else if (tokens[i].type === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return tokens.length - 1;
}

function parseListItem(inner: Token[], context: Context, width: number): unknown {
  // 単一段落のみの項目はインラインを直接セル化（ul: ['a'] の形にする）
  if (inner.length === 3 && inner[0].type === 'paragraph_open') {
    return asCell(textBlocks(inner[1], context, width));
  }
  const blocks = parseBlocks(inner, context, width);
  // 項目の間を空けないリスト（hidden はその印）では、入れ子のリストの後ろも空けない
  if (inner[0]?.hidden) {
    for (const block of blocks) if (block.style === 'list') delete block.style;
  }
  return { stack: blocks };
}

function parseTable(tokens: Token[], context: Context, width: number): Content {
  const body: unknown[][] = [];
  const wanted: number[] = [];
  tokens.forEach((token, i) => {
    if (token.type === 'tr_open') body.push([]);
    if (token.type !== 'th_open' && token.type !== 'td_open') return;
    const row = body[body.length - 1];
    const column = row.length;
    const cell = asCell(textBlocks(tokens[i + 1], context, CELL_IMAGE_WIDTH));
    const isHeader = token.type === 'th_open';
    const alignment = /text-align:(\w+)/.exec(token.attrGet('style') ?? '')?.[1];
    const needsObject = isHeader || alignment;
    row.push(
      needsObject
        ? {
            ...(typeof cell === 'string' ? { text: cell } : cell),
            ...(isHeader && { bold: true }),
            ...(alignment && { alignment }),
          }
        : cell,
    );
    const hasImage = typeof cell === 'object' && 'stack' in cell;
    const cellWidth = hasImage ? CELL_IMAGE_WIDTH : textWidth(plainText(tokens[i + 1])) * FONT_SIZE;
    // 見積もりが少し足りなくても折り返さないよう、半文字分の余裕を足す
    wanted[column] = Math.max(wanted[column] ?? 0, cellWidth + FONT_SIZE / 2);
  });
  const columns = wanted.length;
  const available = width - columns * CELL_PADDING * 2 - (columns + 1) * BORDER_WIDTH;
  return {
    table: { headerRows: 1, widths: columnWidths(wanted, Math.max(available, columns)), body },
    layout: 'tableGrey',
    style: 'table',
  };
}

function parseBlocks(tokens: Token[], context: Context, width: number): Content[] {
  const content: Content[] = [];
  let i = 0;
  while (i < tokens.length) {
    const t = tokens[i];
    switch (t.type) {
      case 'heading_open': {
        const blocks = textBlocks(tokens[i + 1], context, width, { style: t.tag });
        const id = context.headingIds.get(t);
        if (id) blocks[0].id = id;
        content.push(...blocks);
        i += 3;
        break;
      }
      case 'paragraph_open':
        // 項目の間を空けないリスト（hidden はその印）では、段落の後ろも空けない
        content.push(
          ...textBlocks(tokens[i + 1], context, width, t.hidden ? {} : { style: 'paragraph' }),
        );
        i += 3;
        break;
      case 'fence':
      case 'code_block':
        content.push({
          table: {
            widths: ['*'],
            body: [[{ text: t.content.replace(/\n$/, ''), style: 'code' }]],
          },
          layout: 'codeBox',
          style: 'table',
        });
        i += 1;
        break;
      case 'bullet_list_open':
      case 'ordered_list_open': {
        const ordered = t.type === 'ordered_list_open';
        const closeIdx = findClose(tokens, i, t.type, t.type.replace('open', 'close'));
        const items: unknown[] = [];
        i += 1;
        while (i < closeIdx) {
          const itemClose = findClose(tokens, i, 'list_item_open', 'list_item_close');
          items.push(parseListItem(tokens.slice(i + 1, itemClose), context, width - INDENT));
          i = itemClose + 1;
        }
        i = closeIdx + 1;
        const start = t.attrGet('start');
        content.push({
          ...(ordered ? { ol: items } : { ul: items }),
          ...(start !== null && { start: Number(start) }),
          style: 'list',
        });
        break;
      }
      case 'table_open': {
        const closeIdx = findClose(tokens, i, 'table_open', 'table_close');
        content.push(parseTable(tokens.slice(i, closeIdx), context, width));
        i = closeIdx + 1;
        break;
      }
      case 'blockquote_open': {
        const closeIdx = findClose(tokens, i, 'blockquote_open', 'blockquote_close');
        const stack = parseBlocks(tokens.slice(i + 1, closeIdx), context, width - INDENT);
        content.push({
          table: { widths: ['*'], body: [[{ stack }]] },
          layout: 'quoteBar',
          style: 'blockquote',
        });
        i = closeIdx + 1;
        break;
      }
      case 'hr':
        content.push({
          canvas: [
            { type: 'line', x1: 0, y1: 0, x2: width, y2: 0, lineWidth: 0.5, lineColor: '#cccccc' },
          ],
          margin: [0, 6, 0, 6],
        });
        i += 1;
        break;
      default:
        i += 1;
        break;
    }
  }
  return content;
}

/** 文書の中で使われている画像の src を返す。 */
export function imageSources(markdown: string): string[] {
  return md
    .parse(markdown, {})
    .flatMap((token) => token.children ?? [])
    .filter((child) => child.type === 'image')
    .map((child) => child.attrGet('src') ?? '');
}

/** リンクされている見出しに、PDF の中での目印を付ける。 */
function findAnchors(tokens: Token[]): Pick<Context, 'anchors' | 'headingIds'> {
  const linked = new Set(
    tokens
      .flatMap((token) => token.children ?? [])
      .filter((child) => child.type === 'link_open')
      .map((child) => anchorName(child.attrGet('href') ?? '')),
  );
  const anchors = new Map<string, string>();
  const headingIds = new Map<Token, string>();
  const slug = createSlugger();
  let count = 0;
  tokens.forEach((token, i) => {
    if (token.type !== 'heading_open') return;
    count += 1;
    const name = slug(plainText(tokens[i + 1]));
    if (!linked.has(name)) return;
    anchors.set(name, `heading-${count}`);
    headingIds.set(token, `heading-${count}`);
  });
  return { anchors, headingIds };
}

/**
 * Markdown 文字列を pdfmake のコンテンツ配列へ変換する（SPEC §6.1 / §9-1）。
 * images は、読み込んだ画像（imageSources で調べた src ごと）。ないものは代わりの文字になる。
 */
export function markdownToContent(
  markdown: string,
  images: Context['images'] = new Map(),
): Content[] {
  const tokens = md.parse(markdown, {});
  return parseBlocks(tokens, { images, ...findAnchors(tokens) }, CONTENT_WIDTH);
}
