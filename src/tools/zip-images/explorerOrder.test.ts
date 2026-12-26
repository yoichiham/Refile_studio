import { describe, expect, it } from 'vitest';
import { compareLikeExplorer } from './explorerOrder';

// Windows 11 のエクスプローラー（StrCmpLogicalW）で実測された並び。
// 出典: https://github.com/files-community/Files/pull/19386
const MEASURED_ON_WINDOWS: Record<string, string> = {
  枝番: '1.txt · 1-1.txt · 1-2.txt · 1-10.txt · 2.txt · 10.txt',
  コピー: 'report - Copy.txt · report (2).txt · report (10).txt · report.txt',
  フォルダ名: 'New folder · New folder (2) · New folder (10)',
  区切り:
    'a b · a.b · a_b · ab · a-b · co_op · coop · co-op · file 1 · file_1 · file_2 · file1 · file-1 · file-10',
  数字と先頭の0:
    'IMG_0002.jpg · IMG_0010.jpg · IMG_10.jpg · photo001.jpg · photo01.jpg · Photo1.jpg · photo1.png · photo2.jpg · photo10.jpg',
  日付と版:
    '2024.1 · 2024.9 · 2024.10 · 2024-09-01 · 2024-9-01 · 2024-10-01 · v1.0.9 · v1.0.10 · v2 · v10',
  ドット: 'ch.1 · ch.1.5 · ch.2 · ch.10 · v1.2 · v1.9 · v1.9.1 · v1.10',
  先頭の記号: '.env · .gitignore · _notes · ~temp · 0 · -dash · README · Readme.md',
  その他の記号:
    '#notes · $dollar · &co · (draft) · @home · [archive] · +plus · =equal · a#b · a&b · a(b) · a[b] · a+b · a=b',
  アポストロフィ: "it s · its · it's · o neil · oneil · o'neil · rocknroll · rock'n'roll",
};

describe('compareLikeExplorer', () => {
  it.each(Object.entries(MEASURED_ON_WINDOWS))('Windows の実測と同じ順に並べる: %s', (_, list) => {
    const expected = list.split(' · ');
    expect([...expected].reverse().sort(compareLikeExplorer)).toEqual(expected);
  });

  it('全角の記号も半角と同じ位置に並べる', () => {
    const expected = ['119（2）.jpg', '119.jpg', '119＿2.jpg', '120.jpg'];
    expect([...expected].reverse().sort(compareLikeExplorer)).toEqual(expected);
  });
});
