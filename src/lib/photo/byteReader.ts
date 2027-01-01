/** 位置と長さを確かめながらバイト列を読む。はみ出した読み取りは RangeError になる。 */
export class ByteReader {
  private readonly view: DataView;
  constructor(
    readonly bytes: Uint8Array,
    private readonly little = false,
  ) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  get length() {
    return this.bytes.length;
  }
  u8(at: number) {
    return this.view.getUint8(at);
  }
  u16(at: number) {
    return this.view.getUint16(at, this.little);
  }
  u32(at: number) {
    return this.view.getUint32(at, this.little);
  }
  /** 0・4・8 バイトの数（HEIC の位置の表は、桁数をファイルごとに選べる） */
  uint(at: number, size: number) {
    if (size === 0) return 0;
    if (size === 4) return this.u32(at);
    if (size === 8) return this.u32(at) * 2 ** 32 + this.u32(at + 4);
    throw new RangeError('対応していない桁数');
  }
  text(at: number, length: number) {
    if (at + length > this.length) throw new RangeError('範囲外');
    return String.fromCharCode(...this.bytes.subarray(at, at + length));
  }
  slice(at: number, length: number) {
    if (at + length > this.length) throw new RangeError('範囲外');
    return this.bytes.subarray(at, at + length);
  }
}
