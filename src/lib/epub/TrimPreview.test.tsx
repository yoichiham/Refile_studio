import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { EpubSource } from './build';
import { inspectImage } from './image';
import { TrimPreview } from './TrimPreview';

vi.mock('./image', () => ({ inspectImage: vi.fn() }));

const NONE = { left: 0, top: 0, right: 0, bottom: 0 };
const sources = (count: number): EpubSource[] =>
  Array.from({ length: count }, (_, i) => ({
    name: `${String(i + 1).padStart(3, '0')}.jpg`,
    read: async () => new Blob([String(i + 1)]),
  }));

const onClose = vi.fn();
const open = (load: () => Promise<EpubSource[]>) =>
  render(<TrimPreview title="1巻" load={load} onClose={onClose} />);
const names = () => screen.queryAllByRole('figure').map((f) => f.textContent);

beforeEach(() => {
  onClose.mockClear();
  vi.mocked(inspectImage)
    .mockReset()
    .mockResolvedValue({
      width: 1000,
      height: 2000,
      margins: { left: 100, top: 100, right: 50, bottom: 300 },
    });
  // jsdom にはない
  URL.createObjectURL = vi.fn(() => 'blob:page');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('TrimPreview', () => {
  it('表紙を除くページから等間隔に6ページを示す', async () => {
    open(async () => sources(101));
    await waitFor(() => expect(names()).toHaveLength(6));
    expect(names()).toEqual(['002.jpg', '022.jpg', '042.jpg', '061.jpg', '081.jpg', '101.jpg']);
    expect(screen.getByRole('dialog', { name: '切り取りの確認：1巻' })).toBeInTheDocument();
    expect(screen.getByText(/見開きの相手に合わせて/)).toBeInTheDocument();
  });

  it('6ページに満たなければ全部示す', async () => {
    open(async () => sources(4));
    await waitFor(() => expect(names()).toEqual(['002.jpg', '003.jpg', '004.jpg']));
  });

  it('残す範囲を割合で示す', async () => {
    open(async () => sources(2));
    await waitFor(() => expect(names()).toHaveLength(1));
    const keep = document.querySelector<HTMLElement>('.trim-keep')!;
    expect(keep.style.left).toBe('10%');
    expect(keep.style.top).toBe('5%');
    expect(keep.style.right).toBe('5%');
    expect(keep.style.bottom).toBe('15%');
  });

  it('切る余白がなければ、そう伝える', async () => {
    vi.mocked(inspectImage)
      .mockResolvedValueOnce({ width: 1000, height: 2000, margins: NONE })
      .mockResolvedValue({ width: 1000, height: 2000, margins: null });
    open(async () => sources(3));
    expect(
      await screen.findByText('この2ページには、切り落とす余白がありませんでした'),
    ).toBeInTheDocument();
    expect(names()).toEqual(['002.jpg（切り落としなし）', '003.jpg（切り落としなし）']);
  });

  it('読めない画像があっても残りを示す', async () => {
    vi.mocked(inspectImage).mockRejectedValueOnce(new Error('画像を読み込めませんでした'));
    open(async () => sources(3));
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(names()[0]).toContain('表示できません');
    expect(names()[1]).toBe('003.jpg');
  });

  it('ZIP を開けなければ理由を示す', async () => {
    open(() => Promise.reject(new Error('ファイルを読み込めませんでした')));
    expect(await screen.findByRole('alert')).toHaveTextContent('ファイルを読み込めませんでした');
  });

  it('閉じるボタンと Esc で閉じ、画像を手放す', async () => {
    const { unmount } = open(async () => sources(3));
    await waitFor(() => expect(names()).toHaveLength(2));
    expect(screen.getByRole('button', { name: '閉じる' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: '閉じる' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
  });
});
