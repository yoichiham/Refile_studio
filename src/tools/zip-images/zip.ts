import type JSZip from 'jszip';
import type { EpubSource } from '../../lib/epub/build';
import {
  DUPLICATE_NAMES_ERROR,
  type ZipContents,
  classifyEntries,
  normalizeSeparators,
} from './logic';

export const ZIP_PASSWORD_ERROR = 'パスワードで保護されたZIPは操作できません';
export const ZIP_LOAD_ERROR = 'ファイルを読み込めませんでした';

export interface LoadedZip extends ZipContents {
  /** 画像を取り出す（サムネイル作成用）。 */
  readImage(path: string): Promise<Blob>;
  /** order の順に、names（path → 新しいファイル名）で名前を付け直した ZIP を作る。 */
  build(order: readonly string[], names: ReadonlyMap<string, string>): Promise<Blob>;
}

/** 作業中の ZIP。ツールを切り替えても残るよう、セッションストアに置く。 */
export interface ZipSession {
  fileName: string;
  zip: LoadedZip;
  /** 作成済みサムネイル（path → data URL、null は表示できない画像） */
  thumbs: Map<string, string | null>;
}

/**
 * ZIP 内のファイル名を復号する。Windows 製の ZIP は UTF-8 の印がないまま
 * Shift_JIS で書かれていることがあり、JSZip の既定（UTF-8 固定）では文字化けする。
 */
export function decodeZipName(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

/**
 * 同じ名前のファイルが 2 回登録されたかを調べられるようにする。
 * JSZip は名前をキーに持つため、同名のファイルがあると先のものをエラーなしで捨てる。
 */
function watchDuplicates(zip: JSZip): () => boolean {
  const names = new Set<string>();
  let duplicated = false;
  const addFile = zip.file as (...args: unknown[]) => unknown;
  zip.file = function (this: JSZip, ...args: unknown[]) {
    const [name, data, options] = args as [string, unknown, { dir?: boolean } | undefined];
    // 引数 1 つの呼び出しは取得なので数えない
    if (data !== undefined && !options?.dir) {
      if (names.has(name)) duplicated = true;
      names.add(name);
    }
    return addFile.apply(this, args);
  } as JSZip['file'];
  return () => duplicated;
}

async function loadZip(file: Blob): Promise<JSZip> {
  let hasDuplicates: () => boolean;
  let zip: JSZip;
  try {
    const { default: JSZip } = await import('jszip');
    zip = new JSZip();
    hasDuplicates = watchDuplicates(zip);
    await zip.loadAsync(file, {
      decodeFileName: (bytes) => decodeZipName(bytes as Uint8Array),
    });
  } catch (e) {
    const encrypted = e instanceof Error && e.message.startsWith('Encrypted zip');
    throw new Error(encrypted ? ZIP_PASSWORD_ERROR : ZIP_LOAD_ERROR);
  }
  if (hasDuplicates()) throw new Error(DUPLICATE_NAMES_ERROR);
  return zip;
}

/** ZIP を開いて中身を分類する。失敗時は日本語メッセージの Error を投げる。 */
export async function openZip(file: Blob): Promise<LoadedZip> {
  const zip = await loadZip(file);
  const entries = Object.values(zip.files).filter((entry) => !entry.dir);
  const contents = classifyEntries(entries.map((entry) => entry.name));
  if ('error' in contents) throw new Error(contents.error);

  return {
    ...contents,
    readImage: (path) => zip.files[path].async('blob'),
    build: async (order, names) => {
      const { default: JSZip } = await import('jszip');
      const out = new JSZip();
      const add = async (path: string, newPath: string) => {
        const entry = zip.files[path];
        // 中身は取り出したバイト列のまま入れる（再圧縮による画質劣化を起こさない）
        out.file(newPath, await entry.async('uint8array'), {
          date: entry.date,
          createFolders: false,
        });
      };
      for (const path of order) await add(path, `${contents.dir}${names.get(path)}`);
      for (const path of contents.others) await add(path, normalizeSeparators(path));
      return out.generateAsync({ type: 'blob', compression: 'STORE' });
    },
  };
}

/** order の順に並べた画像を、EPUB の材料にする。 */
export function epubSources(zip: LoadedZip, order: readonly string[]): EpubSource[] {
  const names = new Map(zip.images.map((image) => [image.path, image.name]));
  return order.map((path) => ({ name: names.get(path)!, read: () => zip.readImage(path) }));
}
