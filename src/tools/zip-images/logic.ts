import { validateBatchCount } from '../../lib/batch';

export const ZIP_TYPE_ERROR = 'ZIP ファイルを選択してください';
export const ZIP_SIZE_ERROR = 'ファイルサイズは500MB以下にしてください';
export const NO_IMAGES_IN_ZIP_ERROR = 'ZIPの中に画像が見つかりませんでした';
export const MULTIPLE_DIRS_ERROR = '画像が複数のフォルダに分かれているZIPには対応していません';

/** ZIP の最大サイズ = 500MB（ちょうどは許可、超過はエラー）。 */
export const MAX_ZIP_BYTES = 500 * 1024 * 1024;

/** 一度に扱える画像の上限枚数。 */
export const MAX_ZIP_IMAGES = 1000;

/** これを超える数字は日付などとみなし、画像の番号として扱わない。 */
export const MAX_IMAGE_NUMBER = 99999;

export interface ZipImage {
  /** ZIP 内の元のパス。並び替えの間、画像を指す ID として使う。 */
  path: string;
  /** フォルダを除いたファイル名 */
  name: string;
  /** 拡張子を除いた名前 */
  stem: string;
  /** ドット付きの拡張子。元の大文字小文字のまま */
  ext: string;
  /** stem の最後の数字の並び。なければ null */
  number: number | null;
}

export interface ZipContents {
  /** 画像のあるフォルダ。区切りは `/`、末尾にも `/` を付ける（直下なら空文字） */
  dir: string;
  /** 自然順（エクスプローラーと同じ順）に並んだ画像 */
  images: ZipImage[];
  /** 画像以外のファイルのパス（元のまま） */
  others: string[];
}

const IMAGE_NAME = /^(.*)(\.(?:jpe?g|png|webp|gif|bmp))$/i;
const OS_FILE = /^(?:thumbs\.db|desktop\.ini|\.ds_store|\._.*)$/i;

// 数字を数値として比べる自然順。Windows に合わせ大文字小文字は区別しない。
const naturalOrder = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });

/**
 * ZIP ファイルを拡張子とサイズで検証する。エラーは日本語、正常は null。
 * MIME は OS により application/zip・application/x-zip-compressed・空と変わるため見ない。
 */
export function validateZipFile(file: { name: string; size: number }): string | null {
  if (!file.name.toLowerCase().endsWith('.zip')) return ZIP_TYPE_ERROR;
  if (file.size > MAX_ZIP_BYTES) return ZIP_SIZE_ERROR;
  return null;
}

/** 古い Windows 製ソフトが作る ZIP は区切りが `\` のことがあるため `/` にそろえる。 */
export function normalizeSeparators(path: string): string {
  return path.replace(/\\/g, '/');
}

function imageNumber(stem: string): number | null {
  const digits = /(\d+)\D*$/.exec(stem);
  if (!digits) return null;
  const n = Number(digits[1]);
  return n <= MAX_IMAGE_NUMBER ? n : null;
}

/** ZIP 内のファイルを画像とそれ以外に分ける。OS が作る管理ファイルは取り除く。 */
export function classifyEntries(paths: readonly string[]): ZipContents | { error: string } {
  const images: ZipImage[] = [];
  const others: string[] = [];
  const dirs = new Set<string>();

  for (const path of paths) {
    const normalized = normalizeSeparators(path);
    const nameStart = normalized.lastIndexOf('/') + 1;
    const name = normalized.slice(nameStart);
    if (normalized.startsWith('__MACOSX/') || OS_FILE.test(name)) continue;

    const image = IMAGE_NAME.exec(name);
    if (!image) {
      others.push(path);
      continue;
    }
    const [, stem, ext] = image;
    images.push({ path, name, stem, ext, number: imageNumber(stem) });
    dirs.add(normalized.slice(0, nameStart));
  }

  if (images.length === 0) return { error: NO_IMAGES_IN_ZIP_ERROR };
  if (dirs.size > 1) return { error: MULTIPLE_DIRS_ERROR };
  const countError = validateBatchCount(images.length, MAX_ZIP_IMAGES);
  if (countError) return { error: countError };

  images.sort((a, b) => naturalOrder.compare(a.name, b.name));
  return { dir: [...dirs][0], images, others };
}
