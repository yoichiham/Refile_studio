import { describe, expect, it } from 'vitest';
import {
  AUDIO_SIZE_ERROR,
  AUDIO_TYPE_ERROR,
  audioFormatInfo,
  floatTo16BitPCM,
  validateAudioFile,
} from './logic';

describe('floatTo16BitPCM', () => {
  it('0 / +1 / -1 を 16bit PCM に変換', () => {
    const out = floatTo16BitPCM(new Float32Array([0, 1, -1]));
    expect(out[0]).toBe(0);
    expect(out[1]).toBe(32767);
    expect(out[2]).toBe(-32768);
  });
  it('範囲外は ±1.0 にクランプ', () => {
    const out = floatTo16BitPCM(new Float32Array([2, -2]));
    expect(out[0]).toBe(32767);
    expect(out[1]).toBe(-32768);
  });
});

describe('audioFormatInfo', () => {
  it('mp3 / wav の mime と拡張子', () => {
    expect(audioFormatInfo('mp3')).toEqual({ mime: 'audio/mpeg', ext: 'mp3' });
    expect(audioFormatInfo('wav')).toEqual({ mime: 'audio/wav', ext: 'wav' });
  });
});

describe('validateAudioFile', () => {
  it('対応拡張子は許可（大文字小文字問わず）', () => {
    expect(validateAudioFile('song.flac', 1000)).toBeNull();
    expect(validateAudioFile('SONG.MP3', 1000)).toBeNull();
    expect(validateAudioFile('a.wav', 1000)).toBeNull();
  });
  it('非対応拡張子はエラー', () => {
    expect(validateAudioFile('doc.pdf', 1000)).toBe(AUDIO_TYPE_ERROR);
    expect(validateAudioFile('noext', 1000)).toBe(AUDIO_TYPE_ERROR);
  });
  it('100MB 超はエラー（ちょうどは許可）', () => {
    const max = 100 * 1024 * 1024;
    expect(validateAudioFile('a.flac', max)).toBeNull();
    expect(validateAudioFile('a.flac', max + 1)).toBe(AUDIO_SIZE_ERROR);
  });
});
