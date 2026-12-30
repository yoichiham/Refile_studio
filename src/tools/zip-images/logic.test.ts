import { describe, expect, it } from 'vitest';
import {
  type MoveSide,
  type ZipContents,
  type ZipImage,
  classifyEntries,
  dropSide,
  moveItems,
  outputZipName,
  parseMove,
  pickAnchor,
  planNames,
  validateZipFile,
  listFiles,
  titleFromZipName,
} from './logic';

const ok = (r: ZipContents | { error: string }) => {
  if ('error' in r) throw new Error(r.error);
  return r;
};

describe('validateZipFile', () => {
  it('拡張子で判定し、大文字も許可する', () => {
    expect(validateZipFile({ name: 'a.ZIP', size: 1 })).toBeNull();
    expect(validateZipFile({ name: 'a.rar', size: 1 })).toBe('ZIP ファイルを選択してください');
  });
  it('500MB ちょうどは許可し、超過はエラー', () => {
    expect(validateZipFile({ name: 'a.zip', size: 500 * 1024 * 1024 })).toBeNull();
    expect(validateZipFile({ name: 'a.zip', size: 500 * 1024 * 1024 + 1 })).toBe(
      'ファイルサイズは500MB以下にしてください',
    );
  });
});

describe('classifyEntries', () => {
  it('エクスプローラーと同じ自然順に並べ、番号を読み取る', () => {
    const { dir, images } = ok(
      classifyEntries(['b/10.jpg', 'b/page_001.png', 'b/2.JPG', 'b/cover.jpg']),
    );
    expect(dir).toBe('b/');
    expect(images.map((i) => [i.name, i.stem, i.ext, i.number])).toEqual([
      ['2.JPG', '2', '.JPG', 2],
      ['10.jpg', '10', '.jpg', 10],
      ['cover.jpg', 'cover', '.jpg', null],
      ['page_001.png', 'page_001', '.png', 1],
    ]);
  });
  it('枝番の記号や先頭の 0 も Windows の順に並べ、ZIP 内の格納順に左右されない', () => {
    const expected = [
      '001.jpg',
      '1.jpg',
      '119 (2).jpg',
      '119(2).jpg',
      '119.jpg',
      '119_2.jpg',
      '119-2.jpg',
      '120.jpg',
      'か.jpg',
      'が.jpg',
    ];
    const names = (input: string[]) => ok(classifyEntries(input)).images.map((i) => i.name);
    expect(names([...expected])).toEqual(expected);
    expect(names([...expected].reverse())).toEqual(expected);
  });
  it('区切りの違いだけで同じ名前になるファイルがあればエラー', () => {
    expect(classifyEntries(['ch/1.jpg', 'ch\\memo.txt', 'ch/memo.txt'])).toEqual({
      error: 'ZIPの中に同じ名前のファイルが複数あるため操作できません',
    });
  });
  it('000 は 0 番、99999 を超える数字は番号なしとして扱う', () => {
    const { images } = ok(classifyEntries(['000.jpg', '20261226.jpg']));
    expect(images.map((i) => i.number)).toEqual([0, null]);
  });
  it('OS の管理ファイルを除き、画像以外は others に残す', () => {
    const r = ok(
      classifyEntries([
        'a/1.jpg',
        'a/Thumbs.db',
        'a/desktop.ini',
        '.DS_Store',
        '__MACOSX/a/._1.jpg',
        'a/._1.jpg',
        'a/2.heic',
        'readme.txt',
      ]),
    );
    expect(r.images.map((i) => i.name)).toEqual(['1.jpg']);
    expect(r.others).toEqual(['a/2.heic', 'readme.txt']);
  });
  it('区切りが \\ でも同じフォルダとして扱う', () => {
    const r = ok(classifyEntries(['ch\\1.jpg', 'ch/2.jpg']));
    expect(r.dir).toBe('ch/');
    expect(r.images.map((i) => i.path)).toEqual(['ch\\1.jpg', 'ch/2.jpg']);
  });
  it('画像なし・複数フォルダ・1001 枚はエラー', () => {
    expect(classifyEntries(['readme.txt'])).toEqual({
      error: 'ZIPの中に画像が見つかりませんでした',
    });
    expect(classifyEntries(['a/1.jpg', 'b/1.jpg'])).toEqual({
      error: '画像が複数のフォルダに分かれているZIPには対応していません',
    });
    const many = Array.from({ length: 1001 }, (_, i) => `${i}.jpg`);
    expect(classifyEntries(many)).toEqual({ error: '一度に処理できるのは1000件までです' });
    expect('error' in classifyEntries(many.slice(0, 1000))).toBe(false);
  });
});

const pad = (n: number) => String(n).padStart(3, '0');
const seq = (from: number, to: number) =>
  ok(classifyEntries(Array.from({ length: to - from + 1 }, (_, i) => `${pad(from + i)}.jpg`)))
    .images;
const paths = (images: readonly ZipImage[]) => images.map((i) => i.path);

describe('parseMove', () => {
  const images = seq(0, 120);
  it('単独・範囲・カンマ・全角を受け付ける', () => {
    expect(parseMove('100', '119', images)).toEqual({ moved: ['100.jpg'], target: '119.jpg' });
    expect(parseMove('１００－１０２', '１１９', images)).toEqual({
      moved: ['100.jpg', '101.jpg', '102.jpg'],
      target: '119.jpg',
    });
    expect(parseMove('0,5', '3', images)).toEqual({
      moved: ['000.jpg', '005.jpg'],
      target: '003.jpg',
    });
  });
  it.each([
    ['', '1'],
    ['1', ''],
    ['abc', '1'],
    ['1', '2-3'],
    ['5-1', '9'],
    ['100000', '1'],
  ])('形式が不正（%s → %s）', (s, t) => {
    expect(parseMove(s, t, images)).toEqual({
      error: '番号の形式が正しくありません（例: 100 または 100-102）',
    });
  });
  it('空白で区切った数字を 1 つの番号につなげない', () => {
    const error = '番号の形式が正しくありません（例: 100 または 100-102）';
    expect(parseMove('1 2', '5', images)).toEqual({ error });
    expect(parseMove('1　2', '5', images)).toEqual({ error });
    expect(parseMove('5', '1 2', images)).toEqual({ error });
    expect(parseMove(' 1 - 3 , 5 ', '9', images)).toEqual({
      moved: ['001.jpg', '002.jpg', '003.jpg', '005.jpg'],
      target: '009.jpg',
    });
  });
  it('存在しない番号を具体的に示す', () => {
    const gap = images.filter((i) => i.number !== 101);
    expect(parseMove('100-102', '119', gap)).toEqual({ error: '101番の画像はありません' });
    expect(parseMove('100', '500', images)).toEqual({ error: '500番の画像はありません' });
  });
  it('同じ番号が複数あれば動かさない', () => {
    const dup = ok(classifyEntries(['a_100.jpg', 'b_100.jpg', 'a_119.jpg'])).images;
    expect(parseMove('100', '119', dup)).toEqual({
      error: '100番の画像が複数あります。ドラッグで動かしてください',
    });
  });
  it('移動先が動かす画像に含まれるとエラー', () => {
    expect(parseMove('100-119', '110', images)).toEqual({
      error: '移動先には、動かす画像以外の番号を指定してください',
    });
  });
});

describe('moveItems', () => {
  const order = ['a', 'b', 'c', 'd', 'e'];
  it('前後どちらの方向にも動かせる', () => {
    expect(moveItems(order, ['b'], 'd', 'after')).toEqual(['a', 'c', 'd', 'b', 'e']);
    expect(moveItems(order, ['d'], 'b', 'before')).toEqual(['a', 'd', 'b', 'c', 'e']);
  });
  it('複数枚は今の並び順のまま動く', () => {
    expect(moveItems(['c', 'a', 'b', 'd'], ['a', 'c'], 'd', 'after')).toEqual(['b', 'd', 'c', 'a']);
  });
  it('並びが変わらなければ同じ配列を返す', () => {
    expect(moveItems(order, ['b'], 'a', 'after')).toBe(order);
  });
});

describe('planNames', () => {
  const rename = (images: ZipImage[], moved: string[], target: string, side: MoveSide = 'after') =>
    planNames(images, moveItems(paths(images), moved, target, side));

  it('100 を 119 の後ろへ動かすと、間だけが 1 つずつ詰まる', () => {
    const { names, renumbered } = rename(seq(98, 121), ['100.jpg'], '119.jpg');
    expect(renumbered).toBe(false);
    expect(['099', '100', '101', '119', '120'].map((n) => names.get(`${n}.jpg`))).toEqual([
      '099.jpg',
      '119.jpg',
      '100.jpg',
      '118.jpg',
      '120.jpg',
    ]);
  });
  it('欠番と接頭辞を保ち、拡張子は画像に付いて動く', () => {
    const { images } = ok(classifyEntries(['x/p_01.jpg', 'x/p_02.PNG', 'x/p_05.jpg']));
    const { names } = rename(images, ['x/p_01.jpg'], 'x/p_05.jpg');
    expect(Object.fromEntries(names)).toEqual({
      'x/p_02.PNG': 'p_01.PNG',
      'x/p_05.jpg': 'p_02.jpg',
      'x/p_01.jpg': 'p_05.jpg',
    });
  });
  it('席の名前が重なるときは全体を連番に振り直す（大文字小文字は区別しない）', () => {
    const { images } = ok(classifyEntries(['a1.jpg', 'A1.png', 'b2.png']));
    const { names, renumbered } = rename(images, [images[0].path], 'b2.png');
    expect(renumbered).toBe(true);
    expect([...names.values()].sort()).toEqual(['001.png', '002.png', '003.jpg']);
  });
  it('最初の並びのままなら、重なりがあっても名前を変えない', () => {
    const { images } = ok(classifyEntries(['001.jpg', '001.png']));
    const { names, renumbered } = planNames(images, paths(images));
    expect(renumbered).toBe(false);
    expect(names.get('001.png')).toBe('001.png');
  });
});

it('outputZipName', () => {
  expect(outputZipName('漫画 第1巻.zip')).toBe('漫画 第1巻_並び替え.zip');
  expect(outputZipName('A.ZIP')).toBe('A_並び替え.zip');
});

it('dropSide は左半分なら前、右半分なら後ろ', () => {
  const rect = { left: 100, width: 50 };
  expect(dropSide(124, rect)).toBe('before');
  expect(dropSide(125, rect)).toBe('after');
});

describe('pickAnchor', () => {
  const card = (top: number) => ({ top, bottom: top + 200 });

  it('半分以上見えている最初のカードを選ぶ', () => {
    expect(pickAnchor([card(-250), card(-50), card(150)], [], 60, 800)).toBe(2);
    expect(pickAnchor([card(-250), card(0), card(200)], [], 60, 800)).toBe(1);
  });

  it('優先するカードが見えていれば、指定した順に選ぶ', () => {
    expect(pickAnchor([card(100), card(300), card(500)], [2, 1], 60, 800)).toBe(2);
  });

  it('優先するカードが画面の外なら、次の候補か見えている最初のカードを選ぶ', () => {
    expect(pickAnchor([card(-300), card(100), card(300)], [0, 2], 60, 800)).toBe(2);
    expect(pickAnchor([card(100), card(300), card(900)], [2, -1], 60, 800)).toBe(0);
  });

  it('どれも見えていなければ -1', () => {
    expect(pickAnchor([card(900), card(1100)], [0], 60, 800)).toBe(-1);
    expect(pickAnchor([], [], 60, 800)).toBe(-1);
  });
});

describe('listFiles', () => {
  it('3件までは名前を並べ、残りは件数にする', () => {
    expect(listFiles(['a.txt', 'dir\\b.txt'])).toBe('a.txt、dir/b.txt');
    expect(listFiles(['a', 'b', 'c', 'd', 'e'])).toBe('a、b、c ほか2件');
  });
});

describe('titleFromZipName', () => {
  it('拡張子を除き、空になるなら元の名前を使う', () => {
    expect(titleFromZipName('まんが 1.5巻.ZIP')).toBe('まんが 1.5巻');
    expect(titleFromZipName('.zip')).toBe('.zip');
  });
});
