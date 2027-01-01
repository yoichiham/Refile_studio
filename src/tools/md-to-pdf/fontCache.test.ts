import { describe, expect, it, vi } from 'vitest';
import { fontUrls, shouldAutoPrefetch, prefetchJapaneseFont } from './fontCache';

describe('fontUrls', () => {
  it('相対 base（./）でのフォントURL', () => {
    expect(fontUrls('./')).toEqual([
      './fonts/NotoSansJP-Regular.ttf',
      './fonts/NotoSansJP-Bold.ttf',
    ]);
  });

  it('リポジトリ名を含む固定 base でのフォントURL', () => {
    expect(fontUrls('/Refile_studio/')).toEqual([
      '/Refile_studio/fonts/NotoSansJP-Regular.ttf',
      '/Refile_studio/fonts/NotoSansJP-Bold.ttf',
    ]);
  });
});

describe('shouldAutoPrefetch', () => {
  it('Save-Data 有効なら取得しない', () => {
    expect(shouldAutoPrefetch({ saveData: true, effectiveType: '4g' })).toBe(false);
  });

  it('回線種別が 2g なら取得しない', () => {
    expect(shouldAutoPrefetch({ saveData: false, effectiveType: '2g' })).toBe(false);
  });

  it('回線種別が slow-2g なら取得しない', () => {
    expect(shouldAutoPrefetch({ saveData: false, effectiveType: 'slow-2g' })).toBe(false);
  });

  it('回線種別が 4g なら取得する', () => {
    expect(shouldAutoPrefetch({ saveData: false, effectiveType: '4g' })).toBe(true);
  });

  it('Network Information API 非対応（undefined）なら取得する', () => {
    expect(shouldAutoPrefetch(undefined)).toBe(true);
  });
});

describe('prefetchJapaneseFont', () => {
  it('Service Worker がまだ動いていなくても、オフライン用の置き場に保存する', async () => {
    const addAll = vi.fn(async () => {});
    const open = vi.fn(async () => ({ addAll }));
    vi.stubGlobal('caches', { open });
    await prefetchJapaneseFont();
    vi.unstubAllGlobals();
    expect(open).toHaveBeenCalledWith('fonts-cache');
    expect(addAll).toHaveBeenCalledWith(fontUrls(import.meta.env.BASE_URL));
  });
});
