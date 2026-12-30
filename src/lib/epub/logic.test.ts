import { describe, expect, it } from 'vitest';
import {
  type EpubOptions,
  type EpubPage,
  assignSpreads,
  buildNav,
  buildOpf,
  buildPage,
  escapeXml,
  pagePaths,
} from './logic';

const tall = { width: 1000, height: 1500 };
const wide = { width: 2000, height: 1500 };

const page = (size = tall, type: EpubPage['type'] = 'jpeg'): EpubPage => ({ ...size, type });
const RTL: EpubOptions = { title: '1巻', direction: 'rtl', shifted: false, trim: false };
const BOOK = { uuid: '00000000-0000-4000-8000-000000000000', modified: '2026-12-30T01:02:03Z' };

const parse = (xml: string) => {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
};
const opf = (pages: EpubPage[], options: Partial<EpubOptions> = {}) => {
  const { direction, shifted } = { ...RTL, ...options };
  const spreads = assignSpreads(pages, direction, shifted);
  return parse(buildOpf(pages, spreads, { ...RTL, ...options }, BOOK));
};
const metaByName = (doc: Document, name: string) =>
  doc.querySelector(`meta[name="${name}"]`)?.getAttribute('content');
const metaByProperty = (doc: Document, property: string) =>
  doc.querySelector(`meta[property="${property}"]`)?.textContent;

describe('assignSpreads', () => {
  it('右開きは表紙のあと右から始める', () => {
    expect(assignSpreads([tall, tall, tall, tall], 'rtl', false)).toEqual([
      'center',
      'right',
      'left',
      'right',
    ]);
  });

  it('左開きは左から始める', () => {
    expect(assignSpreads([tall, tall, tall], 'ltr', false)).toEqual(['center', 'left', 'right']);
  });

  it('横長の画像は単独で表示し、次は開始側に戻す', () => {
    expect(assignSpreads([tall, tall, wide, tall, tall], 'rtl', false)).toEqual([
      'center',
      'right',
      'center',
      'right',
      'left',
    ]);
  });

  it('1ページずらすと2枚目が反対側になり、最初の横長の画像まで続く', () => {
    expect(assignSpreads([tall, tall, tall, tall, wide, tall], 'rtl', true)).toEqual([
      'center',
      'left',
      'right',
      'left',
      'center',
      'right',
    ]);
    expect(assignSpreads([tall, tall, tall], 'ltr', true)).toEqual(['center', 'right', 'left']);
  });

  it('正方形は1ページとして扱う', () => {
    expect(assignSpreads([tall, { width: 900, height: 900 }], 'rtl', false)[1]).toBe('right');
  });
});

describe('escapeXml', () => {
  it('XML の記号を置き換え、使えない文字を取り除く', () => {
    expect(escapeXml(`A&B <"'>`)).toBe('A&amp;B &lt;&quot;&apos;&gt;');
    expect(escapeXml('1\u0000巻\u000b\ufffe\ud800')).toBe('1巻');
    expect(escapeXml('𠮷野家')).toBe('𠮷野家');
  });
});

describe('pagePaths', () => {
  it('ZIP 内の名前を使わず連番にする', () => {
    expect(pagePaths(0, 'jpeg')).toEqual({ image: 'images/p0001.jpg', text: 'text/p0001.xhtml' });
    expect(pagePaths(999, 'png').image).toBe('images/p1000.png');
    expect(pagePaths(1, 'gif').image).toBe('images/p0002.gif');
  });
});

describe('buildOpf', () => {
  it('右開きの固定レイアウトとして書く', () => {
    const doc = opf([page(), page(), page()]);
    expect(metaByProperty(doc, 'rendition:layout')).toBe('pre-paginated');
    expect(metaByProperty(doc, 'rendition:spread')).toBe('landscape');
    expect(metaByProperty(doc, 'dcterms:modified')).toBe(BOOK.modified);
    expect(doc.querySelector('spine')?.getAttribute('page-progression-direction')).toBe('rtl');
    expect(doc.getElementsByTagName('dc:title')[0].textContent).toBe('1巻');
    expect(doc.getElementsByTagName('dc:language')[0].textContent).toBe('ja');
    expect(doc.getElementsByTagName('dc:identifier')[0].textContent).toBe(`urn:uuid:${BOOK.uuid}`);
  });

  it('ページを順に並べ、左右の指定を付ける', () => {
    const doc = opf([page(), page(), page()]);
    const items = new Map(
      [...doc.querySelectorAll('manifest item')].map((i) => [i.id, i.getAttribute('href')]),
    );
    const spine = [...doc.querySelectorAll('itemref')].map((ref) => [
      items.get(ref.getAttribute('idref')!),
      ref.getAttribute('properties'),
    ]);
    expect(spine).toEqual([
      ['text/p0001.xhtml', 'rendition:page-spread-center'],
      ['text/p0002.xhtml', 'page-spread-right'],
      ['text/p0003.xhtml', 'page-spread-left'],
    ]);
  });

  it('1枚目を表紙にし、画像の形式を正しく書く', () => {
    const doc = opf([page(tall, 'png'), page(), page(tall, 'gif')]);
    const images = [...doc.querySelectorAll('item[media-type^="image/"]')];
    expect(images.map((i) => i.getAttribute('media-type'))).toEqual([
      'image/png',
      'image/jpeg',
      'image/gif',
    ]);
    expect(images.map((i) => i.getAttribute('properties'))).toEqual(['cover-image', null, null]);
    expect(metaByName(doc, 'cover')).toBe(images[0].id);
    expect(doc.querySelector('item[properties="nav"]')?.getAttribute('href')).toBe('nav.xhtml');
  });

  it('Kindle 向けの情報を入れる', () => {
    const cover = page({ width: 800, height: 1200 });
    const doc = opf([cover, page(), page()]);
    expect(metaByName(doc, 'fixed-layout')).toBe('true');
    expect(metaByName(doc, 'book-type')).toBe('comic');
    expect(metaByName(doc, 'primary-writing-mode')).toBe('horizontal-rl');
    expect(metaByName(doc, 'original-resolution')).toBe('1000x1500');
    expect(metaByName(opf([cover]), 'original-resolution')).toBe('800x1200');
  });

  it('左開きにできる', () => {
    const doc = opf([page(), page()], { direction: 'ltr' });
    expect(doc.querySelector('spine')?.getAttribute('page-progression-direction')).toBe('ltr');
    expect(metaByName(doc, 'primary-writing-mode')).toBe('horizontal-lr');
    expect(doc.querySelectorAll('itemref')[1].getAttribute('properties')).toBe('page-spread-left');
  });

  it('タイトルに記号があっても壊れない', () => {
    const title = 'A&B <1> "巻"';
    expect(opf([page()], { title }).getElementsByTagName('dc:title')[0].textContent).toBe(title);
  });
});

describe('buildNav', () => {
  it('表紙と本編へのリンクを持つ', () => {
    const doc = parse(buildNav('A&B', 3));
    const links = [...doc.querySelectorAll('nav a')].map((a) => [
      a.getAttribute('href'),
      a.textContent,
    ]);
    expect(links).toEqual([
      ['text/p0001.xhtml', '表紙'],
      ['text/p0002.xhtml', '本編'],
    ]);
  });

  it('1枚だけなら表紙のみ', () => {
    expect(parse(buildNav('1巻', 1)).querySelectorAll('nav a')).toHaveLength(1);
  });
});

describe('buildPage', () => {
  it('画像の実寸を viewport に指定する', () => {
    const doc = parse(buildPage(page(wide, 'png'), 1, 'A&B'));
    expect(metaByName(doc, 'viewport')).toBe('width=2000, height=1500');
    expect(doc.querySelector('title')?.textContent).toBe('A&B');
    const img = doc.querySelector('img')!;
    expect(img.getAttribute('src')).toBe('../images/p0002.png');
    expect(img.getAttribute('alt')).toBe('2ページ');
  });
});
