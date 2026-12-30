/** 読む向き。rtl は右開き（漫画・縦書き）、ltr は左開き。 */
export type ReadingDirection = 'rtl' | 'ltr';

/** 見開きでの位置。center は単独で表示する。 */
export type PageSpread = 'center' | 'left' | 'right';

/** EPUB にそのまま入れられ、古いアプリでも表示できる画像の形式。 */
export type EpubImageType = 'jpeg' | 'png' | 'gif';

export interface EpubOptions {
  title: string;
  direction: ReadingDirection;
  /** 見開きの組み合わせを1ページずらす */
  shifted: boolean;
  /** 余白を切り落とす */
  trim: boolean;
}

export interface EpubPage {
  width: number;
  height: number;
  type: EpubImageType;
}

const EXTENSIONS: Record<EpubImageType, string> = { jpeg: 'jpg', png: 'png', gif: 'gif' };

/**
 * 左右は接頭辞なしで書く。EPUB 3.3 では `rendition:` 付きと同じ意味で、
 * 接頭辞なしのほうが古いアプリでも通じる。center には接頭辞なしの書き方が当初なかった。
 */
const SPREAD_PROPERTIES: Record<PageSpread, string> = {
  center: 'rendition:page-spread-center',
  left: 'page-spread-left',
  right: 'page-spread-right',
};

/**
 * 見開きの左右を1ページずつ割り当てる。
 * 表紙と横長の画像（見開き1枚とみなす）は単独にし、横長の次は開始側から始め直す。
 * shifted は表紙の直後を反対側から始める。取り込み方で白ページの有無が違うのを補うため。
 */
export function assignSpreads(
  pages: readonly { width: number; height: number }[],
  direction: ReadingDirection,
  shifted: boolean,
): PageSpread[] {
  const start: PageSpread = direction === 'rtl' ? 'right' : 'left';
  const other: PageSpread = direction === 'rtl' ? 'left' : 'right';
  let next = shifted ? other : start;
  return pages.map(({ width, height }, index) => {
    if (index === 0) return 'center';
    if (width > height) {
      next = start;
      return 'center';
    }
    const current = next;
    next = current === start ? other : start;
    return current;
  });
}

const XML_ENTITIES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** XML 1.0 で使える文字か。制御文字・片割れのサロゲートなどは、置き換えても書けない。 */
function isXmlChar(char: string): boolean {
  const code = char.codePointAt(0)!;
  if (code < 0x20) return code === 0x9 || code === 0xa || code === 0xd;
  return !(code >= 0xd800 && code <= 0xdfff) && code !== 0xfffe && code !== 0xffff;
}

export function escapeXml(text: string): string {
  return [...text]
    .filter(isXmlChar)
    .map((char) => XML_ENTITIES[char] ?? char)
    .join('');
}

function pageNumber(index: number): string {
  return String(index + 1).padStart(4, '0');
}

function textPath(index: number): string {
  return `text/p${pageNumber(index)}.xhtml`;
}

/** ページの画像と XHTML の置き場所（OEBPS からの相対パス）。日本語名による不具合を避けて連番にする。 */
export function pagePaths(index: number, type: EpubImageType): { image: string; text: string } {
  return { image: `images/p${pageNumber(index)}.${EXTENSIONS[type]}`, text: textPath(index) };
}

export const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/package.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

/** 書誌情報とページ順。name 形式の meta は Kindle 向けで、他のアプリでは無視される。 */
export function buildOpf(
  pages: readonly EpubPage[],
  spreads: readonly PageSpread[],
  options: Pick<EpubOptions, 'title' | 'direction'>,
  book: { uuid: string; modified: string },
): string {
  const { title, direction } = options;
  // 表紙だけ大きさの違う本が多いため、本編の寸法を代表にする
  const body = pages[1] ?? pages[0];

  const manifest = pages.map(({ type }, index) => {
    const number = pageNumber(index);
    const { image, text } = pagePaths(index, type);
    const cover = index === 0 ? ' properties="cover-image"' : '';
    return `    <item id="image-${number}" href="${image}" media-type="image/${type}"${cover}/>
    <item id="page-${number}" href="${text}" media-type="application/xhtml+xml"/>`;
  });
  const spine = spreads.map(
    (spread, index) =>
      `    <itemref idref="page-${pageNumber(index)}" properties="${SPREAD_PROPERTIES[spread]}"/>`,
  );

  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="book-id" xml:lang="ja">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="book-id">urn:uuid:${book.uuid}</dc:identifier>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:language>ja</dc:language>
    <meta property="dcterms:modified">${book.modified}</meta>
    <meta property="rendition:layout">pre-paginated</meta>
    <meta property="rendition:orientation">auto</meta>
    <meta property="rendition:spread">landscape</meta>
    <meta name="cover" content="image-${pageNumber(0)}"/>
    <meta name="fixed-layout" content="true"/>
    <meta name="book-type" content="comic"/>
    <meta name="original-resolution" content="${body.width}x${body.height}"/>
    <meta name="primary-writing-mode" content="horizontal-${direction === 'rtl' ? 'rl' : 'lr'}"/>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${manifest.join('\n')}
  </manifest>
  <spine page-progression-direction="${direction}">
${spine.join('\n')}
  </spine>
</package>
`;
}

/** 目次。章の区切りは分からないため、表紙と本編の先頭だけを載せる。 */
export function buildNav(title: string, pageCount: number): string {
  const entries = ['表紙', '本編']
    .slice(0, pageCount)
    .map((label, index) => `        <li><a href="${textPath(index)}">${label}</a></li>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ja" lang="ja">
  <head>
    <meta charset="UTF-8"/>
    <title>${escapeXml(title)}</title>
  </head>
  <body>
    <nav epub:type="toc">
      <h1>目次</h1>
      <ol>
${entries.join('\n')}
      </ol>
    </nav>
  </body>
</html>
`;
}

/** 画像1枚を全面に置いたページ。 */
export function buildPage(page: EpubPage, index: number, title: string): string {
  const { width, height, type } = page;
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ja" lang="ja">
  <head>
    <meta charset="UTF-8"/>
    <title>${escapeXml(title)}</title>
    <meta name="viewport" content="width=${width}, height=${height}"/>
    <style>
      html, body { margin: 0; padding: 0; width: ${width}px; height: ${height}px; }
      img { display: block; width: ${width}px; height: ${height}px; }
    </style>
  </head>
  <body>
    <img src="../${pagePaths(index, type).image}" alt="${index + 1}ページ"/>
  </body>
</html>
`;
}
