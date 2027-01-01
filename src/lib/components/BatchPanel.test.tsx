import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as downloadModule from '../download';
import { useBatchRun } from '../useBatchRun';
import { BatchPanel } from './BatchPanel';

const files = ['a.heic', 'b.heic', 'c.heic'].map((name) => new File(['x'], name));

/** 1件ずつ、テストの合図で終わる変換。 */
function setup() {
  const pending: { finish: () => void; fail: (message: string) => void }[] = [];
  const convert = (file: File) =>
    new Promise<{ name: string; blob: Blob }>((resolve, reject) => {
      pending.push({
        finish: () => resolve({ name: file.name, blob: new Blob(['x']) }),
        fail: (message) => reject(new Error(message)),
      });
    });
  function Harness() {
    const batch = useBatchRun();
    return (
      <BatchPanel
        files={files}
        batch={batch}
        onConvert={() => void batch.run(files, convert, { zipName: 'out.zip' })}
      />
    );
  }
  render(<Harness />);
  const step = async (index: number, action: 'finish' | string) =>
    act(async () => {
      if (action === 'finish') pending[index].finish();
      else pending[index].fail(action);
    });
  return { step };
}

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BatchPanel', () => {
  it('中止したら、変換できた分だけを保存できる', async () => {
    const save = vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { step } = setup();
    click('変換してダウンロード');
    await step(0, 'finish');
    click('中止');
    expect(screen.getByRole('button', { name: '中止しています…' })).toBeDisabled();
    await step(1, 'finish');

    expect(screen.getByText('中止しました。変換できた 2 件は保存できます')).toBeInTheDocument();
    expect(save).not.toHaveBeenCalled();
    click('変換できた 2 件を保存');
    expect(save.mock.calls[0][0].map((r) => r.name)).toEqual(['a.heic', 'b.heic']);
  });

  it('中止したときの失敗は、まだ変換していないファイルを数に入れない', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { step } = setup();
    click('変換してダウンロード');
    await step(0, '壊れています');
    click('中止');
    await step(1, 'finish');

    expect(screen.getByText('中止しました。変換できた 1 件は保存できます')).toBeInTheDocument();
    expect(screen.getByText('1 件は変換できませんでした')).toBeInTheDocument();
    expect(screen.getByText('壊れています')).toBeInTheDocument();
    expect(screen.queryByText(/ダウンロードしました/)).not.toBeInTheDocument();
  });

  it('最後まで進んだときは、失敗したファイルと理由だけを知らせる', async () => {
    vi.spyOn(downloadModule, 'downloadResults').mockResolvedValue();
    const { step } = setup();
    click('変換してダウンロード');
    await step(0, 'finish');
    await step(1, '壊れています');
    await step(2, 'finish');

    expect(
      screen.getByText('3 件中 1 件が失敗しました（変換できた 2 件のみダウンロードしました）'),
    ).toBeInTheDocument();
    expect(screen.queryByText(/中止しました/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /件を保存/ })).not.toBeInTheDocument();
  });
});
