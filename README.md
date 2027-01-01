# Refile.studio

ブラウザだけで完結するファイル変換ユーティリティ集。

**公開URL**: https://yoichiham.github.io/Refile_studio/

## 特徴

- **プライバシー優先** — ファイルやテキストはすべて端末内で処理。サーバーへの送信なし。外部のサイトとの通信は、ブラウザの機能（Content Security Policy）でも禁止。
- **インストール不要** — ブラウザだけで動く。ホームにファイルを落とすと、使えるツールを選べる。
- **PWA 対応** — 初回ロード後はオフラインでも利用可能。Markdown→PDF の日本語フォント（約8.8MB）は、オンライン中に Markdown ツールを開くとバックグラウンドで自動取得（Save-Data/低速回線時は手動取得ボタンに切替）。
- **新しい版の案内** — 新しい版が公開されると画面の上に案内が出る。「再読み込み」を押すまでは、今の版で作業を続けられる。

## ツール一覧

| カテゴリ | ツール | 概要 |
|---------|--------|------|
| テキスト | Markdown | Markdown を編集し、`.md` または PDF として書き出し。`.md` ファイルのドラッグ&ドロップ読み込み・ライブプレビュー付き。外部の画像は、通信を避けるため読み込みません。 |
| 画像 | 画像変換 | リサイズ・フォーマット変換（PNG / JPEG / WebP、50枚までまとめて）と、複数画像を1つの PDF にまとめる機能をタブ切替で利用。横長画像は自動で横向きページに。写真は撮影日時だけを引き継ぎ、位置情報は残しません。 |
| 画像 | HEIC 変換 | iPhone の HEIC / HEIF 写真を JPEG / PNG に変換（品質選択・プレビュー付き、20枚までまとめて）。写真は撮影日時だけを引き継ぎ、位置情報は残しません。 |
| 画像 | ZIP 画像並び替え | ZIP に入った連番画像を「100 を 119 の後ろへ」のように並び替え、名前を付け直した ZIP として書き出し。画質は変わりません。EPUB としても保存できます。 |
| 画像 | ZIP → EPUB 変換 | 漫画などの画像が入った ZIP を、右開き（左開きも可）で読める EPUB に変換。複数巻をまとめて処理でき、余白の自動切り落としも選べます。 |
| 音声 | オーディオ変換 | FLAC / WAV / MP3 / M4A などの音声を MP3（ビットレート選択）または WAV に変換。※FLAC のデコードは Safari 非対応。 |
| PDF | PDF → 画像 | PDF の各ページを JPEG / PNG に変換。1ページは単体 DL、複数ページは ZIP。 |
| PDF | PDF 結合 | 複数の PDF を順番通りに1つに結合。名前順・ドラッグで並べ替え。 |
| PDF | PDF ページ操作 | ページのサムネイルを見ながら、並べ替え（「30-32 ページを 2 ページの後ろへ」のような番号指定も可）・回転・削除・抽出・1ページずつに分割。 |

## 技術スタック

| 役割 | ライブラリ |
|------|-----------|
| UI フレームワーク | React 18 + TypeScript + Vite |
| ルーティング | react-router-dom（HashRouter） |
| PDF レンダリング | pdfjs-dist |
| PDF 生成・編集 | pdf-lib |
| Markdown → PDF | pdfmake + Noto Sans JP（動的フェッチ） |
| Markdown パース | markdown-it |
| HEIC デコード | heic-to（libheif WASM・Web Worker） |
| 音声デコード / MP3 エンコード | Web Audio API / @breezystack/lamejs（Web Worker） |
| ZIP / EPUB の読み込み・生成 | JSZip |
| PWA | vite-plugin-pwa（Workbox） |
| テスト | Vitest + @testing-library/react |

## 開発

```bash
npm install
npm run dev      # 開発サーバー起動
npm run test     # ユニットテスト（Vitest）
npm run build    # 本番ビルド
npm run preview  # ビルド確認
```

## デプロイ

`main` ブランチへの push で GitHub Actions が自動的にビルドし、GitHub Pages へデプロイします。

**初回セットアップ**（GitHub リポジトリ側）:

1. **Settings → Pages → Source** を `GitHub Actions` に設定
2. `main` ブランチに push するとワークフローが起動

## プライバシーポリシー

このツールで扱うすべてのデータ（テキスト・画像・PDF）はブラウザ内のみで処理され、外部サーバーには一切送信されません。ページをリロードするとデータは消去されます。
