/** 次に開くツールに渡すファイル */
let waiting: File[] = [];

/**
 * 次に開くツールに、ファイルを渡す。
 * そのツールの受け取り枠（useDropzone）に落とされたのと同じ扱いになる。
 */
export function handOver(files: File[]): void {
  waiting = files;
}

/** 渡されたファイルを受け取る。2度目からは空になる。 */
export function takeHandedOver(): File[] {
  const files = waiting;
  waiting = [];
  return files;
}
