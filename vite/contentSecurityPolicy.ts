import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

/**
 * 外部のサイトとの通信を、ブラウザに禁止させる設定（Content Security Policy）を加える。
 * 入力した内容を外に送らないこと（SPEC §2.1-1）を、コードの書き方だけに頼らないため。
 * index.html に直接書いたスクリプトは、中身のハッシュで許す。
 */
export function addContentSecurityPolicy(html: string): string {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(
    ([, code]) => `'sha256-${createHash('sha256').update(code).digest('base64')}'`,
  );
  const policy = [
    "default-src 'self'",
    `script-src ${["'self'", ...hashes].join(' ')}`,
    // Markdown の表の文字揃えなど、要素に直接付けるスタイルのため
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  const charset = '<meta charset="UTF-8" />';
  return html.replace(
    charset,
    `${charset}\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
  );
}

/** ビルドした index.html にだけ加える（開発サーバーは、自動更新のために別の通信を使う）。 */
export function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: { order: 'post', handler: addContentSecurityPolicy },
  };
}
