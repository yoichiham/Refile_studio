import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { Dropzone } from './Dropzone';

const NOTE = 'このツールで一度に開けるのは1ファイルです。';
const file = (name: string) => new File(['a'], name);
const drop = (...files: File[]) =>
  act(() => {
    fireEvent.drop(document.querySelector('.dropzone')!, { dataTransfer: { files } });
  });

it('1ファイルずつのツールに複数を落としたら、1つだけ開くことを知らせる', () => {
  const onFiles = vi.fn();
  render(<Dropzone onFiles={onFiles} />);
  drop(file('a.pdf'), file('b.pdf'));
  expect(screen.getByText(NOTE)).toBeInTheDocument();
  drop(file('c.pdf'));
  expect(screen.queryByText(NOTE)).toBeNull();
  expect(onFiles).toHaveBeenCalledTimes(2);
});

it('複数を扱えるツールでは、何も出さない', () => {
  render(<Dropzone multiple onFiles={vi.fn()} />);
  drop(file('a.pdf'), file('b.pdf'));
  expect(screen.queryByText(NOTE)).toBeNull();
});
