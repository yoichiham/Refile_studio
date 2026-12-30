import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HeaderProvider } from '../app/header';
import { SessionProvider } from '../app/session';
import { tools } from './registry';

// pdf.js は jsdom にない機能（DOMMatrix など）を読み込み時に使う
vi.mock('pdfjs-dist', () => ({ GlobalWorkerOptions: {}, getDocument: vi.fn() }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('登録済みのツール', () => {
  it.each(tools.map((tool) => [tool.id, tool.component] as const))(
    '%s は、開いただけで描画を繰り返さない',
    (_, Tool) => {
      // 警告だけでは描画が止まらずテストも終わらないため、例外にして打ち切る
      // （打ち切ると React が壊れるため、続くツールも失敗する。最初に失敗したツールを見ること）
      vi.spyOn(console, 'error').mockImplementation((message: unknown) => {
        if (String(message).includes('Maximum update depth')) throw new Error(String(message));
      });
      expect(() =>
        render(
          <MemoryRouter>
            <SessionProvider>
              <HeaderProvider>
                <Tool />
              </HeaderProvider>
            </SessionProvider>
          </MemoryRouter>,
        ),
      ).not.toThrow();
    },
  );
});
