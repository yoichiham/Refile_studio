import { ByteReader } from './byteReader';
import { findHeifExif } from './heif';

/** 写真に埋め込まれた情報（Exif）のうち、このアプリで使うもの。 */
export interface PhotoInfo {
  /** 表示の向き（Exif の Orientation、1〜8）。1 はそのまま表示 */
  orientation: number;
  /** 撮影日時（'2024:08:15 10:20:30' の形）。なければ null */
  takenAt: string | null;
}

/** 変換する画面に出す、付加情報の扱いの説明。 */
export const PHOTO_INFO_NOTE = '撮影日時は引き継ぎます。位置情報などは残しません。';

const TAG_ORIENTATION = 0x0112;
const TAG_EXIF_IFD = 0x8769;
const TAG_EXIF_VERSION = 0x9000;
const TAG_TAKEN_AT = 0x9003;

const TAKEN_AT_FORMAT = /^(?!0000)\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/;
const PNG_SIGNATURE_LENGTH = 8;
const EXIF_PREFIX = 'Exif\0\0';

/** 画像（JPEG / PNG / WebP / HEIC）から、向きと撮影日時を読む。なければ既定の値を返す。 */
export function readPhotoInfo(bytes: Uint8Array): PhotoInfo {
  const none: PhotoInfo = { orientation: 1, takenAt: null };
  try {
    const exif = findExif(new ByteReader(bytes));
    return exif ? parseTiff(exif) : none;
  } catch {
    // 途中で切れているなど。付加情報が読めないだけなので、画像の処理は止めない
    return none;
  }
}

/** Exif の中身（TIFF 形式）を取り出す。 */
function findExif(file: ByteReader): Uint8Array | null {
  if (file.length < 12) return null;
  if (file.u16(0) === 0xffd8) return findInJpeg(file);
  if (file.u32(0) === 0x89504e47) return findInPng(file);
  if (file.text(0, 4) === 'RIFF' && file.text(8, 4) === 'WEBP') return findInWebp(file);
  if (file.text(4, 4) === 'ftyp') return findHeifExif(file);
  return null;
}

function stripPrefix(exif: Uint8Array): Uint8Array {
  const reader = new ByteReader(exif);
  return exif.length > 6 && reader.text(0, 6) === EXIF_PREFIX ? exif.subarray(6) : exif;
}

function findInJpeg(file: ByteReader): Uint8Array | null {
  let at = 2;
  while (at + 4 <= file.length && file.u8(at) === 0xff) {
    const marker = file.u8(at + 1);
    if (marker === 0xda) return null; // ここから先は画像の中身
    const length = file.u16(at + 2);
    if (marker === 0xe1 && length >= 8 && file.text(at + 4, 6) === EXIF_PREFIX) {
      return file.slice(at + 10, length - 8);
    }
    at += 2 + length;
  }
  return null;
}

function findInPng(file: ByteReader): Uint8Array | null {
  let at = PNG_SIGNATURE_LENGTH;
  while (at + 8 <= file.length) {
    const length = file.u32(at);
    if (file.text(at + 4, 4) === 'eXIf') return file.slice(at + 8, length);
    at += 12 + length;
  }
  return null;
}

/** WebP の中身を区切り（チャンク）ごとに読む。長さだけはリトルエンディアンで書かれている。 */
function* webpChunks(bytes: Uint8Array) {
  const file = new ByteReader(bytes, true);
  let at = 12;
  while (at + 8 <= file.length) {
    const length = file.u32(at + 4);
    // 奇数の長さのときは、詰め物が1バイト入る
    const end = Math.min(at + 8 + length + (length % 2), file.length);
    yield { type: file.text(at, 4), body: file.slice(at + 8, length), whole: bytes.subarray(at, end) };
    at = end;
  }
}

function findInWebp(file: ByteReader): Uint8Array | null {
  for (const { type, body } of webpChunks(file.bytes)) {
    if (type === 'EXIF') return stripPrefix(body);
  }
  return null;
}

function parseTiff(tiff: Uint8Array): PhotoInfo {
  const order = new ByteReader(tiff).text(0, 2);
  if (order !== 'II' && order !== 'MM') return { orientation: 1, takenAt: null };
  const file = new ByteReader(tiff, order === 'II');
  /** 表（IFD）から番号の一致する項目を探し、その値が書かれている位置を返す */
  const find = (ifd: number, tag: number): number | null => {
    const count = file.u16(ifd);
    for (let i = 0; i < count; i += 1) {
      const at = ifd + 2 + i * 12;
      if (file.u16(at) === tag) return at + 8;
    }
    return null;
  };

  const main = file.u32(4);
  const orientationAt = find(main, TAG_ORIENTATION);
  const orientation = orientationAt === null ? 1 : file.u16(orientationAt);
  const exifAt = find(main, TAG_EXIF_IFD);
  const takenAtAt = exifAt === null ? null : find(file.u32(exifAt), TAG_TAKEN_AT);
  const takenAt = takenAtAt === null ? '' : file.text(file.u32(takenAtAt), 19);
  return {
    orientation: orientation >= 1 && orientation <= 8 ? orientation : 1,
    takenAt: TAKEN_AT_FORMAT.test(takenAt) ? takenAt : null,
  };
}

/* ---------- 書き込み ---------- */

const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));

function u32(value: number, little = false): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, little);
  return bytes;
}

/** 撮影日時だけを持つ Exif を作る。位置情報や機種名は入れない。 */
function buildTiff(takenAt: string): Uint8Array {
  const tiff = new Uint8Array(76);
  const view = new DataView(tiff.buffer);
  const entry = (at: number, tag: number, type: number, count: number, value: number) => {
    view.setUint16(at, tag);
    view.setUint16(at + 2, type);
    view.setUint32(at + 4, count);
    view.setUint32(at + 8, value);
  };
  tiff.set(ascii('MM\0*'));
  view.setUint32(4, 8);
  view.setUint16(8, 1);
  entry(10, TAG_EXIF_IFD, 4, 1, 26);
  view.setUint16(26, 2);
  entry(28, TAG_EXIF_VERSION, 7, 4, 0x30323332); // "0232"
  entry(40, TAG_TAKEN_AT, 2, 20, 56);
  tiff.set(ascii(`${takenAt}\0`), 56);
  return tiff;
}

/**
 * 変換後の画像に、元の写真の撮影日時を入れる。
 * Canvas で書き出すと付加情報がすべて消えるため、日時だけを戻す（位置情報は戻さない）。
 */
export async function withTakenAt(blob: Blob, takenAt: string | null): Promise<Blob> {
  if (!takenAt) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const parts = insertTiff(blob.type, bytes, buildTiff(takenAt));
  return parts ? new Blob(parts, { type: blob.type }) : blob;
}

type Bytes = Uint8Array<ArrayBuffer>;

function insertTiff(type: string, bytes: Bytes, tiff: Uint8Array): BlobPart[] | null {
  const concat = (...parts: Uint8Array[]) => parts.map((part) => new Uint8Array(part));
  if (type === 'image/jpeg') {
    // 先頭の JFIF の見出しは、決まりで一番前に置く。その直後に入れる
    const file = new ByteReader(bytes);
    const at = file.u16(2) === 0xffe0 ? 4 + file.u16(4) : 2;
    const body = concat(ascii(EXIF_PREFIX), tiff);
    const length = 2 + EXIF_PREFIX.length + tiff.length;
    const head = new Uint8Array([0xff, 0xe1, length >> 8, length & 255]);
    return [bytes.subarray(0, at), head, ...body, bytes.subarray(at)];
  }
  if (type === 'image/png') {
    const at = PNG_SIGNATURE_LENGTH + 12 + new ByteReader(bytes).u32(PNG_SIGNATURE_LENGTH); // IHDR の直後
    const typed = new Uint8Array([...ascii('eXIf'), ...tiff]);
    return [
      bytes.subarray(0, at),
      ...concat(u32(tiff.length), typed, u32(crc32(typed))),
      bytes.subarray(at),
    ];
  }
  if (type === 'image/webp') {
    const chunks = [...webpChunks(bytes)];
    const extended = chunks[0].type === 'VP8X' ? chunks[0].whole : extendedHeader(chunks[0]);
    const head = new Uint8Array(extended);
    head[8] |= 0x08; // Exif を持つ印
    const images = chunks.filter((chunk) => chunk.type !== 'VP8X').map((chunk) => chunk.whole);
    const body = concat(head, ...images, ascii('EXIF'), u32(tiff.length, true), tiff);
    const length = 4 + body.reduce((sum, part) => sum + part.length, 0);
    return concat(ascii('RIFF'), u32(length, true), ascii('WEBP'), ...body);
  }
  return null;
}

/** 付加情報を持たない形の WebP に付ける見出し（大きさと透過の有無を書く）。 */
function extendedHeader({ type, body }: { type: string; body: Uint8Array }): Uint8Array {
  const file = new ByteReader(body, true);
  const lossless = type === 'VP8L';
  const packed = lossless ? file.u32(1) : 0;
  const width = lossless ? (packed & 0x3fff) + 1 : file.u16(6) & 0x3fff;
  const height = lossless ? ((packed >>> 14) & 0x3fff) + 1 : file.u16(8) & 0x3fff;
  const hasAlpha = ((packed >>> 28) & 1) === 1;
  const header = new Uint8Array(18);
  header.set(ascii('VP8X'));
  header.set(u32(10, true), 4);
  header[8] = hasAlpha ? 0x10 : 0;
  header.set(u32(width - 1, true).subarray(0, 3), 12);
  header.set(u32(height - 1, true).subarray(0, 3), 15);
  return header;
}

/** PNG の検査値（CRC-32）。 */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
