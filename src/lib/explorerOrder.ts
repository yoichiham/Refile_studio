/**
 * Windows の記号の並び。Intl.Collator（ICU）の順とは異なり、`_` は `.` より後、
 * `(` は `.` より前に来る。そのため Collator だけで並べると、119.jpg と 119_2.jpg の
 * 順がエクスプローラーと逆になり、付け直した名前が意図しない順で表示される。
 */
const SYMBOLS = ` !"#$%&()*,./:;?@[\\]^_\`{|}~+<=>`;

/** Windows が並べるときに無視する記号。ほかが同じときだけ、これを含む名前が後になる。 */
const IGNORED = `-'`;

const escaped = (SYMBOLS + IGNORED).replace(/[\\\]^-]/g, '\\$&');
const TOKENS = new RegExp(`\\d+|[${escaped}]|[^\\d${escaped}]+`, 'g');

const ignoringCase = new Intl.Collator('ja', { sensitivity: 'base' });
const exact = new Intl.Collator('ja', { sensitivity: 'variant' });

type Kind = 'symbol' | 'digits' | 'text';
const KIND_ORDER: Record<Kind, number> = { symbol: 0, digits: 1, text: 2 };

function kindOf(token: string): Kind {
  if (/^\d/.test(token)) return 'digits';
  return SYMBOLS.includes(token) ? 'symbol' : 'text';
}

/** 名前を、記号 1 文字・ひと続きの数字・それ以外の文字列に分ける。 */
function tokenize(name: string): { tokens: string[]; ignored: number } {
  // Windows は記号の全角と半角を同じ位置に並べる
  const halfWidth = name
    .replace(/[！-／：-＠［-｀｛-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\u3000/g, ' ');
  const tokens: string[] = [];
  let ignored = 0;
  for (const token of halfWidth.match(TOKENS) ?? []) {
    const last = tokens.length - 1;
    if (IGNORED.includes(token)) ignored++;
    // co-op は coop として比べる。数字はつなげない（1-10 は 110 ではない）
    else if (last >= 0 && kindOf(token) === 'text' && kindOf(tokens[last]) === 'text') {
      tokens[last] += token;
    } else tokens.push(token);
  }
  return { tokens, ignored };
}

/** 桁数の多い数字でも誤差が出ないよう、文字列のまま数の大小を比べる。 */
function compareDigits(a: string, b: string): number {
  const x = a.replace(/^0+/, '');
  const y = b.replace(/^0+/, '');
  if (x.length !== y.length) return x.length - y.length;
  return x < y ? -1 : x > y ? 1 : 0;
}

function compareTokens(a: string, b: string): number {
  const kind = kindOf(a);
  const kindDiff = KIND_ORDER[kind] - KIND_ORDER[kindOf(b)];
  if (kindDiff !== 0) return kindDiff;
  if (kind === 'digits') return compareDigits(a, b);
  if (kind === 'symbol') return SYMBOLS.indexOf(a) - SYMBOLS.indexOf(b);
  return ignoringCase.compare(a, b);
}

/** ファイル名をエクスプローラーの「名前」順に近い順で比べる（数字は数値として扱う）。 */
export function compareLikeExplorer(a: string, b: string): number {
  const x = tokenize(a);
  const y = tokenize(b);
  for (let i = 0; i < Math.min(x.tokens.length, y.tokens.length); i++) {
    const diff = compareTokens(x.tokens[i], y.tokens[i]);
    if (diff !== 0) return diff;
  }
  // 001.jpg と 1.jpg のように並ぶ場合も、ZIP 内の格納順に左右されないよう必ず順を決める
  return (
    x.tokens.length - y.tokens.length ||
    x.ignored - y.ignored ||
    exact.compare(a, b) ||
    (a < b ? -1 : a > b ? 1 : 0)
  );
}
