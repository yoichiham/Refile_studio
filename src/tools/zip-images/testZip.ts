import JSZip from 'jszip';

/** テスト用 ZIP の更新日時（ZIP の日時は2秒単位のため偶数秒にする）。 */
export const TEST_DATE = new Date(Date.UTC(2024, 4, 3, 21, 15, 30));

/** テスト用の ZIP を作る。値は各ファイルのバイト列。 */
export async function makeZip(
  files: Record<string, number[]>,
  encodeFileName?: (name: string) => string,
): Promise<Blob> {
  const zip = new JSZip();
  for (const [name, bytes] of Object.entries(files)) {
    zip.file(name, new Uint8Array(bytes), { date: TEST_DATE, createFolders: false });
  }
  return zip.generateAsync({ type: 'blob', ...(encodeFileName && { encodeFileName }) });
}

/** 書き出した ZIP を読み直し、ファイル名 → バイト列にする。 */
export async function readBack(blob: Blob): Promise<{ out: Record<string, number[]>; zip: JSZip }> {
  const zip = await JSZip.loadAsync(blob);
  const out: Record<string, number[]> = {};
  for (const f of Object.values(zip.files)) out[f.name] = [...(await f.async('uint8array'))];
  return { out, zip };
}
