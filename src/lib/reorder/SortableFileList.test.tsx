import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { SortableFileList } from './SortableFileList';

const file = (name: string) => new File(['x'], name);
const mounted = vi.fn();

/** 作られた回数を数えるための、縮小画像の代わり */
function Thumb({ name }: { name: string }) {
  useState(() => mounted(name));
  return <span />;
}

function List({ names, disabled }: { names: string[]; disabled?: boolean }) {
  const [files, setFiles] = useState(() => names.map(file));
  return (
    <SortableFileList
      files={files}
      onChange={setFiles}
      renderThumb={(f) => <Thumb name={f.name} />}
      disabled={disabled}
    />
  );
}

const rows = () => screen.getAllByRole('listitem');
const names = () => rows().map((row) => row.querySelector('.file-name')!.textContent);
const inRow = (index: number, name: string) =>
  rows()[index].querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
const dataTransfer = () => ({ setData: vi.fn(), effectAllowed: '', dropEffect: '', files: [] });

describe('SortableFileList', () => {
  it('ドラッグした行を、落とした行の隣へ動かす', () => {
    render(<List names={['a', 'b', 'c', 'd']} />);
    fireEvent.dragStart(rows()[0], { dataTransfer: dataTransfer() });
    fireEvent.dragOver(rows()[2], { dataTransfer: dataTransfer() });
    expect(rows()[2]).toHaveClass('is-drop-after');
    fireEvent.drop(rows()[2], { dataTransfer: dataTransfer() });
    expect(names()).toEqual(['b', 'c', 'a', 'd']);
  });

  it('名前順に並べる（1, 2, 10 の順。すでに名前順なら押せない）', () => {
    render(<List names={['p10.pdf', 'p2.pdf', 'p1.pdf']} />);
    const sort = screen.getByRole('button', { name: '名前順に並べる' });
    fireEvent.click(sort);
    expect(names()).toEqual(['p1.pdf', 'p2.pdf', 'p10.pdf']);
    expect(sort).toBeDisabled();
  });

  it('↑↓ と「外す」でも操作でき、並び替えても縮小画像を作り直さない', () => {
    mounted.mockClear();
    render(<List names={['a', 'b', 'c']} />);
    fireEvent.click(inRow(0, '下へ移動'));
    expect(names()).toEqual(['b', 'a', 'c']);
    fireEvent.click(inRow(2, '上へ移動'));
    expect(names()).toEqual(['b', 'c', 'a']);
    expect(inRow(0, '上へ移動')).toBeDisabled();
    expect(inRow(2, '下へ移動')).toBeDisabled();
    fireEvent.click(screen.getAllByRole('button', { name: '外す' })[1]);
    expect(names()).toEqual(['b', 'a']);
    expect(mounted).toHaveBeenCalledTimes(3);
  });

  it('1件だけのときは、並び替えの案内を出さない', () => {
    render(<List names={['a']} />);
    expect(screen.queryByRole('button', { name: '名前順に並べる' })).not.toBeInTheDocument();
  });

  it('書き出し中は動かせない', () => {
    render(<List names={['a', 'b']} disabled />);
    expect(rows()[0]).toHaveAttribute('draggable', 'false');
    for (const button of screen.getAllByRole('button')) expect(button).toBeDisabled();
  });
});
