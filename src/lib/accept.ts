/** ファイルが accept（input 要素の accept と同じ書き方）に合うかを調べる。大きさは見ない。 */
export function matchesAccept(file: { name: string; type: string }, accept: string): boolean {
  const name = file.name.toLowerCase();
  return accept
    .split(',')
    .some((rule) => (rule.startsWith('.') ? name.endsWith(rule) : file.type === rule));
}
