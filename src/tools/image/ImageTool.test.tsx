import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { SessionProvider } from '../../app/session';
import { loadImageElement } from '../../lib/image';
import { ImageTool } from './ImageTool';

vi.mock('../../lib/image', async (original) => ({
  ...(await original<typeof import('../../lib/image')>()),
  loadImageElement: vi.fn(),
}));

it('選んだ画像は、「画像 → PDF」に切り替えても選び直さなくてよい', async () => {
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:a', revokeObjectURL() {} }));
  vi.mocked(loadImageElement).mockResolvedValue(new Image());
  render(
    <SessionProvider>
      <ImageTool />
    </SessionProvider>,
  );
  const files = ['a.png', 'b.png'].map((name) => new File(['a'], name, { type: 'image/png' }));
  await act(async () => {
    fireEvent.drop(document.querySelector('.dropzone')!, { dataTransfer: { files } });
  });
  const open = async (name: string) => {
    fireEvent.click(screen.getByRole('button', { name }));
    // 渡した画像は、切り替えた画面が落ち着いてから届く
    await act(() => new Promise<void>((resolve) => setTimeout(resolve)));
  };
  const names = () => [...document.querySelectorAll('.file-name')].map((name) => name.textContent);
  await open('画像 → PDF');
  expect(names()).toEqual(['a.png', 'b.png']);

  // もう一度切り替えても、同じ画像を重ねて追加しない
  await open('リサイズ・変換');
  await open('画像 → PDF');
  expect(names()).toEqual(['a.png', 'b.png']);
});
