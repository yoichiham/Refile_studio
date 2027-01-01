/** テスト用：HEIC の入れ物（box の入れ子）を組み立てる。画像の中身は持たない。 */
export const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));
export const u16 = (n: number) => [(n >> 8) & 255, n & 255];
export const u32 = (n: number) => [...u16(n >>> 16), ...u16(n & 0xffff)];

const box = (type: string, body: number[]) => [...u32(body.length + 8), ...ascii(type), ...body];

interface HeicOptions {
  /** Exif を meta の中（idat）に置く */
  inIdat?: boolean;
  /** 色の情報（colr の中身）。並べた順に入れる */
  colors?: number[][];
}

/** Exif を持つ HEIC。item 1 が画像、item 2 が Exif。 */
export function heic(exif: number[], { inIdat = false, colors = [] }: HeicOptions = {}): Uint8Array {
  const infe = (id: number, type: string) =>
    box('infe', [2, 0, 0, 0, ...u16(id), 0, 0, ...ascii(type), 0]);
  const ftyp = box('ftyp', ascii('heic'));
  const build = (exifAt: number) => {
    const item = (id: number, method: number, at: number, length: number) => [
      ...u16(id),
      ...u16(method),
      ...u16(0),
      ...u16(1),
      ...u32(at),
      ...u32(length),
    ];
    const iloc = box('iloc', [
      ...[1, 0, 0, 0, 0x44, 0x00],
      ...u16(2),
      ...item(1, 0, 0, 4),
      ...item(2, inIdat ? 1 : 0, inIdat ? 2 : exifAt, exif.length),
    ]);
    const iinf = box('iinf', [0, 0, 0, 0, ...u16(2), ...infe(1, 'hvc1'), ...infe(2, 'Exif')]);
    const idat = inIdat ? box('idat', [5, 5, ...exif]) : [];
    const ipco = box('ipco', colors.flatMap((color) => box('colr', color)));
    const iprp = box('iprp', ipco);
    return [...ftyp, ...box('meta', [0, 0, 0, 0, ...iinf, ...iloc, ...iprp, ...idat])];
  };
  const headLength = build(0).length;
  const mdat = inIdat ? [] : box('mdat', [1, 2, 3, ...exif]);
  return new Uint8Array([...build(headLength + 8 + 3), ...mdat]);
}
