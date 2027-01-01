import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { MarkdownTool } from './MarkdownTool';

vi.mock('./generate', () => ({ generateMarkdownPdf: vi.fn() }));
vi.mock('./fontCache', () => ({
  isJapaneseFontCached: async () => true,
  prefetchJapaneseFont: vi.fn(),
  shouldAutoPrefetch: () => false,
}));

const editor = () => screen.getByRole('textbox') as HTMLTextAreaElement;
const type = (value: string) => fireEvent.change(editor(), { target: { value } });
const dropFiles = async (...files: File[]) => {
  const reads = files.map((file) => vi.spyOn(file, 'text'));
  await act(async () => {
    fireEvent.drop(document.querySelector('.md-split')!, { dataTransfer: { files } });
    await Promise.all(reads.map((read) => read.mock.results[0]?.value));
  });
};
const drop = (name: string, content: string) => dropFiles(new File([content], name));
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const QUESTION = '書きかけの内容を、b.md の内容に置き換えますか？';

beforeEach(async () => {
  await act(async () => {
    render(
      <SessionProvider>
        <MarkdownTool />
      </SessionProvider>,
    );
  });
});

describe('MarkdownTool のファイルの読み込み', () => {
  it('何も書いていなければ、そのまま読み込む', async () => {
    await drop('a.md', '# A\r\n本文');
    expect(editor().value).toBe('# A\n本文');
    expect(screen.getByRole('heading', { name: 'A' })).toBeInTheDocument();
  });

  it('書きかけの内容は、確かめてから置き換える', async () => {
    type('書きかけ');
    await drop('b.md', 'B');
    expect(screen.getByRole('alert')).toHaveTextContent(QUESTION);
    expect(editor().value).toBe('書きかけ');
    click('置き換える');
    expect(editor().value).toBe('B');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('「やめる」で、書きかけの内容を残す', async () => {
    type('書きかけ');
    await drop('b.md', 'B');
    click('やめる');
    expect(editor().value).toBe('書きかけ');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('読み込んだまま変えていなければ、確かめずに次のファイルを開く', async () => {
    await drop('a.md', 'A');
    await drop('b.md', 'B');
    expect(editor().value).toBe('B');
  });

  it('複数を落とすと最初の1つを開き、1つしか開けないことを知らせる', async () => {
    const note = 'このツールで一度に開けるのは1ファイルです。';
    await dropFiles(new File(['A'], 'a.md'), new File(['B'], 'b.md'));
    expect(editor().value).toBe('A');
    expect(screen.getByText(note)).toBeInTheDocument();
    await drop('c.md', 'C');
    expect(screen.queryByText(note)).toBeNull();
  });

  it('拡張子が大文字でも読み込み、ほかの形式は断る', async () => {
    await drop('README.MD', '大文字');
    expect(editor().value).toBe('大文字');
    await drop('memo.docx', 'x');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'memo.docx（Markdown ファイル（.md）を選択してください）を除外しました',
    );
    expect(editor().value).toBe('大文字');
  });
});

describe('MarkdownTool のプレビュー', () => {
  it('見出しへのリンクは、画面を移らずにその見出しまで動かす', () => {
    type('[下へ](#まとめ)\n\n## まとめ');
    const scrollIntoView = vi.fn();
    Object.assign(screen.getByRole('heading', { name: 'まとめ' }), { scrollIntoView });
    const notCancelled = fireEvent.click(screen.getByRole('link', { name: '下へ' }));
    expect(notCancelled).toBe(false);
    expect(scrollIntoView).toHaveBeenCalled();
  });

  it('外部の画像を読み込まなかったことを知らせる', () => {
    type('![地図](https://example.com/map.png)');
    expect(screen.getByText('外部の画像は、入力した内容を外に出さないため読み込みません。')).toBeInTheDocument();
  });
});
