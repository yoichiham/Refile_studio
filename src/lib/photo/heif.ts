import { ByteReader } from './byteReader';

interface Box {
  type: string;
  start: number;
  end: number;
}

/** HEIC の箱（box）を並び順に読む。 */
function* boxes(file: ByteReader, from: number, to: number): Generator<Box> {
  let at = from;
  while (at + 8 <= to) {
    let size = file.u32(at);
    let head = 8;
    if (size === 1) {
      size = file.uint(at + 8, 8);
      head = 16;
    } else if (size === 0) {
      size = to - at; // 最後まで続く
    }
    if (size < head) return;
    yield { type: file.text(at + 4, 4), start: at + head, end: Math.min(at + size, to) };
    at += size;
  }
}

function findBox(file: ByteReader, parent: Box | undefined, type: string): Box | undefined {
  return parent && [...boxes(file, parent.start, parent.end)].find((box) => box.type === type);
}

/** 画像の構成を書いた箱（meta）の中。先頭の4バイトは版の番号なので飛ばす。 */
function metaBox(file: ByteReader): Box | undefined {
  const meta = findBox(file, { type: '', start: 0, end: file.length }, 'meta');
  return meta && { ...meta, start: meta.start + 4 };
}

/** Exif の中身（TIFF 形式）を取り出す。 */
export function findHeifExif(file: ByteReader): Uint8Array | null {
  const meta = metaBox(file);
  const iinf = findBox(file, meta, 'iinf');
  const iloc = findBox(file, meta, 'iloc');
  if (!iinf || !iloc) return null;

  const id = findExifItem(file, iinf);
  if (id === null) return null;
  const place = locateItem(file, iloc, id);
  if (!place) return null;
  const idat = place.method === 1 ? findBox(file, meta, 'idat') : undefined;
  if (place.method > 1 || (place.method === 1 && !idat)) return null;

  const payload = file.slice(place.offset + (idat?.start ?? 0), place.length);
  // 先頭の4バイトは、TIFF が始まる位置（見出し "Exif" の長さ）
  return payload.subarray(4 + new ByteReader(payload).u32(0));
}

function findExifItem(file: ByteReader, iinf: Box): number | null {
  const wideCount = file.u8(iinf.start) > 0;
  for (const entry of boxes(file, iinf.start + (wideCount ? 8 : 6), iinf.end)) {
    if (entry.type !== 'infe') continue;
    const version = file.u8(entry.start);
    if (version < 2) continue;
    const wideId = version > 2;
    const typeAt = entry.start + 4 + (wideId ? 4 : 2) + 2;
    if (file.text(typeAt, 4) === 'Exif') {
      return wideId ? file.u32(entry.start + 4) : file.u16(entry.start + 4);
    }
  }
  return null;
}

function locateItem(file: ByteReader, iloc: Box, id: number) {
  const version = file.u8(iloc.start);
  const sizes = file.u16(iloc.start + 4);
  const [offsetSize, lengthSize, baseSize] = [sizes >> 12, (sizes >> 8) & 15, (sizes >> 4) & 15];
  const indexSize = version > 0 ? sizes & 15 : 0;
  const wide = version > 1;
  let at = iloc.start + 6;
  const read = (size: number) => {
    const value = size === 2 ? file.u16(at) : file.uint(at, size);
    at += size;
    return value;
  };
  const count = read(wide ? 4 : 2);
  for (let i = 0; i < count; i += 1) {
    const itemId = read(wide ? 4 : 2);
    const method = version > 0 ? read(2) & 15 : 0;
    read(2); // data_reference_index
    const base = read(baseSize);
    const extents = read(2);
    for (let n = 0; n < extents; n += 1) {
      read(indexSize);
      const offset = base + read(offsetSize);
      const length = read(lengthSize);
      // Exif が分割されて置かれることは、実際の写真ではない
      if (itemId === id) return { method, offset, length };
    }
  }
  return null;
}

/**
 * 色域が Display P3 の写真か。iPhone の写真はこれにあたる。
 * 変換部品は画素の値をそのまま返すため、知らずに表示すると色がくすむ。
 */
export function isDisplayP3(bytes: Uint8Array): boolean {
  try {
    const file = new ByteReader(bytes);
    if (bytes.length < 12 || file.text(4, 4) !== 'ftyp') return false;
    const properties = findBox(file, findBox(file, metaBox(file), 'iprp'), 'ipco');
    if (!properties) return false;
    const colors = [...boxes(file, properties.start, properties.end)]
      .filter((box) => box.type === 'colr')
      .map((box) => ({ kind: file.text(box.start, 4), start: box.start, end: box.end }));
    const profiles = colors.filter(({ kind }) => kind === 'prof' || kind === 'rICC');
    if (profiles.length > 0) {
      // 名前は UTF-16 で入っているため、間の 0 を除いて探す
      return profiles.some(({ start, end }) =>
        file.text(start, end - start).replaceAll('\0', '').includes('Display P3'),
      );
    }
    // プロファイルがなければ番号で書かれている（12 が Display P3）
    return colors.some(({ kind, start }) => kind === 'nclx' && file.u16(start + 4) === 12);
  } catch {
    return false;
  }
}
