import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dropzone } from './Dropzone';

const clearButton = () => screen.queryByRole('button', { name: '選択を解除' });

describe('Dropzone', () => {
  it('選択を解除しても、ファイル選択の画面は開かない', () => {
    const onClear = vi.fn();
    render(<Dropzone onFiles={vi.fn()} selectedLabel="写真.jpg" onClear={onClear} />);
    const openPicker = vi.spyOn(document.querySelector('input')!, 'click');
    fireEvent.click(clearButton()!);
    expect(onClear).toHaveBeenCalledOnce();
    expect(openPicker).not.toHaveBeenCalled();
  });

  it('選ぶ前は「選択を解除」を出さない', () => {
    render(<Dropzone onFiles={vi.fn()} onClear={vi.fn()} />);
    expect(clearButton()).toBeNull();
  });

  it('処理中は選択を解除できない', () => {
    render(<Dropzone onFiles={vi.fn()} selectedLabel="1巻.zip" onClear={vi.fn()} clearDisabled />);
    expect(clearButton()).toBeDisabled();
  });
});
