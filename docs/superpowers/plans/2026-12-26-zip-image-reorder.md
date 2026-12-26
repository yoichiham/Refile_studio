# ZIP 画像並び替え Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 連番画像の ZIP を読み込み、「100 を 119 の後ろへ」のように並び替え、名前を付け直した ZIP を書き出すツールを追加する。

**Architecture:** 並び替えと名前の付け直しは純粋関数（`logic.ts`）、ZIP の読み書きは `zip.ts`、画面は React コンポーネントに分ける。画像は元のパスを ID として扱い、並び順は `string[]`、書き出し名は「元の並びの席」から毎回計算する。画像のバイト列には触れない。

**Tech Stack:** React 18 + TypeScript / JSZip 3.10（既存の依存。追加なし）/ Vitest + Testing Library（jsdom）

**Spec:** [docs/superpowers/specs/2026-12-26-zip-image-reorder-design.md](../specs/2026-12-26-zip-image-reorder-design.md)

## Global Constraints

- 入力データをネットワーク送信しない。`localStorage` などに保存しない。
- 依存パッケージを追加しない。JSZip は `await import('jszip')` で動的に読み込む（型は `import type`）。
- ツールの登録は `src/tools/registry.tsx` のみ。ルートやサイドバーを直接編集しない。
- UI 文言・コメント・コミットメッセージは日本語。エラー文言は仕様 §7 と一字一句同じにする。
- 上限：ZIP は 500MB ちょうどまで可、画像は 1000 枚まで可、番号は 99999 まで。
- 画像拡張子：`jpg jpeg png webp gif bmp`（大文字小文字を区別しない）。
- 色は `src/styles.css` の CSS 変数のみを使う（ダークモード対応のため）。
- 作業ブランチは `feat/zip-image-reorder`。`main` に直接コミットしない。

## Review Focus

1. **作業中に別のファイルや壊れた ZIP を落とした** → エラーを表示し、今の並びは残す（Task 4）
2. **ツールを切り替えて戻った** → 並びが残り、途中だったサムネイル作成が再開する（Task 5）
3. **0 バイトや破損した画像が混ざっている** → その 1 枚だけ「表示できません」となり、残りの作成は続く（Task 5）
4. **すでにその位置にある画像を動かした** → 履歴に積まず、ダウンロードも有効にしない（Task 2、4）
5. **フォルダの区切りが `\` の ZIP（古い Windows 製ソフト）** → 同じフォルダとして扱い、出力は `/` にする（Task 1、3）

## ファイル構成

| ファイル | 役割 |
|---|---|
| `src/tools/zip-images/logic.ts`（新規） | 分類・番号の解析・移動・名前の付け直し（純粋関数） |
| `src/tools/zip-images/zip.ts`（新規） | JSZip での読み込みと書き出し |
| `src/tools/zip-images/thumbnail.ts`（新規） | 画像 1 枚の縮小 |
| `src/tools/zip-images/useZipThumbnails.ts`（新規） | サムネイルの順次作成 |
| `src/tools/zip-images/ThumbGrid.tsx`（新規） | サムネイル一覧・ドラッグ・←→ |
| `src/tools/zip-images/ZipImagesTool.tsx`（新規） | ツール本体（投入・番号で移動・履歴・書き出し） |
| `src/lib/pageRange.ts`（変更） | 下限を引数で受け取れるようにする |
| `src/app/icons.tsx`・`src/tools/registry.tsx`・`src/styles.css`（変更） | アイコン・登録・見た目 |

---

### Task 1: ZIP の中身の分類

**Files:**
- Create: `src/tools/zip-images/logic.ts`
- Test: `src/tools/zip-images/logic.test.ts`

**Interfaces:**
- Consumes: `validateBatchCount(count, max)`（`src/lib/batch.ts`）
- Produces:
  ```ts
  export interface ZipImage {
    path: string; // ZIP 内の元のパス。ID として使う
    name: string; // フォルダを除いたファイル名
    stem: string; // 拡張子を除いた名前
    ext: string; // ドット付き。元の大文字小文字のまま
    number: number | null; // stem の最後の数字の並び。なければ null
  }
  export interface ZipContents { dir: string; images: ZipImage[]; others: string[] }
  export const MAX_ZIP_BYTES: number; // 500 * 1024 * 1024
  export const MAX_ZIP_IMAGES = 1000;
  export const MAX_IMAGE_NUMBER = 99999;
  export const ZIP_TYPE_ERROR, ZIP_SIZE_ERROR, NO_IMAGES_IN_ZIP_ERROR, MULTIPLE_DIRS_ERROR: string;
  export function validateZipFile(file: { name: string; size: number }): string | null;
  export function classifyEntries(paths: readonly string[]): ZipContents | { error: string };
  ```
  `images` は自然順。`dir` は画像のあるフォルダで、区切りを `/` にそろえ末尾に `/` を付ける（直下なら `''`）。`others` は元のパスのまま。

- [x] **Step 1: ブランチを作る** — `git switch -c feat/zip-image-reorder`

- [x] **Step 2: 失敗するテストを書く**

```ts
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
    const { dir, images } = ok(classifyEntries(['b/10.jpg', 'b/page_001.png', 'b/2.JPG', 'b/cover.jpg']));
    expect(dir).toBe('b/');
    expect(images.map((i) => [i.name, i.stem, i.ext, i.number])).toEqual([
      ['2.JPG', '2', '.JPG', 2],
      ['10.jpg', '10', '.jpg', 10],
      ['cover.jpg', 'cover', '.jpg', null],
      ['page_001.png', 'page_001', '.png', 1],
    ]);
  });
  it('000 は 0 番、99999 を超える数字は番号なしとして扱う', () => {
    const { images } = ok(classifyEntries(['000.jpg', '20261226.jpg']));
    expect(images.map((i) => i.number)).toEqual([0, null]);
  });
  it('OS の管理ファイルを除き、画像以外は others に残す', () => {
    const r = ok(
      classifyEntries(['a/1.jpg', 'a/Thumbs.db', 'a/desktop.ini', '.DS_Store', '__MACOSX/a/._1.jpg', 'a/._1.jpg', 'a/2.heic', 'readme.txt']),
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
    expect(classifyEntries(['readme.txt'])).toEqual({ error: 'ZIPの中に画像が見つかりませんでした' });
    expect(classifyEntries(['a/1.jpg', 'b/1.jpg'])).toEqual({
      error: '画像が複数のフォルダに分かれているZIPには対応していません',
    });
    const many = Array.from({ length: 1001 }, (_, i) => `${i}.jpg`);
    expect(classifyEntries(many)).toEqual({ error: '一度に処理できるのは1000件までです' });
    expect('error' in classifyEntries(many.slice(0, 1000))).toBe(false);
  });
});
```

- [x] **Step 3: 失敗を確認する** — `npx vitest run src/tools/zip-images`、期待：`logic` を解決できず FAIL

- [x] **Step 4: 実装する** — 並べ替えはファイル名全体を `new Intl.Collator('ja', { numeric: true, sensitivity: 'base' })` で比べる（`001 (2).jpg` が `001.jpg` より前になる点もエクスプローラーに合う）。

- [x] **Step 5: 成功を確認する** — `npx vitest run src/tools/zip-images`、期待：PASS

- [x] **Step 6: コミット** — `feat: ZIP内の画像を分類するロジックを追加`

---

### Task 2: 番号の解析・移動・名前の付け直し

**Files:**
- Modify: `src/lib/pageRange.ts:11`、`src/tools/zip-images/logic.ts`
- Test: `src/lib/pageRange.test.ts`、`src/tools/zip-images/logic.test.ts`

**Interfaces:**
- Consumes: Task 1 の `ZipImage`、`MAX_IMAGE_NUMBER`
- Produces:
  ```ts
  // pageRange.ts：min を追加。省略時の動作は変えない
  export function parsePageRange(input: string, totalPages: number, min?: number): PageRangeResult;

  // logic.ts
  export type MoveSide = 'before' | 'after';
  export function parseMove(source: string, target: string, images: readonly ZipImage[]):
    { moved: string[]; target: string } | { error: string }; // 値は path
  export function moveItems(order: readonly string[], moved: readonly string[], target: string, side: MoveSide): readonly string[];
  export function planNames(images: readonly ZipImage[], order: readonly string[]):
    { names: Map<string, string>; renumbered: boolean }; // path → 新しいファイル名
  export function outputZipName(originalName: string): string;
  ```
  `moveItems` は、結果が同じ並びなら**引数の `order` をそのまま返す**（呼び出し側が `===` で「変化なし」を判定する）。

- [x] **Step 1: 失敗するテストを書く**

`pageRange.test.ts` に追加：
```ts
it('下限を 0 にすると 0 番を指定できる', () => {
  expect(parsePageRange('0-2', 10, 0)).toEqual({ pages: [0, 1, 2] });
  expect(parsePageRange('0', 10)).toEqual({ error: PAGE_RANGE_BOUNDS_ERROR });
});
```

`logic.test.ts` に追加：
```ts
const pad = (n: number) => String(n).padStart(3, '0');
const seq = (from: number, to: number) =>
  ok(classifyEntries(Array.from({ length: to - from + 1 }, (_, i) => `${pad(from + i)}.jpg`))).images;
const paths = (images: readonly ZipImage[]) => images.map((i) => i.path);

describe('parseMove', () => {
  const images = seq(0, 120);
  it('単独・範囲・カンマ・全角を受け付ける', () => {
    expect(parseMove('100', '119', images)).toEqual({ moved: ['100.jpg'], target: '119.jpg' });
    expect(parseMove('１００－１０２', '１１９', images)).toEqual({
      moved: ['100.jpg', '101.jpg', '102.jpg'],
      target: '119.jpg',
    });
    expect(parseMove('0,5', '3', images)).toEqual({ moved: ['000.jpg', '005.jpg'], target: '003.jpg' });
  });
  it.each([['', '1'], ['1', ''], ['abc', '1'], ['1', '2-3'], ['5-1', '9'], ['100000', '1']])(
    '形式が不正（%s → %s）',
    (s, t) => {
      expect(parseMove(s, t, images)).toEqual({ error: '番号の形式が正しくありません（例: 100 または 100-102）' });
    },
  );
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
      '099.jpg', '119.jpg', '100.jpg', '118.jpg', '120.jpg',
    ]);
  });
  it('欠番と接頭辞を保ち、拡張子は画像に付いて動く', () => {
    const { images } = ok(classifyEntries(['x/p_01.jpg', 'x/p_02.PNG', 'x/p_05.jpg']));
    const { names } = rename(images, ['x/p_01.jpg'], 'x/p_05.jpg');
    expect(Object.fromEntries(names)).toEqual({
      'x/p_02.PNG': 'p_01.PNG', 'x/p_05.jpg': 'p_02.jpg', 'x/p_01.jpg': 'p_05.jpg',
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
```

- [x] **Step 2: 失敗を確認する** — `npx vitest run src/lib/pageRange.test.ts src/tools/zip-images`、期待：追加分が FAIL

- [x] **Step 3: `parsePageRange` に `min = 1` を追加する** — 下限の判定 3 か所と、空文字時の配列生成に反映する。

- [x] **Step 4: `logic.ts` の 4 関数を実装する**
  - `parseMove`：全角数字を半角にしてから `parsePageRange(input, MAX_IMAGE_NUMBER, 0)` に渡す。空欄は「全ページ」になるため先に弾く。`parsePageRange` のエラーはすべて番号の形式エラーに置き換える。検査順は、動かす側の形式 → なし → 重複、移動先の形式 → なし → 重複、最後に移動先の包含。
  - `planNames`：席の名前は `images[i].stem`。連番の桁数は `Math.max(3, String(images.length).length)`。

- [x] **Step 5: 成功を確認する** — `npx vitest run src/lib/pageRange.test.ts src/tools/zip-images`、期待：PASS（既存の `parsePageRange` テストも変更なしで通る）

- [x] **Step 6: コミット** — `feat: 番号指定の移動と名前の付け直しロジックを追加`

---

### Task 3: ZIP の読み込みと書き出し

**Files:**
- Create: `src/tools/zip-images/zip.ts`
- Test: `src/tools/zip-images/zip.test.ts`

**Interfaces:**
- Consumes: `classifyEntries`、`ZipContents`、`planNames`、`moveItems`
- Produces:
  ```ts
  export const ZIP_PASSWORD_ERROR = 'パスワードで保護されたZIPは操作できません';
  export const ZIP_LOAD_ERROR = 'ファイルを読み込めませんでした';
  export function decodeZipName(bytes: Uint8Array): string;
  export interface LoadedZip extends ZipContents {
    readImage(path: string): Promise<Blob>;
    build(order: readonly string[], names: ReadonlyMap<string, string>): Promise<Blob>;
  }
  export function openZip(file: Blob): Promise<LoadedZip>; // 失敗時は日本語メッセージの Error
  ```

- [x] **Step 1: 失敗するテストを書く**

Shift_JIS の ZIP は `encodeFileName` で作る。日本語名を直接渡すと JSZip が Unicode 名の拡張情報を付けてしまい、文字化けを再現できないため、ASCII の仮名を置き換える。

```ts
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
  const blob = await makeZip({ 'DIR/1.jpg': [1], 'DIR/2.jpg': [2] }, (n) => n.replace('DIR', '\x96\x9f\x89\xe6'));
  const zip = await openZip(blob);
  expect(zip.dir).toBe('漫画/');
  const order = moveItems(zip.images.map((i) => i.path), ['漫画/1.jpg'], '漫画/2.jpg', 'after');
  const { out } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(out).toEqual({ '漫画/1.jpg': [2], '漫画/2.jpg': [1] });
});

it('バイト列と更新日時を保ち、画像以外を残し、管理ファイルを除く', async () => {
  const blob = await makeZip({ '1.jpg': [1, 255, 0], '2.jpg': [2], 'readme.txt': [3], 'Thumbs.db': [4] });
  const zip = await openZip(blob);
  const order = ['2.jpg', '1.jpg'];
  const { out, zip: result } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(out).toEqual({ '1.jpg': [2], '2.jpg': [1, 255, 0], 'readme.txt': [3] });
  expect(result.files['2.jpg'].date).toEqual(date);
});

it('区切りが \\ の ZIP は / に直して書き出す', async () => {
  const zip = await openZip(await makeZip({ 'ch\\1.jpg': [1], 'ch\\2.jpg': [2], 'ch\\memo.txt': [3] }));
  const order = ['ch\\2.jpg', 'ch\\1.jpg'];
  const { out } = await readBack(await zip.build(order, planNames(zip.images, order).names));
  expect(Object.keys(out).sort()).toEqual(['ch/1.jpg', 'ch/2.jpg', 'ch/memo.txt']);
});

it('パスワード付き・破損・画像なしを区別する', async () => {
  const bytes = await new JSZip().file('1.jpg', 'x').generateAsync({ type: 'uint8array' });
  // セントラルディレクトリ（PK\x01\x02）の +8 バイト目、bit 0 が暗号化フラグ
  const central = bytes.findIndex((_, i) => [0x50, 0x4b, 1, 2].every((b, k) => bytes[i + k] === b));
  bytes[central + 8] |= 1;
  await expect(openZip(new Blob([bytes]))).rejects.toThrow('パスワードで保護されたZIPは操作できません');
  await expect(openZip(new Blob(['x']))).rejects.toThrow('ファイルを読み込めませんでした');
  await expect(openZip(await makeZip({ 'a.txt': [1] }))).rejects.toThrow('ZIPの中に画像が見つかりませんでした');
});
```

- [x] **Step 2: 失敗を確認する** — `npx vitest run src/tools/zip-images/zip.test.ts`、期待：`zip` を解決できず FAIL

- [x] **Step 3: 実装する**
  - `decodeZipName`：`new TextDecoder('utf-8', { fatal: true })` を試し、例外なら `shift_jis`。`loadAsync` の `decodeFileName` に渡す。
  - エラーの判別：JSZip の `Encrypted zip` で始まるメッセージだけをパスワードエラーにし、それ以外の読み込み失敗は `ZIP_LOAD_ERROR`。`classifyEntries` のエラーはその文言のまま投げる。
  - `build`：新しい JSZip に `order` 順の画像（`dir + names.get(path)`）、続けて `others`（`\` を `/` に置換）を入れる。各ファイルに `{ date: 元の日時, createFolders: false }`、圧縮は `STORE`。

- [x] **Step 4: 成功を確認する** — `npx vitest run src/tools/zip-images`、期待：PASS

- [x] **Step 5: コミット** — `feat: ZIPの読み込みと並び替え後の書き出しを追加`

---

### Task 4: ツール画面（番号で移動・履歴・ダウンロード）

**Files:**
- Create: `src/tools/zip-images/ZipImagesTool.tsx`、`src/tools/zip-images/ThumbGrid.tsx`
- Modify: `src/tools/zip-images/zip.ts`、`src/app/icons.tsx`、`src/tools/registry.tsx`、`src/styles.css`
- Test: `src/tools/zip-images/ZipImagesTool.test.tsx`

**Interfaces:**
- Consumes: Task 1〜3 のすべて、`Dropzone`・`ErrorMessage`・`Loading`・`partitionFiles`・`rejectionMessage`・`downloadBlob`・`useLatestRequest`・`useToolState`・`useToolHeader`
- Produces:
  ```ts
  export function ZipImagesTool(): JSX.Element;
  export interface ZipSession {
    fileName: string;
    zip: LoadedZip;
    thumbs: Map<string, string | null>; // Task 5 で使う。path → data URL、null は表示不可
  }
  export interface ThumbGridProps {
    images: readonly ZipImage[];
    order: readonly string[];
    names: ReadonlyMap<string, string>;
    thumbs: ReadonlyMap<string, string | null>;
    highlighted: ReadonlySet<string>;
    onMove: (path: string, target: string, side: MoveSide) => void;
  }
  export function ThumbGrid(props: ThumbGridProps): JSX.Element;
  ```
  `ZipSession` は `zip.ts` に置く（Task 5 のフックからも参照するため）。

**状態の持ち方**
- `useToolState<ZipSession | null>('zipImages.session', null)` と `useToolState<readonly (readonly string[])[]>('zipImages.history', [])`。履歴の末尾が今の並び、先頭が最初の並び。
- 移動は `moveItems` の戻り値が今の並びと `===` なら何もしない。違えば履歴に積む。
- 「最初の並びに戻す」も履歴に積む（誤って押しても「1つ戻す」で戻れる）。
- 読み込みに失敗したら、エラーだけを表示し、今のセッションと履歴は変えない。成功したら両方を置き換え、入力欄とエラーを空にする。

**画面の文言**
- 投入エリア：`ZIP をドラッグ&ドロップ、またはクリックして選択`、`accept=".zip"`、`icon="zip-images"`
- 件数：`150 枚の画像`。画像以外があれば ` ・ 画像以外の 1 件はそのまま残します（readme.txt）` を続ける。名前は 3 件まで、超過分は `ほかN件`
- 入力欄の `aria-label`：`動かす画像の番号`、`移動先の番号`、`前か後ろか`（選択肢は `後ろ`・`前`、初期値は `後ろ`）
- ボタン：`移動`（どちらかの欄が空なら無効。Enter でも実行）、`1つ戻す`、`最初の並びに戻す`、`ZIP をダウンロード`
- 処理中（`Loading`）：`ZIP を読み込み中…`、`ZIP を作成中…`。作成中はダウンロードボタンを無効にする
- 書き出しに失敗したとき：`ZIP の作成に失敗しました`
- 移動後（`role="status"`）：`100 を 119 の後ろへ移動しました`
- 連番に振り直すとき：`同じ名前の画像があるため、全体を 001 からの連番に振り直します`
- 番号のある画像が 1 枚もないとき：番号の入力欄を無効にし、`ファイル名に番号がないため、ドラッグか ←→ で動かしてください` を表示
- 各カード：新しい名前。名前が変わるときだけ `元 100.jpg` を添える。←→ の `aria-label` は `100.jpg を前へ移動`／`100.jpg を後ろへ移動`（元の名前）

- [x] **Step 1: 失敗するテストを書く** — `SessionProvider` で囲んで描画し、`downloadBlob` は `vi.mock('../../lib/download')` で差し替える。ZIP は Task 3 と同じ方法で `001.jpg`〜`005.jpg` を作り、`input[type=file]` に `fireEvent.change` で渡す。カードの順は新しい名前の要素から読む。

| テスト名 | 操作 | 確認 |
|---|---|---|
| 番号で動かすと新しい名前と元の名前が出る | `2` を `4` の後ろへ | 4 枚目のカードに `004.jpg` と `元 002.jpg`、status に `2 を 4 の後ろへ移動しました` |
| 並び替えた ZIP をダウンロードできる | 同上 → ダウンロード | 移動前はボタンが無効。`downloadBlob` の名前が `sample_並び替え.zip`、中身の `004.jpg` が元の `002.jpg` のバイト列 |
| 1つ戻す・最初の並びに戻す | 2 回移動 → 戻す → 最初に戻す → 戻す | 順に、1 回目の並び、最初の並び、1 回目の並び |
| 存在しない番号では動かない | `9` を `1` の後ろへ | `9番の画像はありません`、並びは不変 |
| 効果のない移動は履歴に積まない | `2` を `1` の後ろへ | 「1つ戻す」「ZIP をダウンロード」とも無効のまま |
| 壊れた ZIP や別形式を落としても作業は残る | 1 回移動 → `.txt`、続けて壊れた `.zip` を投入 | それぞれエラーを表示し、並びは不変 |
| 読み込み中に別の ZIP を選ぶと古い結果を捨てる | `openZip` を差し替え、1 件目を後から解決 | 2 件目の画像だけが表示される |
| ←→ で隣へ動かせる | `001.jpg を後ろへ移動` を押す | 1 枚目が `元 002.jpg`。先頭の「前へ」と末尾の「後ろへ」は無効 |
| 書き出しに失敗したら知らせる | `build` を失敗させてダウンロード | `ZIP の作成に失敗しました`。並びは不変で、ボタンは再び押せる |
| 番号のない画像だけのとき | `a.jpg`・`b.jpg` の ZIP | 案内文が出て、番号の入力欄が無効 |

- [x] **Step 2: 失敗を確認する** — `npx vitest run src/tools/zip-images/ZipImagesTool.test.tsx`、期待：FAIL

- [x] **Step 3: アイコンと登録を追加する** — `IconName` に `'zip-images'` を追加。`registry.tsx` では `heic` の直後に次を入れる。
  ```ts
  {
    id: 'zip-images',
    title: 'ZIP 画像並び替え',
    description: 'ZIP の中の連番画像を並び替え、名前を付け直して書き出します。',
    icon: 'zip-images',
    group: 'image',
    component: ZipImagesTool,
  },
  ```

- [x] **Step 4: `ThumbGrid` と `ZipImagesTool` を実装する** — 一覧は既存の `.thumb-grid`・`.thumb` を使い、カードの `key` は `path`。サムネイルがない間は灰色の枠を出す。カードは `React.memo` で包む（1000 枚でも、変わったカードだけを再描画するため）。`names` は `useMemo` で計算する。

- [x] **Step 5: 成功を確認する** — `npx vitest run src/tools/zip-images && npm run lint && npx tsc --noEmit`、期待：テスト PASS、lint は既存の警告のみ、型エラーなし

- [x] **Step 6: コミット** — `feat: ZIP画像並び替えツールを追加`

---

### Task 5: サムネイル・ドラッグ・強調表示

**Files:**
- Create: `src/tools/zip-images/thumbnail.ts`、`src/tools/zip-images/useZipThumbnails.ts`
- Modify: `src/tools/zip-images/ThumbGrid.tsx`、`src/tools/zip-images/ZipImagesTool.tsx`、`src/tools/zip-images/logic.ts`、`src/styles.css`
- Test: `src/tools/zip-images/ZipImagesTool.test.tsx`、`src/tools/zip-images/logic.test.ts`

**Interfaces:**
- Consumes: `ZipSession`、`LoadedZip.readImage`、`loadImageElement`・`drawToCanvas`（`src/lib/image.ts`）、`batchTargetSize`（`src/tools/image/logic.ts`）
- Produces:
  ```ts
  export function createThumbnail(image: Blob): Promise<string>; // JPEG の data URL
  export function useZipThumbnails(session: ZipSession | null): ReadonlyMap<string, string | null>;
  export function dropSide(clientX: number, rect: { left: number; width: number }): MoveSide; // logic.ts
  ```

- [x] **Step 1: 失敗するテストを書く** — jsdom は画像を描画できないため、`vi.mock('./thumbnail')` で `createThumbnail` を差し替える。

| テスト名 | 確認 |
|---|---|
| 壊れた画像があっても残りのサムネイルを作る | 2 枚目だけ失敗させると、2 枚目に `表示できません`、1・3 枚目に `img` が出る。2 枚目も番号で動かせ、書き出した ZIP に含まれる |
| ツールを離れて戻ると続きから作る | 5 枚中 2 枚の作成後に `SessionProvider` 内でツールだけを外して戻す。並びが残り、5 枚とも表示され、`createThumbnail` は作成済みの 2 枚には再び呼ばれない |
| `dropSide` | `rect = { left: 100, width: 50 }` で、`124` は `before`、`125` は `after` |

- [x] **Step 2: 失敗を確認する** — `npx vitest run src/tools/zip-images`、期待：追加分が FAIL

- [x] **Step 3: サムネイル作成を実装する**
  - `createThumbnail`：`batchTargetSize(w, h, { kind: 'longEdge', px: 260 })` の寸法、背景は白、`toDataURL('image/jpeg', 0.7)`。
  - `useZipThumbnails`：`session.thumbs` にない画像を最初の並び順に 1 枚ずつ作り、結果を `session.thumbs` に直接書く。画面への反映はフック内の state で行い、200ms ごとにまとめる（`useToolState` は更新のたびに全利用箇所を再描画するため、進捗には使わない）。セッションの変更時とアンマウント時は、次の 1 枚に進まず止める。

- [x] **Step 4: ドラッグと強調表示を実装する**
  - カードを `draggable`、中の `img` を `draggable={false}` にする。`dragstart` で `dataTransfer.setData('text/plain', path)`（Firefox で必要）と `effectAllowed = 'move'`。動かしている画像は `ThumbGrid` 内の state で持ち、外から来たファイルのドラッグには反応しない。
  - `dropSide` の結果に応じて `.is-drop-before`／`.is-drop-after` を付け、`--accent` の縦線を出す。落としたら `onMove`。
  - 移動した画像に `.is-moved`（枠と背景に `--accent`・`--accent-soft`）を付け、次の操作で外す。番号で動かしたときは、先頭の 1 枚へ `scrollIntoView?.({ block: 'center', behavior: 'smooth' })`（jsdom には関数がない）。

- [x] **Step 5: 成功を確認する** — `npm run test && npm run lint && npm run build`、期待：テスト PASS、lint は既存の警告のみ、ビルド成功

- [x] **Step 6: コミット** — `feat: ZIP画像並び替えにサムネイルとドラッグ操作を追加`

---

### Task 6: ブラウザでの確認とドキュメント

**Files:**
- Modify: `SPEC.md`、`TASKS.md`、`README.md`、`docs/superpowers/specs/2026-12-26-zip-image-reorder-design.md`

- [x] **Step 1: 開発サーバーで確認する** — `.claude/launch.json` の `dev` を起動し `#/zip-images` を開く。番号を描いた 3000×2000 の JPEG 150 枚（`001.jpg`〜`150.jpg`）の ZIP をページ内で作り、投入エリアに渡す。

| 確認すること | 期待 |
|---|---|
| `100` を `119` の後ろへ移動 | 119 番目に「100」の絵が出て、そこまでスクロールし、強調される |
| `100-102` の移動、ドラッグ、←→、戻す | 仕様 §4 のとおり |
| 書き出した ZIP を JSZip で読み直す | `119.jpg` のバイト列が元の `100.jpg` と一致 |
| カードを投入エリアに落とす | 何も起きない |
| ダークモード、幅 768px | 読めて、はみ出さない |
| コンソールとネットワーク | エラーなし、外部送信なし |

- [x] **Step 2: 500MB 前後の ZIP で確認する** — 読み込み・サムネイル作成・書き出しが完走し、タブが落ちないこと。不安定なら `MAX_ZIP_BYTES`、`ZIP_SIZE_ERROR`、テスト、仕様の値をそろえて下げる。

- [x] **Step 3: ドキュメントを更新する**
  - `SPEC.md`：改訂履歴に v1.6、§1.1 の対象一覧に追加、§6.8「ZIP 画像並び替え（id: zip-images）」を新設（操作・名前の付け直し・上限・エラー文言）、§10 に受入条件を 1 行。
  - `TASKS.md`：Phase 11 を追加し、済んだ項目を `[x]` に。「Windows 実機で確認（エクスプローラー製 ZIP の読み込み・展開後の並び順）」は `[ ]` のまま残す。
  - `README.md`：ツール一覧に 1 行追加し、技術スタックの「ZIP 生成」を「ZIP 読み込み・生成」に。
  - 設計書 §6.1 の「未検証」を、確認結果に合わせて直す。

- [x] **Step 4: 全体を確認する** — `npm run lint && npm run test && npm run build`、期待：すべて成功

- [x] **Step 5: コミット** — `docs: ZIP画像並び替えツールの仕様とタスクを追記`
