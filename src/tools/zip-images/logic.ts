import { validateBatchCount } from '../../lib/batch';
import { parsePageRange } from '../../lib/pageRange';
import { compareLikeExplorer } from './explorerOrder';

export const ZIP_TYPE_ERROR = 'ZIP ファイルを選択してください';
export const ZIP_SIZE_ERROR = 'ファイルサイズは500MB以下にしてください';
export const NO_IMAGES_IN_ZIP_ERROR = 'ZIPの中に画像が見つかりませんでした';
export const MULTIPLE_DIRS_ERROR = '画像が複数のフォルダに分かれているZIPには対応していません';
export const DUPLICATE_NAMES_ERROR = 'ZIPの中に同じ名前のファイルが複数あるため操作できません';
export const NUMBER_FORMAT_ERROR = '番号の形式が正しくありません（例: 100 または 100-102）';
export const TARGET_IN_MOVED_ERROR = '移動先には、動かす画像以外の番号を指定してください';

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

const MAX_LISTED_FILES = 3;

/** ファイル名を「a.txt、b.txt、c.txt ほか2件」の形で並べる。 */
export function listFiles(paths: readonly string[]): string {
  const listed = paths.slice(0, MAX_LISTED_FILES).map(normalizeSeparators).join('、');
  const rest = paths.length - MAX_LISTED_FILES;
  return rest > 0 ? `${listed} ほか${rest}件` : listed;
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
  const seen = new Set<string>();

  for (const path of paths) {
    const normalized = normalizeSeparators(path);
    const nameStart = normalized.lastIndexOf('/') + 1;
    const name = normalized.slice(nameStart);
    if (normalized.startsWith('__MACOSX/') || OS_FILE.test(name)) continue;
    // 区切りをそろえて書き出すため、`a\b` と `a/b` が両方あると片方が消えてしまう
    if (seen.has(normalized)) return { error: DUPLICATE_NAMES_ERROR };
    seen.add(normalized);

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

  images.sort((a, b) => compareLikeExplorer(a.name, b.name));
  return { dir: [...dirs][0], images, others };
}

/** 番号の指定を path の配列に解決する。1つでも特定できなければ何も動かさない。 */
function resolveNumbers(
  input: string,
  images: readonly ZipImage[],
): { paths: string[] } | { error: string } {
  const halfWidth = input.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  // 空欄は parsePageRange では「全ページ」の意味になるため、先に弾く
  if (halfWidth.trim() === '') return { error: NUMBER_FORMAT_ERROR };
  // parsePageRange は空白を取り除くため、「1 2」が 12 番になり別の画像が動いてしまう
  if (/\d\s+\d/.test(halfWidth)) return { error: NUMBER_FORMAT_ERROR };
  const range = parsePageRange(halfWidth, MAX_IMAGE_NUMBER, 0);
  if ('error' in range) return { error: NUMBER_FORMAT_ERROR };

  const byNumber = new Map<number, string[]>();
  for (const { number, path } of images) {
    if (number !== null) byNumber.set(number, [...(byNumber.get(number) ?? []), path]);
  }
  const missing = range.pages.find((n) => !byNumber.has(n));
  if (missing !== undefined) return { error: `${missing}番の画像はありません` };
  const duplicated = range.pages.find((n) => byNumber.get(n)!.length > 1);
  if (duplicated !== undefined) {
    return { error: `${duplicated}番の画像が複数あります。ドラッグで動かしてください` };
  }
  return { paths: range.pages.flatMap((n) => byNumber.get(n)!) };
}

/**
 * 「100-102 を 119 へ」の入力を解釈する。番号は常に元のファイル名の番号を指す
 * （現在位置で数えると、続けて動かしたときに番号がずれて別の画像が動くため）。
 */
export function parseMove(
  source: string,
  target: string,
  images: readonly ZipImage[],
): { moved: string[]; target: string } | { error: string } {
  const from = resolveNumbers(source, images);
  if ('error' in from) return from;
  const to = resolveNumbers(target, images);
  if ('error' in to) return to;
  if (to.paths.length !== 1) return { error: NUMBER_FORMAT_ERROR };
  if (from.paths.includes(to.paths[0])) return { error: TARGET_IN_MOVED_ERROR };
  return { moved: from.paths, target: to.paths[0] };
}

export type MoveSide = 'before' | 'after';

/**
 * moved を、今の並び順を保ったまま target の前後へ移す。
 * 並びが変わらなければ order をそのまま返す（呼び出し側は === で判定できる）。
 */
export function moveItems(
  order: readonly string[],
  moved: readonly string[],
  target: string,
  side: MoveSide,
): readonly string[] {
  const movedSet = new Set(moved);
  if (movedSet.has(target)) return order;
  const next = order.filter((path) => !movedSet.has(path));
  const at = next.indexOf(target) + (side === 'after' ? 1 : 0);
  next.splice(at, 0, ...order.filter((path) => movedSet.has(path)));
  return isSameOrder(order, next) ? order : next;
}

/** カードの左半分に落としたら前、右半分なら後ろに入れる。 */
export function dropSide(clientX: number, rect: { left: number; width: number }): MoveSide {
  return clientX < rect.left + rect.width / 2 ? 'before' : 'after';
}

/**
 * 表示サイズを変えたあとも画面の同じ位置に残すカードを選ぶ（なければ -1）。
 * preferred の番号を先頭から見て、見えていればそれを、なければ見えている最初のカードを選ぶ。
 * viewTop〜viewBottom に中央が入っていれば「見えている」とみなす。
 */
export function pickAnchor(
  cards: readonly { top: number; bottom: number }[],
  preferred: readonly number[],
  viewTop: number,
  viewBottom: number,
): number {
  const isVisible = (card: { top: number; bottom: number } | undefined) => {
    if (!card) return false;
    const center = (card.top + card.bottom) / 2;
    return center > viewTop && center < viewBottom;
  };
  return preferred.find((index) => isVisible(cards[index])) ?? cards.findIndex(isVisible);
}

export function isSameOrder(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((path, i) => path === b[i]);
}

/**
 * 並び替え後のファイル名を決める。元の名前の並びを「席」とみなし、i 番目の画像に
 * i 番目の席の名前と、その画像自身の拡張子を付ける（桁数・接頭辞・欠番が保たれる）。
 * 001.jpg と 001.png のように席の名前が重なると、並び替え後に衝突しうるため、
 * そのときだけ全体を 001 からの連番にする。
 */
export function planNames(
  images: readonly ZipImage[],
  order: readonly string[],
): { names: Map<string, string>; renumbered: boolean } {
  const unchanged = isSameOrder(
    images.map((image) => image.path),
    order,
  );
  if (unchanged) {
    return { names: new Map(images.map(({ path, name }) => [path, name])), renumbered: false };
  }

  // Windows は大文字小文字を区別しないため、a.jpg と A.png も重なりとみなす
  const renumbered = new Set(images.map((i) => i.stem.toLowerCase())).size < images.length;
  const width = Math.max(3, String(images.length).length);
  const seats = images.map((image, i) =>
    renumbered ? String(i + 1).padStart(width, '0') : image.stem,
  );
  const extByPath = new Map(images.map(({ path, ext }) => [path, ext]));
  const names = new Map(order.map((path, i) => [path, `${seats[i]}${extByPath.get(path)}`]));
  return { names, renumbered };
}

/** 本のタイトルの最初の値。ZIP の名前から拡張子を除く。 */
export function titleFromZipName(zipName: string): string {
  return zipName.replace(/\.zip$/i, '').trim() || zipName;
}

/** 書き出す ZIP の名前。元のファイルと並べて置いても区別できるようにする。 */
export function outputZipName(originalName: string): string {
  return `${originalName.replace(/\.zip$/i, '')}_並び替え.zip`;
}
