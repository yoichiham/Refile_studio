/** 変換せずに、そのまま EPUB や PDF へ入れられる可能性のある形式。 */
export type SniffedImageType = 'jpeg' | 'png' | 'gif';

const SIGNATURES: [SniffedImageType, number[]][] = [
  ['jpeg', [0xff, 0xd8, 0xff]],
  ['png', [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  ['gif', [0x47, 0x49, 0x46, 0x38]],
];

/**
 * 画像の形式を中身で見分ける。拡張子と中身が違うファイルがあり、
 * 形式を間違えて書くと EPUB や PDF が壊れるため。null はそれ以外の形式（変換が必要）。
 */
export function sniffImageType(bytes: Uint8Array): SniffedImageType | null {
  const match = SIGNATURES.find(([, signature]) => signature.every((b, i) => bytes[i] === b));
  return match ? match[0] : null;
}
