# ZIP → EPUB 変換 実装計画

> **進め方：** superpowers:executing-plans に沿って、このセッションでタスク順に実装する。各ステップはチェックボックスで管理する。

**目的：** 漫画の画像が入った ZIP から、右開きで読める固定レイアウトの EPUB 3 を作る。専用ツールと「ZIP 画像並び替え」の両方から書き出す。

**構成：** EPUB の文字列を作る純粋関数（`logic.ts`）、画像を調べる処理（`image.ts`）、JSZip での組み立て（`build.ts`）を `src/lib/epub/` に置く。2つの画面は `buildEpub` だけを呼ぶ。ZIP の読み込みは既存の `openZip` を使う。

**技術：** React 18 + TypeScript + Vite、JSZip（動的 import）、Vitest + Testing Library。依存は追加しない。

**設計書：** [2026-12-30-zip-to-epub-design.md](../specs/2026-12-30-zip-to-epub-design.md)

## 全タスク共通の制約

- 入力をネットワーク送信しない。永続化しない。
- ツールの追加は `registry.tsx` 経由のみ。
- JPEG・PNG・GIF のバイト列は変えない。
- 画面の文言は日本語。設計書 §7 の文言をそのまま使う。
- 既存ツールの動作は変えない。
- テストは `npx vitest run --exclude '.claude/**' --exclude '**/node_modules/**'` で実行する（別の作業フォルダのテストを混ぜない）。

## 確認の重点（設計書が触れていない入力）

1. 拡張子と中身が違う画像（`.jpg` という名前の PNG や WebP）→ 中身で判定し、正しい形式で入れる。【タスク2】
2. タイトルに `&`・`<`・制御文字・空白だけ → 壊れた EPUB を作らない。【タスク1】
3. 画像が1枚だけ → 表紙だけの EPUB として正しく作れる。【タスク1】
4. 変換中に ZIP を選び直す・ツールを離れる → 古い結果で画面を上書きしない。【タスク4】
5. 同じ名前の ZIP を複数選ぶ → 上書きされず `1巻 (2).epub` になる。【タスク4】
6. 余白の切り落としで、端まで薄いトーンや黒ベタがあるページ → 絵を必要以上に切らない。【タスク6】

---

### タスク1：左右の割り当てと EPUB の文字列

**ファイル：** 作成 `src/lib/epub/logic.ts`、テスト `src/lib/epub/logic.test.ts`

**提供するもの：**
```ts
export type ReadingDirection = 'rtl' | 'ltr';
export type PageSpread = 'center' | 'left' | 'right';
export type EpubImageType = 'jpeg' | 'png' | 'gif';
export interface EpubOptions { title: string; direction: ReadingDirection; shifted: boolean }
export interface EpubPage { width: number; height: number; type: EpubImageType }
export function assignSpreads(pages: readonly { width: number; height: number }[], direction: ReadingDirection, shifted: boolean): PageSpread[];
export function escapeXml(text: string): string;
export function pagePaths(index: number, type: EpubImageType): { image: string; text: string }; // OEBPS からの相対パス
export const CONTAINER_XML: string;
export function buildOpf(pages: readonly EpubPage[], options: EpubOptions, book: { uuid: string; modified: string }): string;
export function buildNav(title: string, pageCount: number): string;
export function buildPage(page: EpubPage, index: number, title: string): string;
```

- [x] テストを書く：表紙は center、2枚目から right→left（左開きは逆）、横長は center で次は開始側、ずらすと2枚目が left で最初の横長まで有効。OPF の `page-progression-direction`・`rendition:layout`・`cover-image`・Kindle 向けの5項目・`original-resolution`（2枚目、1枚だけなら1枚目）。`&<>"'` の置き換えと制御文字の除去。
- [x] 失敗を確認 → 実装 → 成功を確認 → コミット

左右の指定は `page-spread-left` / `page-spread-right`（接頭辞なし）、中央は `rendition:page-spread-center` を使う。EPUB 3.3 では接頭辞の有無は同じ意味で、接頭辞なしのほうが古いアプリでも通じるため。

### タスク2：画像の読み込みと組み立て

**ファイル：** 作成 `src/lib/epub/image.ts`・`src/lib/epub/build.ts`、テスト `image.test.ts`・`build.test.ts`

**使うもの：** タスク1の関数、`loadImageElement`・`drawToCanvas`・`canvasToBlob`（`src/lib/image.ts`）

**提供するもの：**
```ts
// image.ts
export function sniffImageType(bytes: Uint8Array): EpubImageType | null; // null は変換が必要な形式
export async function prepareImage(image: Blob): Promise<EpubPage & { bytes: Uint8Array }>;
// build.ts
export interface EpubSource { name: string; read: () => Promise<Blob> }
export async function buildEpub(sources: readonly EpubSource[], options: EpubOptions): Promise<Blob>;
```

- [x] テストを書く：形式の判定（JPEG / PNG / GIF / WebP / BMP / 空）。`mimetype` が先頭・無圧縮・追加情報なし（38 バイト目から `application/epub+zip`）。画像のバイト列が一致し、渡した順に並ぶ。OPF に載ったファイルがすべて ZIP にある。読めない画像では「012.jpg を読み込めないため、EPUB を作成できませんでした」。
- [x] 失敗を確認 → 実装 → 成功を確認 → コミット

### タスク3：規格の検査と見本

- [x] ブラウザで `buildEpub` を動かし、右開き・左開き・ずらす・横長混在・1枚だけ・`&` を含むタイトル・WebP と BMP 混在の EPUB を作る
- [x] EPUBCheck で全部エラー 0 を確認する（警告は内容を見て判断する）
- [ ] 番号入りの見本を渡し、**ユーザーの確認を待つ**。合わない点があればタスク1・2を直す（待つ間に画面の実装を進める）

### タスク4：「ZIP → EPUB 変換」ツール

**ファイル：** 作成 `src/tools/zip-to-epub/ZipToEpubTool.tsx`（＋テスト）、`src/lib/epub/EpubSettings.tsx`（綴じ方向・ずらすの入力欄。両画面で使う）。変更 `src/tools/registry.tsx`・`src/app/icons.tsx`・`src/styles.css`

**使うもの：** `buildEpub`、`openZip`・`validateZipFile`（`zip-images`）、`runBatch`・`uniqueName`・`batchSummaryMessage`、`downloadBlob`

- [ ] テストを書く：2件を順に変換し、1件ずつ `1巻.epub`・`2巻.epub` で保存する。タイトルの変更と空欄。設定が EPUB に反映される。1件失敗しても続き、理由が出る。同名は `(2)`。21件でエラー。対象外ファイルの警告。中止。変換中の選び直しは断る。ツールを離れても変換が続き、戻ると結果が見える。
- [ ] 失敗を確認 → 実装 → 成功を確認 → コミット

### タスク5：「ZIP 画像並び替え」からの書き出し

**ファイル：** 変更 `src/tools/zip-images/ZipImagesTool.tsx`（＋テスト）・`src/styles.css`

**使うもの：** `buildEpub`、`EpubSettings`

- [ ] テストを書く：並びを変えていなくても押せる。並び替えた順で渡る。タイトルの最初の値と変更。ファイル名 `<元の名前>.epub`。対象外ファイルの警告。失敗時の文言。別の ZIP を開くとタイトルが変わる。
- [ ] 失敗を確認 → 実装 → 成功を確認 → コミット

### タスク6：余白の判定と切り抜き

**ファイル：** 作成 `src/lib/epub/trim.ts`（＋テスト）。変更 `src/lib/epub/image.ts`・`build.ts`・`logic.ts`（＋テスト）、`EpubSettings.tsx`

**提供するもの：**
```ts
// trim.ts（純粋関数）
export interface Margins { left: number; top: number; right: number; bottom: number }
export interface GrayImage { width: number; height: number; data: Uint8Array } // 明るさ 0〜255
export function findMargins(image: GrayImage): Margins | null; // null は白紙
export function planTrim(found: Margins | null, size: { width: number; height: number }, scale: number): Margins | null; // null は切らない
export function matchSpreads(plans, pages, spreads): (Margins | null)[]; // 見開きの上下をそろえる
// EpubOptions に trim: boolean を追加
```

- [ ] テストを書く：設計書 §6.1 の各条件（白・黄ばみ・黒・1辺の影・ごみ・薄いトーン・白紙）、余裕 0.5%・上限 15%・下限 1%、見開きの上下は少ないほう・高さが違う組と白紙は除く・横長と表紙は対象外。`buildEpub` では、オフと余白なしでバイト列が変わらない、切ったページの寸法が `viewport` に反映される、見開きの割り当ては元の寸法で決まる、PNG・GIF は PNG で保存される。
- [ ] 失敗を確認 → 実装 → 成功を確認 → コミット

### タスク7：切り取りの確認表示

**ファイル：** 作成 `src/lib/epub/TrimPreview.tsx`（＋テスト）。変更 両方の画面と `src/styles.css`

- [ ] テストを書く：表紙を除く等間隔の6ページ（6ページ未満なら全部）。切る部分が示される。余白なしの文言。読めない画像は「表示できません」。オフのときはボタンを出さない。
- [ ] 失敗を確認 → 実装 → 成功を確認 → コミット

### タスク8：仕上げ

- [ ] `SPEC.md`（v1.7、§6.8・§6.9）・`TASKS.md`（Phase 12）・`README.md` を更新
- [ ] ブラウザで受入確認：複数巻、500MB 前後、外部送信なし、ダークモード、幅 768px、両画面から作った EPUB と余白を切った EPUB の EPUBCheck
- [ ] 全テスト・lint・ビルド
- [ ] ブランチ全体を見直し、見つけた問題を直す
