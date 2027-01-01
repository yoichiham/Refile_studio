import { releaseCanvas } from '../../lib/image';

/** 1文字分の画素数。印刷しても粗く見えない大きさ */
const EM = 128;
// 1文字分の画像の範囲。文字の大きさを1として、ベースラインから上と下
const ABOVE = 1.1;
const BELOW = 0.3;
/** 全角文字の中心。ベースラインからの高さ */
const MIDDLE = 0.38;
/** プレビューと同じ、ブラウザの標準の書体で描く（絵文字はブラウザが絵文字用の書体を選ぶ） */
const FONT_FAMILY = 'sans-serif';
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20e3/u;

/** pdfmake が組版した文字（内部の形のうち、使うところだけ）。独自に付けた glyph も残っている */
interface Inline {
  x: number;
  width: number;
  fontSize: number;
  color: string;
  font: { name?: string };
  glyph?: string;
}

interface Line {
  x: number;
  y: number;
  inlines: Inline[];
  getAscenderHeight: () => number;
}

/** pdfmake が返す PDFKit の文書（使うところだけ）。 */
export interface PdfKitDocument {
  _pdfMakePages: { items: { type: string; item: Line }[] }[];
  switchToPage: (index: number) => void;
  image: (src: string, x: number, y: number, size: { width: number; height: number }) => void;
  on: {
    (event: 'data', listener: (chunk: Uint8Array) => void): void;
    (event: 'end', listener: () => void): void;
    (event: 'error', listener: (error: unknown) => void): void;
  };
  end: () => void;
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width);
  canvas.height = Math.ceil(height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas を初期化できませんでした');
  return { canvas, context };
}

/** 文字の幅（全角1文字を1とする）。 */
export function glyphWidth(glyph: string): number {
  const { context } = createCanvas(1, 1);
  context.font = `${EM}px ${FONT_FAMILY}`;
  return context.measureText(glyph).width / EM;
}

/** 1文字を、幅 width（全角1文字を1とする）の透明な画像に描く。 */
function drawGlyph({ glyph = '', color, font }: Inline, width: number): string {
  const { canvas, context } = createCanvas(EM * width, EM * (ABOVE + BELOW));
  const weight = font.name?.includes('Bold') ? 'bold ' : '';
  const setSize = (size: number) => {
    context.font = `${weight}${size}px ${FONT_FAMILY}`;
    return context.measureText(glyph);
  };
  // 絵文字は全角より大きい書体が多いため、枠に収まる大きさに縮める
  const natural = setSize(EM).width;
  const metrics = setSize(EM * Math.min(1, canvas.width / natural));
  let baseline = EM * ABOVE;
  if (EMOJI.test(glyph)) {
    // 書体によって上下の位置が違うため、まわりの文字の中心に合わせる
    const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = metrics;
    baseline += (up - down) / 2 - EM * MIDDLE;
  }
  context.fillStyle = color;
  context.textAlign = 'center';
  context.fillText(glyph, canvas.width / 2, baseline);
  const url = canvas.toDataURL('image/png');
  releaseCanvas(canvas);
  return url;
}

/** replaceMissingGlyphs が空けておいた場所に、元の文字を画像で描く。end() の前に呼ぶ。 */
export function paintGlyphs(doc: PdfKitDocument): void {
  const images = new Map<string, string>();
  doc._pdfMakePages.forEach((page, index) => {
    doc.switchToPage(index);
    for (const { type, item: line } of page.items) {
      if (type !== 'line') continue;
      const baseline = line.y + line.getAscenderHeight();
      for (const inline of line.inlines) {
        if (!inline.glyph) continue;
        const { x, width, fontSize, glyph, color, font } = inline;
        const ratio = width / fontSize;
        const key = [glyph, color, font.name, ratio.toFixed(2)].join('|');
        const image = images.get(key) ?? drawGlyph(inline, ratio);
        images.set(key, image);
        doc.image(image, line.x + x, baseline - fontSize * ABOVE, {
          width,
          height: fontSize * (ABOVE + BELOW),
        });
      }
    }
  });
}
