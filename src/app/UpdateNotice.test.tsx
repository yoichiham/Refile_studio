import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { applyUpdate, watchForUpdate } from './appUpdate';
import { UpdateNotice } from './UpdateNotice';

vi.mock('./appUpdate', () => ({ applyUpdate: vi.fn(), watchForUpdate: vi.fn(() => () => {}) }));

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  render(<UpdateNotice />);
  expect(screen.queryByRole('status')).toBeNull();
  const onReady = vi.mocked(watchForUpdate).mock.lastCall![0];
  act(() => onReady());
});

it('新しい版があることを知らせ、押すと切り替える', () => {
  expect(screen.getByRole('status')).toHaveTextContent(
    '新しい版があります。再読み込みすると切り替わります（作業中の内容は消えます）。',
  );
  click('再読み込み');
  expect(applyUpdate).toHaveBeenCalledOnce();
});

it('「あとで」で、案内を閉じる', () => {
  click('あとで');
  expect(screen.queryByRole('status')).toBeNull();
});
