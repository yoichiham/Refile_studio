// PDF を扱うツールで共通のエラーメッセージ（SPEC §6.5〜§6.7）。
/** 開くのにパスワードが要る PDF */
export const PDF_PASSWORD_ERROR = 'パスワードで保護された PDF は開けません';
/** パスワードなしで開けても、結合やページ操作ができない PDF を含む */
export const PDF_LOCKED_ERROR = 'パスワードや編集制限の付いた PDF は操作できません';
export const PDF_LOAD_ERROR = 'ファイルを読み込めませんでした';

/** pdf-lib の例外を日本語メッセージに変換する。暗号化は専用メッセージ。 */
export function mapPdfLibError(e: unknown): string {
  const name = (e as { name?: string } | null)?.name ?? '';
  const message = (e as { message?: string } | null)?.message ?? '';
  if (name.includes('Encrypted') || /encrypt/i.test(message)) {
    return PDF_LOCKED_ERROR;
  }
  return PDF_LOAD_ERROR;
}
