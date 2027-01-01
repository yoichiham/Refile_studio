/** mm → pt（pdfmake の単位） */
const MM = 72 / 25.4;

/** 用紙は A4 縦、余白は上下左右 20mm（SPEC §6.1）。単位はすべて pt */
export const MARGIN = 20 * MM;
export const CONTENT_WIDTH = 595.28 - MARGIN * 2;
export const CONTENT_HEIGHT = 841.89 - MARGIN * 2;
export const FONT_SIZE = 11;

/** 表の枠線の太さと、左右それぞれの余白 */
export const BORDER_WIDTH = 0.5;
export const CELL_PADDING = 6;
