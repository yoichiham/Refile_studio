import { prepareImage } from './image';
import {
  CONTAINER_XML,
  type EpubOptions,
  type EpubPage,
  buildNav,
  buildOpf,
  buildPage,
  pagePaths,
} from './logic';

const EPUB_MIME = 'application/epub+zip';

export interface EpubSource {
  /** 失敗したときに示すファイル名 */
  name: string;
  read: () => Promise<Blob>;
}

/**
 * 画像を渡された順に1枚1ページで並べた、固定レイアウトの EPUB 3 を作る。
 * 読めない画像があれば、ページが抜けた本を作らずに失敗する。
 */
export async function buildEpub(
  sources: readonly EpubSource[],
  options: EpubOptions,
): Promise<Blob> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  // フォルダの項目を作らせない。mimetype が先頭の項目でなくなるのを防ぐため
  const add = (path: string, data: string | Uint8Array) =>
    zip.file(path, data, { createFolders: false });

  // EPUB の決まりで、mimetype は先頭に無圧縮で置く
  add('mimetype', EPUB_MIME);
  add('META-INF/container.xml', CONTAINER_XML);

  const pages: EpubPage[] = [];
  // 同時に開くとメモリを圧迫するため、1枚ずつ読む
  for (const [index, source] of sources.entries()) {
    const { bytes, ...page } = await readPage(source);
    const paths = pagePaths(index, page.type);
    add(`OEBPS/${paths.image}`, bytes);
    add(`OEBPS/${paths.text}`, buildPage(page, index, options.title));
    pages.push(page);
  }

  add('OEBPS/nav.xhtml', buildNav(options.title, pages.length));
  add(
    'OEBPS/package.opf',
    buildOpf(pages, options, {
      uuid: crypto.randomUUID(),
      // EPUB の決まりで、秒までの UTC で書く
      modified: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    }),
  );
  return zip.generateAsync({ type: 'blob', mimeType: EPUB_MIME, compression: 'STORE' });
}

async function readPage(source: EpubSource) {
  try {
    return await prepareImage(await source.read());
  } catch (cause) {
    throw new Error(`${source.name} を読み込めないため、EPUB を作成できませんでした`, { cause });
  }
}
