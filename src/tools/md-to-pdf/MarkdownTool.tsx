import { useCallback, useEffect, useMemo, useState } from 'react';
import MarkdownIt from 'markdown-it';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import { isBlank } from '../../lib/validation';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { useDropzone } from '../../lib/useDropzone';
import { buildMarkdownFile } from './mdFile';
import { generateMarkdownPdf } from './generate';
import { isJapaneseFontCached, prefetchJapaneseFont, shouldAutoPrefetch } from './fontCache';

type FontStatus = 'checking' | 'ready' | 'loading' | 'unknown';

type ViewMode = 'edit' | 'split' | 'preview';

const VIEW_MODE_LABELS: Record<ViewMode, string> = {
  edit: '編集',
  split: '分割',
  preview: 'プレビュー',
};

/** ファイル名から使えない文字を除去。空なら untitled。 */
function safeName(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|]/g, '').trim();
  return cleaned || 'untitled';
}

export function MarkdownTool() {
  const [text, setText] = useToolState('markdown.text', '');
  const [mode, setMode] = useToolState<ViewMode>('markdown.mode', 'split');
  const [fileName, setFileName] = useToolState('markdown.filename', 'untitled');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fontStatus, setFontStatus] = useState<FontStatus>('checking');

  const runPrefetch = useCallback(() => {
    setFontStatus('loading');
    void prefetchJapaneseFont()
      .then(() => setFontStatus('ready'))
      .catch(() => setFontStatus('unknown'));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void isJapaneseFontCached().then((cached) => {
      if (cancelled) return;
      if (cached) {
        setFontStatus('ready');
        return;
      }
      setFontStatus('unknown');
      const conn = (navigator as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
      if (!shouldAutoPrefetch(conn)) return;
      const idle = window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 200));
      idle(() => {
        if (!cancelled) runPrefetch();
      });
    });
    return () => {
      cancelled = true;
    };
  }, [runPrefetch]);

  const handleMdFileDrop = useCallback((files: File[]) => {
    const f = files.find((file) => file.name.endsWith('.md') || file.type === 'text/markdown');
    if (!f) return;
    void f.text().then((content) => {
      setText(content);
      setFileName(f.name.replace(/\.md$/i, ''));
      setError('');
    });
  }, [setText, setFileName]);

  const { isOver: isMdOver, dropzoneProps: mdDropProps } = useDropzone(handleMdFileDrop);

  const md = useMemo(() => new MarkdownIt({ breaks: true }), []);
  const html = useMemo(() => md.render(text), [md, text]);

  const exportMd = () => {
    setMenuOpen(false);
    const out = buildMarkdownFile(text);
    if ('error' in out) {
      setError(out.error);
      return;
    }
    setError('');
    downloadBlob(out.result.blob, `${safeName(fileName)}.md`);
  };

  const exportPdf = async () => {
    setMenuOpen(false);
    if (isBlank(text)) {
      setError('テキストを入力してください');
      return;
    }
    setError('');
    setBusy(true);
    try {
      await generateMarkdownPdf(text, `${safeName(fileName)}.pdf`);
    } catch {
      setError('PDF の生成に失敗しました。フォントの読み込みに失敗した可能性があります。');
    } finally {
      setBusy(false);
    }
  };

  const handleCopy = () => {
    if (!text || copied) return;
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    });
  };

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('.export-menu')) setMenuOpen(false);
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, [menuOpen]);

  useToolHeader(
    {
      icon: <Icon name="markdown" />,
      title: 'Markdown',
      meta: (
        <span className="filename-field">
          <input
            className="filename-input"
            value={fileName}
            onChange={(e) => setFileName(e.target.value)}
            placeholder="untitled"
            aria-label="ファイル名"
            spellCheck={false}
          />
          <span className="filename-ext" aria-hidden="true">.md</span>
        </span>
      ),
      actions: (
        <>
          <button
            type="button"
            className={`topbar-btn${copied ? ' is-copied' : ''}`}
            onClick={handleCopy}
            disabled={!text}
          >
            <Icon name={copied ? 'check' : 'copy'} size={15} /> {copied ? 'コピー済み' : 'コピー'}
          </button>
          <div className="export-menu">
            <button
              type="button"
              className="topbar-btn is-primary"
              onClick={() => setMenuOpen((o) => !o)}
              disabled={busy}
            >
              <Icon name="download" size={15} /> エクスポート
            </button>
            {menuOpen && (
              <div className="export-menu-list">
                <button type="button" onClick={exportMd}>
                  Markdown (.md)
                </button>
                <button type="button" onClick={exportPdf}>
                  PDF
                </button>
              </div>
            )}
          </div>
          <div className="view-toggle">
            {(['edit', 'split', 'preview'] as ViewMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={mode === m ? 'is-active' : ''}
                onClick={() => setMode(m)}
              >
                {VIEW_MODE_LABELS[m]}
              </button>
            ))}
          </div>
        </>
      ),
    },
    [text, busy, mode, menuOpen, fileName, copied],
  );

  return (
    <div className="tool-content is-wide">
      {busy && <Loading label="PDF を生成中…" />}
      <ErrorMessage>{error || undefined}</ErrorMessage>

      {fontStatus !== 'checking' && (
        <p className="hint">
          オフライン用フォント：
          {fontStatus === 'ready' && '準備完了'}
          {fontStatus === 'loading' && '取得中…（約8.8MB）'}
          {fontStatus === 'unknown' && (
            <>
              未取得{' '}
              <button
                type="button"
                className="link-button"
                style={{ margin: 0, padding: 0 }}
                onClick={runPrefetch}
              >
                今すぐ取得
              </button>
            </>
          )}
        </p>
      )}

      <div className={`md-split${mode !== 'split' ? ' is-single' : ''}`}>
        {mode !== 'preview' && (
          <div className="md-editor" {...mdDropProps}>
            {isMdOver && <div className="md-drop-overlay">.md ファイルをドロップして読み込む</div>}
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'# 見出し\n\n本文と **強調**、- リスト、表、```コード``` などに対応します。\n\n.md ファイルをドラッグ&ドロップして読み込むこともできます。'}
            />
          </div>
        )}
        {mode !== 'edit' && <div className="md-preview" dangerouslySetInnerHTML={{ __html: html }} />}
      </div>
    </div>
  );
}
