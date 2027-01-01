import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeaderProvider } from '../../app/header';
import { SessionProvider } from '../../app/session';
import { downloadBlob } from '../../lib/download';
import { loadImageElement } from '../../lib/image';
import { imagesToPdf } from '../image-to-pdf/build';
import { ImageToPdfSection } from './ImageToPdfSection';

vi.mock('../image-to-pdf/build', () => ({ imagesToPdf: vi.fn() }));
vi.mock('../../lib/image', () => ({ loadImageElement: vi.fn() }));
vi.mock('../../lib/download', () => ({ downloadBlob: vi.fn() }));

const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });

beforeEach(() => {
  vi.clearAllMocks();
  URL.createObjectURL = () => 'blob:x';
  URL.revokeObjectURL = () => {};
  vi.mocked(loadImageElement).mockImplementation(async (blob) => {
    if ((blob as File).name.startsWith('broken')) throw new Error('画像を読み込めませんでした');
    return {} as HTMLImageElement;
  });
  vi.mocked(imagesToPdf).mockResolvedValue(new Blob(['pdf']));
});

const select = async (...files: File[]) => {
  await act(async () => {
    fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files } });
  });
};
const names = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('.file-name')!.textContent);
const open = () =>
  render(
    <SessionProvider>
      <HeaderProvider>
        <ImageToPdfSection />
      </HeaderProvider>
    </SessionProvider>,
  );

describe('ImageToPdfSection', () => {
  it('壊れた画像は一覧に入れず、名前を示す', async () => {
    open();
    await select(jpeg('b.jpg'), jpeg('broken.jpg'), jpeg('a.jpg'));
    expect(names()).toEqual(['b.jpg', 'a.jpg']);
    expect(screen.getByRole('alert')).toHaveTextContent('broken.jpg（画像を読み込めませんでした）を除外しました');
  });

  it('名前順に並べた順で PDF にする', async () => {
    open();
    await select(jpeg('10.jpg'), jpeg('9.jpg'));
    fireEvent.click(screen.getByRole('button', { name: '名前順に並べる' }));
    fireEvent.click(screen.getByRole('button', { name: 'PDF にまとめてダウンロード' }));
    await waitFor(() => expect(downloadBlob).toHaveBeenCalled());
    expect(vi.mocked(imagesToPdf).mock.calls[0][0].map((f) => f.name)).toEqual(['9.jpg', '10.jpg']);
  });

  it('PDF にできなかったら、理由を画面に出す', async () => {
    vi.mocked(imagesToPdf).mockRejectedValue(new Error('a.jpg を PDF に入れられませんでした'));
    open();
    await select(jpeg('a.jpg'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'PDF にまとめてダウンロード' }));
    });
    expect(screen.getByRole('alert')).toHaveTextContent('a.jpg を PDF に入れられませんでした');
  });
});
