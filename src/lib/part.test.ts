import { describe, expect, it } from 'vitest';
import { PART_LOAD_ERROR, PartLoadError, loadPart } from './part';

describe('loadPart', () => {
  it('読み込めた部品をそのまま返す', async () => {
    await expect(loadPart(async () => ({ answer: 42 }))).resolves.toEqual({ answer: 42 });
  });

  it('読み込めなければ、再読み込みを案内するエラーにする', async () => {
    const cause = new TypeError('Failed to fetch dynamically imported module');
    const failed = loadPart(async () => {
      throw cause;
    });
    await expect(failed).rejects.toBeInstanceOf(PartLoadError);
    await expect(failed).rejects.toMatchObject({ message: PART_LOAD_ERROR, cause });
  });
});
