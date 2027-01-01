import { createHash } from 'node:crypto';
import { expect, it } from 'vitest';
import { addContentSecurityPolicy } from './contentSecurityPolicy';

it('外部との通信を禁止し、index.html に直接書いたスクリプトだけを許す', () => {
  const inline = "\n  var a = 'x';\n";
  const html = `<html>
  <head>
    <meta charset="UTF-8" />
    <script type="module" src="./assets/index.js"></script>
  </head>
  <body><script>${inline}</script></body>
</html>`;
  const policy = /<meta charset="UTF-8" \/>\s*<meta http-equiv="Content-Security-Policy" content="([^"]+)" \/>/.exec(
    addContentSecurityPolicy(html),
  )![1];
  const hash = createHash('sha256').update(inline).digest('base64');
  expect(policy.split('; ')).toEqual(
    expect.arrayContaining([
      "default-src 'self'",
      `script-src 'self' 'sha256-${hash}'`,
      "connect-src 'self'",
      "img-src 'self' blob: data:",
    ]),
  );
});
