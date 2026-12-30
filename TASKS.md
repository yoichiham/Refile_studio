# TASKS.md — Refile.studio 実装計画

仕様は [SPEC.md](./SPEC.md) を参照。各項目の実装が完了したら `- [ ]` を `- [x]` にして DONE にする。
実装順序は「基盤（プロジェクト/ルーティング/レジストリ）→ 軽量ツール → 重量ツール → 仕上げ」。TDD（純粋ロジックは先にテスト）を基本とする。
※ Canvas/PDF レンダリング層は jsdom で自動テストが困難なため、ロジックを純粋関数に切り出してユニットテストし、描画は手動/結合で検証する。

---

## Phase 0：プロジェクト基盤

- [x] Vite + React + TypeScript プロジェクト作成
- [x] 依存追加（react-router-dom, pdfjs-dist, jszip, pdfmake, markdown-it, pdf-lib, vite-plugin-pwa, vitest, @testing-library/react）
- [x] vite.config の `base` を `'/<リポジトリ名>/'` に設定（GitHub Pages）
- [x] ESLint / Prettier / tsconfig（strict）設定
- [x] ディレクトリ構成作成（src/app, src/tools, src/lib）
- [x] HashRouter ＋ アプリ雛形（サイドバーレイアウト・トップ画面）
- [x] ツールレジストリ（ToolDefinition 型・registry.ts・サイドバー/ルート自動生成）

## Phase 1：共有ユーティリティ

- [x] ファイル名生成 `YYYYMMDD_HHMMSS` ＋テスト
- [x] Blob ダウンロードユーティリティ
- [x] 共通バリデーション（空文字/サイズ/形式判定）＋テスト
- [x] ドラッグ&ドロップ共通フック（`useDropzone`）＋テスト

## Phase 2：Markdown ツール（id: markdown）

- [x] 純粋ロジック（空欄判定・.md Blob生成・ファイル名）＋テスト
- [x] Markdown→pdfmake 定義マッピング（見出し/段落/リスト/表/コード/強調、未対応はプレーンへフォールバック）＋テスト
- [x] Noto Sans JP 動的ロード → vfs 登録
- [x] UI（テキストエリア・ライブプレビュー・EDIT/SPLIT/PREVIEW モード切替）
- [x] EXPORT ドロップダウン（.md / PDF）
- [x] COPY ボタン（コピー完了フィードバック 3 秒）
- [x] .md ファイルの D&D 読み込み（エディタ領域にドロップ → 内容＋ファイル名を反映）
- [x] **Windows 文字化け対策**：.md 出力に UTF-8 BOM + CRLF 正規化を付与（PR #4）
- [x] 受入：正常DL（.md / PDF） / 空欄エラー / .md D&D読み込み / 日本語文字化けなし / Windows メモ帳対応

## Phase 3：画像変換ツール（id: image）

- [x] アスペクト比計算ロジック＋テスト
- [x] バリデーション（形式/サイズ範囲/10MB）＋テスト（境界値含む）
- [x] Canvas 描画・toBlob・GIF 1フレーム化
- [x] UI（タブ切替：リサイズ・変換 / 画像→PDF）
- [x] 画像→PDF：自動ページ向き（横長→A4横、縦長→A4縦）、余白20mm、比率維持
- [x] ドロップ後サムネイル一覧表示
- [x] **削除ボタン**：選択画像・寸法・プレビューをクリア（PR #3）
- [x] **YouTube サムネイルプリセット**：1280×720 中央クロップ（`coverCropRect`）＋ JPEG 品質二分探索で 2MB 以下に自動圧縮（`findQualityForMaxSize`）＋テスト
- [x] 受入：各エラー文言 / 境界値 / PNG・JPEG・WebP 出力 / 横長画像が横向きページになること / 削除ボタン動作 / YouTube プリセット（1280×720・JPEG・2MB以下・クロップ解除）
- [x] 複数ファイル一括リサイズ（1枚=従来UI維持・2枚以上=パーセント/長辺指定のみの一括ZIP、最大50件、各画像は自身の縦横比を保って個別リサイズ）（v1.5）

## Phase 4：PDF → 画像（id: pdf-to-image）

- [x] pdfjs worker 設定（`?url`）
- [x] ページ→canvas→JPEG 変換ロジック（品質切替: 150dpi/300dpi）
- [x] 1枚DL / 複数ページ ZIP（JSZip）
- [x] パスワード保護・破損のエラーハンドリング＋ロード表示
- [x] UI（アップロード・品質選択・進捗）
- [x] PDFの1ページ目サムネイル表示（`src/lib/pdfThumbnail.ts`）
- [x] **品質を4段階に拡張**：低（96dpi/70%）/ 標準（150dpi/80%）/ 高（300dpi/90%）/ 最高（600dpi/95%）（PR #3）
- [x] **削除ボタン**＆**大きなプレビュー**：ファイル選択後に1ページ目を520px幅で表示、クリアボタン追加（PR #3）
- [x] 受入：1枚/ZIP / 4段階品質切替 / 規定エラー / 100ページ完走 / Windows対応
- [x] **PNG出力対応・ページ範囲指定**：出力フォーマットにPNGを追加、`1-5,10,20-25`形式のページ範囲入力（全角記号対応）、`readPdfInfo`で総ページ数とサムネイルを1回のドキュメントオープンで取得（v1.5）

## Phase 5：PDF 結合（id: pdf-merge）

- [x] pdf-lib で複数PDFを順に結合
- [x] パスワード保護・破損のエラーハンドリング
- [x] UI（複数PDFアップロード・並び順・D&D・エラー）
- [x] PDFの1ページ目サムネイル一覧表示
- [ ] 受入：連結順 / 1ファイル以下エラー / 規定エラー文言（手動確認は未実施）

## Phase 6：PDF ページ操作（id: pdf-pages）

- [x] pdfjs-dist でページサムネイル描画（Phase 4 基盤流用）
- [x] pdf-lib でページ並べ替え/削除/抽出 → 出力（複数抽出は ZIP）
- [x] UI（サムネイル一覧・選択/並べ替え・D&D・エラー）
- [ ] 受入：並べ替え/削除/抽出反映 / 複数抽出ZIP / 規定エラー（手動確認は未実施）
- [x] **ページ回転・範囲選択・全削除復帰**：90度単位の相対回転（`combineRotation`で元の回転角に加算、絶対値セットしない）、`1-5,10,20-25`形式の範囲選択で絞り込み、全削除後も「全ページを復元」で復帰可能に（v1.5）

## Phase 7：UI ポリッシュ（v1.2-1.3）

- [x] ミニサイドバー（折りたたみ時 60px 幅・アイコンのみ表示）
- [x] サイドバー背景色（薄いグレー）
- [x] ナビゲーション項目のフォント色濃く（`--text-nav` CSS変数、#4a5163）（PR #3）
- [x] COPY ボタンのコピー完了フィードバック（3秒間表示）
- [x] ファイル名入力欄の枠線表示
- [x] favicon（favicon.svg）・PWA manifest
- [x] Markdown エディタの placeholder 色を薄く（`--placeholder` CSS変数、#c4c9d2）（PR #3）
- [x] PDF→画像の削除ボタン・大きなプレビュー表示（PR #3）
- [x] 画像変換の削除ボタン追加（PR #3）

## Phase 8：仕上げ・デプロイ（完了）

- [x] アプリ名・favicon・トップ説明
- [x] 全ツール共通のエラーハンドリング/ローディング統一
- [x] 結合テスト・主要フロー手動検証（ネットワーク送信なしを DevTools で確認）
- [x] ビルド成功確認・preview 確認
- [x] PWA：vite-plugin-pwa 設定（manifest・Service Worker・autoUpdate・TTF runtime cache）
- [x] オフライン動作確認（ネット切断で各ツールが動く）
- [x] 日本語フォントのオフライン取得を自動化：Markdown ツールを開くとバックグラウンドで自動プリフェッチ（`requestIdleCallback`、Save-Data/低速回線時は手動「今すぐ取得」ボタンに切替）（v1.5）
- [x] ダークモード：システム/ライト/ダークの3値切替（サイドバー下部トグル）、`<html data-theme>` 方式でCSSは`[data-theme='dark']`1ブロックのみ、`localStorage`（`refile.theme`）に選択値のみ保存、FOUC対策のインラインスクリプトをindex.htmlに追加、PDFサムネイル等の紙面は`--canvas-paper`で白固定（v1.5）
- [x] GitHub Pages デプロイ（GitHub Actions、https://yoichiham.github.io/Refile_studio/）
- [x] README 作成・SPEC.md 更新（v1.3）

## Phase 9：HEIC 変換ツール（id: heic）（v1.4）

- [x] 純粋ロジック（出力形式 mime/ext・拡張子＆サイズバリデーション）＋テスト
- [x] heic2any 動的 import の変換ラッパ（`convert.ts`）
- [x] UI（D&D・JPEG/PNG 切替・品質スライダー・変換後プレビュー・削除ボタン）
- [x] アイコン `heic` 追加・レジストリ登録（image グループ）
- [x] 受入：.heic/.heif 許可・非対応拡張子/50MB超エラー・JPEG/PNG 出力（実機確認）
- [x] 複数ファイル一括変換（1枚=従来UI維持・2枚以上=一覧＋一括ZIP、最大20件、部分失敗時は成功分のみ配布）（v1.5）

## Phase 10：オーディオ変換ツール（id: audio）（v1.4）

- [x] 純粋ロジック（`floatTo16BitPCM`・`encodeWav`・形式 mime/ext・拡張子＆サイズバリデーション）＋テスト
- [x] Web Audio デコード＋ lamejs 動的 import の MP3 エンコード（`encode.ts`）
- [x] UI（D&D・MP3/WAV 切替・ビットレート選択・Safari FLAC 非対応の注記・削除ボタン）
- [x] アイコン `audio` 追加・新カテゴリ「オーディオツール」追加・レジストリ登録
- [x] 受入：WAV→MP3/WAV 変換（実機 E2E）・非対応拡張子/100MB超エラー・デコード失敗エラー

## Phase 11：ZIP 画像並び替えツール（id: zip-images）（v1.6）

- [x] 純粋ロジック（ZIP 内の分類・自然順・番号の解析・移動・名前の付け直し）＋テスト
- [x] JSZip での読み込みと書き出し（Shift_JIS のファイル名・パスワード付き/破損の判別・バイト列と更新日時の維持）＋テスト
- [x] UI（番号で移動・ドラッグ・←→・1つ戻す/最初に戻す・サムネイルの順次作成・操作の固定表示）＋テスト
- [x] アイコン `zip-images` 追加・レジストリ登録（image グループ）
- [x] 受入（Mac のブラウザ）：150枚で 100→119 の後ろへ移動し全画像の中身が一致 / 495MB・1000枚で完走 / 外部通信なし / ダークモード・幅768px
- [x] サムネイルの表示サイズ切り替え（小・中・大、見ていた位置を維持）＋テスト。横長の画像の左右が切れる不具合も修正（PDF ページ操作と共通のスタイル）
- [ ] 受入（Windows 実機）：エクスプローラーで作った ZIP の読み込み / 書き出した ZIP を展開したときの名前と並び順 / 枝番のある名前（`119 (2).jpg`・`119.jpg`・`119_2.jpg`・`119-2.jpg`）がツールの表示と同じ順に並ぶか

## Phase 12：ZIP → EPUB 変換ツール（id: zip-to-epub）（v1.7）

- [x] 純粋ロジック（見開きの割り当て・OPF / nav / ページの文字列・余白の判定と切る量）＋テスト
- [x] 画像の形式の見分けと変換、JSZip での EPUB の組み立て＋テスト
- [x] UI（複数 ZIP の一覧・タイトル・綴じ方向・ずらす・余白・中止・進み具合・切り取りの確認）＋テスト
- [x] ZIP 画像並び替えからの EPUB 書き出し＋テスト
- [x] アイコン `zip-to-epub` 追加・レジストリ登録（image グループ）
- [ ] 受入（Mac のブラウザ）：EPUBCheck でエラー0 / 複数巻 / 495MB・1000枚で完走 / 外部通信なし / ダークモード・幅768px
- [ ] 受入（読書端末）：見本の EPUB で、右開き・見開き・表紙・横長ページの表示を確認
- [ ] 受入（Windows 実機・実際の漫画の ZIP）：変換と、「切り取りを確認」で余白の判定を確認

---

## 受入確認（リリース前チェック）

- [x] markdown：正常DL（.md / PDF）/ 空欄エラー / .md D&D読み込み / 日本語文字化けなし / Windows メモ帳対応（BOM + CRLF）
- [x] image（リサイズ）：自動比率補完 / 3形式出力 / 非対応・範囲外・10MB超エラー / 10.0MB成功・10.01MBエラー / 削除ボタン
- [x] image（画像→PDF）：枚数=ページ数 / 比率維持 / 横長→横向きページ / 0枚エラー / 削除ボタン
- [x] pdf-to-image：1枚DL / 複数ZIP / 4段階品質（低・標準・高・最高）/ 削除ボタン / 大きなプレビュー / パスワード・破損エラー / 100ページ
- [x] pdf-merge：連結順 / 1ファイル以下・パスワード・破損エラー
- [x] pdf-pages：並べ替え・削除・抽出反映 / 複数抽出ZIP / 規定エラー
- [x] GitHub Pages で `#/<tool-id>` 直アクセス・リロードが404にならない
- [x] 全操作でファイル/テキストのネットワーク送信が発生しない
- [x] 全ファイル系ツールでドラッグ&ドロップ投入できる
- [x] オフライン（ネット切断）で初回ロード済みなら各ツールが動作する（PWA）
- [x] UI：ミニサイドバー / ツールメニュー色濃い / placeholder色薄い / COPY フィードバック
