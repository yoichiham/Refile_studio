import { loadJSZip } from '../jszip';
import { inspectImage, prepareImage } from './image';
import {
  CONTAINER_XML,
  type EpubOptions,
  type EpubPage,
  assignSpreads,
  buildNav,
  buildOpf,
  buildPage,
  pagePaths,
} from './logic';
import { hasTrim, matchSpreads } from './trim';

const EPUB_MIME = 'application/epub+zip';
export const EPUB_BUILD_ERROR = 'EPUB の作成に失敗しました';

export interface EpubSource {
  /** 失敗したときに示すファイル名 */
  name: string;
  read: () => Promise<Blob>;
}

export interface EpubProgress {
  /** inspect は余白を調べる段階、build は本に入れる段階 */
  phase: 'inspect' | 'build';
  done: number;
  total: number;
}

/** 「12 / 200 ページ」の形の進み具合。 */
export function progressLabel({ phase, done, total }: EpubProgress): string {
  return `${phase === 'inspect' ? '余白を確認中 ' : ''}${done} / ${total} ページ`;
}

/** 0〜1 の進み具合。余白を切るときは全ページを2回読むため、調べる段階を前半とする。 */
export function progressRatio({ phase, done, total }: EpubProgress, trim: boolean): number {
  const ratio = done / total;
  if (!trim) return ratio;
  return phase === 'inspect' ? ratio / 2 : 0.5 + ratio / 2;
}

/**
 * 画像を渡された順に1枚1ページで並べた、固定レイアウトの EPUB 3 を作る。
 * 読めない画像があれば、ページが抜けた本を作らずに失敗する。
 * onPage は1枚進むたびに呼ぶ（枚数の多い本で進み具合を見せるため）。
 */
export async function buildEpub(
  sources: readonly EpubSource[],
  options: EpubOptions,
  onPage?: (progress: EpubProgress) => void,
): Promise<Blob> {
  const total = sources.length;
  const inspected = options.trim ? await planPages(sources, options, onPage) : null;

  const JSZip = await loadJSZip();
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
    const { bytes, ...page } = await readImage(source, (image) =>
      prepareImage(image, inspected?.trims[index]),
    );
    const paths = pagePaths(index, page.type);
    add(`OEBPS/${paths.image}`, bytes);
    add(`OEBPS/${paths.text}`, buildPage(page, index, options.title));
    pages.push(page);
    onPage?.({ phase: 'build', done: pages.length, total });
  }

  add('OEBPS/nav.xhtml', buildNav(options.title, pages.length));
  add(
    'OEBPS/package.opf',
    buildOpf(pages, inspected?.spreads ?? spreadsOf(pages, options), options, {
      uuid: crypto.randomUUID(),
      // EPUB の決まりで、秒までの UTC で書く
      modified: new Date().toISOString().replace(/\.\d+Z$/, 'Z'),
    }),
  );
  try {
    return await zip.generateAsync({ type: 'blob', mimeType: EPUB_MIME, compression: 'STORE' });
  } catch (cause) {
    // メモリ不足などで起きる。英語のエラーを画面に出さない
    throw new Error(EPUB_BUILD_ERROR, { cause });
  }
}

function spreadsOf(sizes: readonly { width: number; height: number }[], options: EpubOptions) {
  return assignSpreads(sizes, options.direction, options.shifted);
}

/**
 * 全ページを調べ、見開きの割り当てと切り落とす量（undefined は切らない）を決める。
 * 割り当ては切る前の寸法で決める。切ると、横長の画像が縦長に変わることがあるため。
 */
async function planPages(
  sources: readonly EpubSource[],
  options: EpubOptions,
  onPage?: (progress: EpubProgress) => void,
) {
  const pages: Awaited<ReturnType<typeof inspectImage>>[] = [];
  for (const source of sources) {
    pages.push(await readImage(source, inspectImage));
    onPage?.({ phase: 'inspect', done: pages.length, total: sources.length });
  }
  const spreads = spreadsOf(pages, options);
  const margins = matchSpreads(
    pages.map((page) => page.margins),
    pages,
    spreads,
    options.direction,
  );
  // 表紙は切らない。白地の表紙が多く、本棚での見え方も変わるため
  const trims = margins.map((m, index) => (index > 0 && m && hasTrim(m) ? m : undefined));
  return { spreads, trims };
}

async function readImage<T>(source: EpubSource, process: (image: Blob) => Promise<T>): Promise<T> {
  try {
    return await process(await source.read());
  } catch (cause) {
    throw new Error(`${source.name} を読み込めないため、EPUB を作成できませんでした`, { cause });
  }
}
