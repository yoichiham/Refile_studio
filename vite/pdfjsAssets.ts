import { createReadStream, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';

/** pdfjs-dist に付いている、文字コードの対応表と代わりの書体 */
const DIRS = ['cmaps', 'standard_fonts'];

/**
 * 書体を埋め込んでいない PDF を表示するためのデータを、pdfjs-dist から `pdfjs/` の下に配る。
 * pdf.js が必要なときだけ読みに来る（src/lib/pdfjs.ts）。ないと日本語の文字が消える。
 */
export function pdfjsAssets(): Plugin {
  const root = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'));
  const files = new Map(
    DIRS.flatMap((dir) =>
      readdirSync(join(root, dir)).map((name) => [`pdfjs/${dir}/${name}`, join(root, dir, name)]),
    ),
  );
  return {
    name: 'pdfjs-assets',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files.get((req.url ?? '').slice(1));
        if (file) createReadStream(file).pipe(res);
        else next();
      });
    },
    generateBundle() {
      for (const [fileName, path] of files) {
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path) });
      }
    },
  };
}
