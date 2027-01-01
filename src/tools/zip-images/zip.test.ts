import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';
import { bytesToBlob } from '../../lib/download';
import { loadJSZip } from '../../lib/jszip';
import { PART_LOAD_ERROR, PartLoadError } from '../../lib/part';
import { moveItems } from '../../lib/reorder/logic';
import { planNames } from './logic';
import { TEST_DATE, makeZip, readBack } from './testZip';
import { openZip } from './zip';

vi.mock('../../lib/jszip', async (original) => {
  const actual = await original<typeof import('../../lib/jszip')>();
  return { loadJSZip: vi.fn(actual.loadJSZip) };
});

it('部品を読み込めないときは、ファイルのせいにしない', async () => {
  vi.mocked(loadJSZip).mockRejectedValueOnce(new PartLoadError());
  await expect(openZip(await makeZip({ '1.jpg': [1] }))).rejects.toThrow(PART_LOAD_ERROR);
});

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
  expect(result.files['2.jpg'].date).toEqual(TEST_DATE);
});

it('区切りが \\ の ZIP は / に直して書き出す', async () => {
  const zip = await openZip(
    await makeZip({ 'ch\\1.jpg': [1], 'ch\\2.jpg': [2], 'ch\\memo.txt': [3] }),
  );
  const order = ['ch\\2.jpg', 'ch\\1.jpg'];
  const { out } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(Object.keys(out).sort()).toEqual(['ch/1.jpg', 'ch/2.jpg', 'ch/memo.txt']);
});

it('同じ名前のファイルが複数ある ZIP は、片方を黙って捨てずに断る', async () => {
  const blob = await makeZip({ '1.jpg': [1], '2.jpg': [2] }, (n) => n.replace('2', '1'));
  await expect(openZip(blob)).rejects.toThrow(
    'ZIPの中に同じ名前のファイルが複数あるため操作できません',
  );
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
