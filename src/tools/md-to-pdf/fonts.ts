import { readCodePoints } from './glyphs';
import type { PdfKitDocument } from './paintGlyphs';

/** pdfmake インスタンス（UMD のため型は緩く扱う）。 */
export interface PdfMakeLike {
  vfs?: Record<string, string>;
  fonts?: Record<string, unknown>;
  createPdf: (
    doc: unknown,
    tableLayouts?: unknown,
  ) => { getStream: (options: { bufferPages: boolean }) => PdfKitDocument };
}

/** 登録したフォントにある文字のコードポイント */
let fontReady: Promise<ReadonlySet<number>> | null = null;

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function fetchFont(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error('フォントの読み込みに失敗しました');
  return res.arrayBuffer();
}

/**
 * Noto Sans JP を vfs に動的登録する（SPEC §6.4 / §9-1）。
 * フォントはバンドルせず public/fonts から fetch し、一度だけ登録する。
 * フォントにある文字のコードポイントを返す（太字も同じ文字を持つ）。
 */
export function ensureJapaneseFont(pdfMake: PdfMakeLike): Promise<ReadonlySet<number>> {
  if (!fontReady) {
    fontReady = (async () => {
      const base = import.meta.env.BASE_URL;
      const [regular, bold] = await Promise.all([
        fetchFont(`${base}fonts/NotoSansJP-Regular.ttf`),
        fetchFont(`${base}fonts/NotoSansJP-Bold.ttf`),
      ]);
      pdfMake.vfs = {
        ...(pdfMake.vfs ?? {}),
        'NotoSansJP-Regular.ttf': arrayBufferToBase64(regular),
        'NotoSansJP-Bold.ttf': arrayBufferToBase64(bold),
      };
      pdfMake.fonts = {
        NotoSansJP: {
          normal: 'NotoSansJP-Regular.ttf',
          bold: 'NotoSansJP-Bold.ttf',
          italics: 'NotoSansJP-Regular.ttf',
          bolditalics: 'NotoSansJP-Bold.ttf',
        },
      };
      return readCodePoints(regular);
    })().catch((e) => {
      fontReady = null; // 失敗したら次回再試行できるようにする
      throw e;
    });
  }
  return fontReady;
}
