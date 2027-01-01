# CLAUDE.md — Refile.studio

このリポジトリで作業する際の指針。詳細仕様は [SPEC.md](./SPEC.md)、実装計画は [TASKS.md](./TASKS.md) を参照する。

## プロジェクト概要

ブラウザだけで完結するファイル変換ユーティリティ集（テキスト/画像/PDF/Markdown）。サーバー送信なし・データ永続化なし。個人・友人用、GitHub Pages 配信。詳細は SPEC.md §1。

## 絶対ルール

- 入力（テキスト/画像/PDF）を絶対にネットワーク送信しない。すべてブラウザ内で処理する。理由：プライバシーが本ツールの核（SPEC §2.1-1）。
- 入力データを永続化しない（localStorage 等に保存しない）。理由：同上、リロードで消えてよい設計（SPEC §2.1-2）。**唯一の例外**はテーマ設定（`refile.theme`、`system`/`light`/`dark` の3値のみ）。
- ツール追加はレジストリ経由のみ。ルート/サイドバーを個別ハードコードしない。理由：拡張容易性が設計目的（SPEC §2.1-4）。

## 言語・コミュニケーション

- 思考・推論・計画は英語。ユーザー向けの説明・質問・UI文言はすべて日本語。
- 曖昧な指示は推測せず確認する。冗長な前置きは省く。

## 技術スタック

- React + TypeScript + Vite / react-router(HashRouter) / pdfjs-dist + JSZip / pdfmake + Noto Sans JP / pdf-lib（PDF編集）/ heic-to（HEIC）/ @breezystack/lamejs + Web Audio API（音声）/ vite-plugin-pwa / Canvas API。詳細は SPEC §2。
- **依存の落とし穴**：
  - **Vite base**：`base: './'`（相対パス）。HashRouter と組み合わせるとリポジトリ名に依存せずアセットが解決できる。固定パスにするなら `'/<リポジトリ名>/'` だが本プロジェクトでは不採用。
  - **ルーター**：必ず HashRouter。BrowserRouter は Pages で直アクセス/リロード時に404になる。
  - **pdfjs worker**：`GlobalWorkerOptions.workerSrc` を Vite の `?url` インポートで設定。バージョン不一致でレンダリング失敗。
  - **pdfjs の文字データ**：書体を埋め込んでいない PDF は、`cMapUrl` と `standardFontDataUrl` がないと日本語が消える。`vite/pdfjsAssets.ts` が pdfjs-dist から `pdfjs/` の下に配る。PDF は必ず `src/lib/pdfjs.ts` の `openPdf` で開く。
  - **Noto Sans JP**：全グリフ埋め込みはバンドル数MB級。動的 fetch → pdfmake vfs 登録で回避。
  - **canvas.toBlob**：品質引数は JPEG/WebP のみ有効、PNG は無視される。
  - **pdf-lib**：WebP/GIF/BMP は直接埋め込めない（embedPng/embedJpg のみ）。Canvas で PNG/JPEG に正規化してから埋め込む。
  - **ffmpeg.wasm は不採用**：マルチスレッド版は SharedArrayBuffer（COOP/COEP ヘッダ）必須だが GitHub Pages はカスタムヘッダ不可。音声は Web Audio API（decodeAudioData）＋ lamejs で実装。**Safari は FLAC をデコードできない**点に注意。
  - **HEIC の MIME は不定**：OS により `image/heic` が空になることがあるため、HEIC/HEIF は**拡張子でバリデーション**する。
  - **heic-to / lamejs は Web Worker の中だけで使う**：heic-to（約3.2MB）は `heic.worker.ts`、lamejs は `encoder.ts`（`audio.worker.ts` から使う）だけが import する。画面側から import するとメインバンドルが肥大し、変換中に画面が固まる。heic-to は CSP に触れない `heic-to/csp` を使う。
  - **動的 import は `loadPart` で包む**（`src/lib/part.ts`）：新しい版の公開後に古いタブで部品を読めないとき、「ファイルが壊れている」といった見当違いの案内をしないため。
  - **写真の向き**：`<img>` で読んだ画像は向き（Exif）が反映済み、pdf-lib の `embedJpg` は反映しない。Canvas で描き直すと撮影日時も消えるため `withTakenAt`（`src/lib/photo/exif.ts`）で戻す。位置情報は戻さない。
  - **`AudioContext` で音声をデコードしない**：つないでいる機器（Bluetooth の通話用なら 16kHz）に合わせて音質が落ちる。`OfflineAudioContext` を使う。
  - **重い Blob 生成**：Uint8Array から Blob を作る際は TS 5.7 の型制約（ArrayBufferLike）回避のため `src/lib/download.ts` の `bytesToBlob` を使う。
  - **PWA**：Service Worker / manifest の scope を base path（`'./'`）に整合させる。ズレるとオフライン時に読み込めない。1ファイル 4MB を超える部品は `maximumFileSizeToCacheInBytes` を上げないとオフラインで使えない。
  - **更新は利用者に選んでもらう**（`src/app/appUpdate.ts`）：`registerType: 'prompt'`。自動で切り替えると、開いたままのタブで変換部品を読めなくなる。
  - **外部との通信は CSP で禁止**（`vite/contentSecurityPolicy.ts`）：ビルドした index.html にだけ付くため、`npm run dev` では気づけない。外部の URL・`blob:` の Worker・`eval` に関わる変更は `npm run build` ＋ `npm run preview` で確かめる。Web Worker の中には効かない。

## 設計上の不変条件（破ってはならない）

1. ネットワーク送信なし・永続化なし（SPEC §2.1-1,2）。
2. GitHub Pages base path と HashRouter 前提、絶対パス直書き禁止（SPEC §2.1-3）。

## ディレクトリ構成方針

- `src/tools/<tool-id>/` に各ツールをまとめる（UI ＋ 純粋ロジックを分離）。
- `src/tools/registry.tsx` にツール登録。サイドバー/ルート/ホームの「使えるツール」はここから生成（`accept` に受け付けるファイルを書く）。
- `src/lib/` に共有ユーティリティ（ファイル名生成・ダウンロード・バリデーション、並べ替えの画面 `reorder/`、写真の付加情報 `photo/`）。
- `vite/` にビルド時だけ使う自作プラグイン。
- 肥大化したら機能単位で分割。

## 開発コマンド

```bash
npm install
npm run dev      # ローカル開発
npm run test     # Vitest
npm run build    # 本番ビルド
npm run preview  # ビルド確認
# デプロイは GitHub Pages（gh-pages or GitHub Actions）
```

## 進め方

- **TDD**：純粋ロジック（バリデーション・ファイル名生成・アスペクト比計算・Markdown→pdfmake変換）は先にテスト（Vitest）。Canvas/PDF レンダリング等 jsdom で困難な層はロジックを純粋関数に分離してテストし、描画は手動/結合で確認。
- **TASKS.md のチェック**：項目完了で `- [ ]` を `- [x]` にして DONE。
- 破壊的操作（大規模リファクタ・ファイル削除）は事前に方針説明し承認を得る。
- エラー対応は試行錯誤に頼らず、ログと該当ファイルを分析し根本原因を特定してから修正する。
