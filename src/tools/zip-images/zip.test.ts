import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { bytesToBlob } from '../../lib/download';
import { moveItems, planNames } from './logic';
import { openZip } from './zip';

const date = new Date(Date.UTC(2024, 4, 3, 21, 15, 30));
async function makeZip(files: Record<string, number[]>, encodeFileName?: (n: string) => string) {
  const zip = new JSZip();
  for (const [name, bytes] of Object.entries(files)) {
    zip.file(name, new Uint8Array(bytes), { date, createFolders: false });
  }
  return zip.generateAsync({ type: 'blob', ...(encodeFileName && { encodeFileName }) });
}
const readBack = async (blob: Blob) => {
  const zip = await JSZip.loadAsync(blob);
  const out: Record<string, number[]> = {};
  for (const f of Object.values(zip.files)) out[f.name] = [...(await f.async('uint8array'))];
  return { out, zip };
};

it('Shift_JIS のフォルダ名を読め、UTF-8 で書き出す', async () => {
  const blob = await makeZip({ 'DIR/1.jpg': [1], 'DIR/2.jpg': [2] }, (n) =>
    n.replace('DIR', '\x96\x9f\x89\xe6'),
  );
  const zip = await openZip(blob);
  expect(zip.dir).toBe('漫画/');
  const order = moveItems(
    zip.images.map((i) => i.path),
    ['漫画/1.jpg'],
    '漫画/2.jpg',
    'after',
  );
  const { out } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(out).toEqual({ '漫画/1.jpg': [2], '漫画/2.jpg': [1] });
});

it('バイト列と更新日時を保ち、画像以外を残し、管理ファイルを除く', async () => {
  const blob = await makeZip({
    '1.jpg': [1, 255, 0],
    '2.jpg': [2],
    'readme.txt': [3],
    'Thumbs.db': [4],
  });
  const zip = await openZip(blob);
  const order = ['2.jpg', '1.jpg'];
  const { out, zip: result } = await readBack(
    await zip.build(order, planNames(zip.images, order).names),
  );
  expect(out).toEqual({ '1.jpg': [2], '2.jpg': [1, 255, 0], 'readme.txt': [3] });
  expect(result.files['2.jpg'].date).toEqual(date);
});

it('区切りが \\ の ZIP は / に直して書き出す', async () => {
  const zip = await openZip(
    await makeZip({ 'ch\\1.jpg': [1], 'ch\\2.jpg': [2], 'ch\\memo.txt': [3] }),
  );
  const order = ['ch\\2.jpg', 'ch\\1.jpg'];
  const { out } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(Object.keys(out).sort()).toEqual(['ch/1.jpg', 'ch/2.jpg', 'ch/memo.txt']);
});

it('パスワード付き・破損・画像なしを区別する', async () => {
  const bytes = await new JSZip().file('1.jpg', 'x').generateAsync({ type: 'uint8array' });
  // セントラルディレクトリ（PK\x01\x02）の +8 バイト目、bit 0 が暗号化フラグ
  const central = bytes.findIndex((_, i) => [0x50, 0x4b, 1, 2].every((b, k) => bytes[i + k] === b));
  bytes[central + 8] |= 1;
  await expect(openZip(bytesToBlob(bytes, 'application/zip'))).rejects.toThrow(
    'パスワードで保護されたZIPは操作できません',
  );
  await expect(openZip(new Blob(['x']))).rejects.toThrow('ファイルを読み込めませんでした');
  await expect(openZip(await makeZip({ 'a.txt': [1] }))).rejects.toThrow(
    'ZIPの中に画像が見つかりませんでした',
  );
});
