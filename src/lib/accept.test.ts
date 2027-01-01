import { expect, it } from 'vitest';
import { matchesAccept } from './accept';

it('拡張子か種類（MIME）のどちらかが合えば、受け付けるファイルとみなす', () => {
  const matches = (name: string, type: string, accept: string) => matchesAccept({ name, type }, accept);
  expect(matches('IMG_0001.HEIC', '', '.heic,.heif')).toBe(true);
  expect(matches('photo', 'image/png', 'image/png,image/jpeg')).toBe(true);
  expect(matches('a.pdf', 'application/pdf', '.zip')).toBe(false);
  expect(matches('noext', '', '.zip,application/pdf')).toBe(false);
});
