import { type MouseEvent as ReactMouseEvent, useCallback, useEffect, useMemo, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import { ONE_FILE_NOTE, partitionFiles, rejectionMessage } from '../../lib/fileIntake';
import { PartLoadError } from '../../lib/part';
import { isBlank } from '../../lib/validation';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { useDropzone } from '../../lib/useDropzone';
import { anchorName, createSlugger } from './anchors';
import { buildMarkdownFile, markdownTitle, validateMarkdownFile } from './mdFile';
import { generateMarkdownPdf } from './generate';
import { isJapaneseFontCached, prefetchJapaneseFont, shouldAutoPrefetch } from './fontCache';
import { renderPreview } from './preview';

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

/** プレビューの中のリンクから、行き先の見出しを探す。 */
function findHeading(preview: HTMLElement, name: string | null): Element | undefined {
  const slug = createSlugger();
  return [...preview.querySelectorAll('h1, h2, h3, h4, h5, h6')].find(
    (heading) => slug(heading.textContent ?? '') === name,
  );
}

export function MarkdownTool() {
  const [text, setText] = useToolState('markdown.text', '');
  // 最後に読み込んだか、.md に書き出した内容。今の内容と違えば、書きかけとみなす
  const [savedText, setSavedText] = useToolState('markdown.savedText', '');
  const [mode, setMode] = useToolState<ViewMode>('markdown.mode', 'split');
  const [fileName, setFileName] = useToolState('markdown.filename', 'untitled');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [tooMany, setTooMany] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fontStatus, setFontStatus] = useState<FontStatus>('checking');
  // 書きかけの内容と置き換えてよいか、確かめている途中のファイル
  const [pending, setPending] = useState<{ name: string; content: string } | null>(null);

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

  const openText = (name: string, content: string) => {
    setText(content);
    setSavedText(content);
    setFileName(markdownTitle(name));
    setPending(null);
  };

  const handleFiles = async (files: File[]) => {
    const { valid, rejected } = partitionFiles(files, validateMarkdownFile);
    setError(rejectionMessage(rejected));
    setTooMany(valid.length > 1);
    setPending(null);
    const file = valid[0];
    if (!file) return;
    // 入力欄は改行を LF に揃えるため、合わせておく（変えていないのに書きかけとみなさないように）
    const content = (await file.text()).replace(/\r\n?/g, '\n');
    if (isBlank(text) || text === savedText) openText(file.name, content);
    else setPending({ name: file.name, content });
  };

  const { isOver, dropzoneProps } = useDropzone(handleFiles);

  const preview = useMemo(() => renderPreview(text), [text]);

  const handlePreviewClick = (e: ReactMouseEvent<HTMLElement>) => {
    const href = (e.target as Element).closest('a')?.getAttribute('href');
    if (!href?.startsWith('#')) return;
    // そのまま開くと、画面の切り替え（# の後ろ）と取り違えてホームに移ってしまう
    e.preventDefault();
    findHeading(e.currentTarget, anchorName(href))?.scrollIntoView({ behavior: 'smooth' });
  };

  const exportMd = () => {
    setMenuOpen(false);
    const out = buildMarkdownFile(text);
    if ('error' in out) {
      setError(out.error);
      return;
    }
    setError('');
    downloadBlob(out.result.blob, `${safeName(fileName)}.md`);
    setSavedText(text);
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
      downloadBlob(await generateMarkdownPdf(text), `${safeName(fileName)}.pdf`);
    } catch (e) {
      setError(
        e instanceof PartLoadError
          ? e.message
          : 'PDF の生成に失敗しました。フォントの読み込みに失敗した可能性があります。',
      );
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
      {tooMany && <p className="field-note">{ONE_FILE_NOTE}</p>}
      {pending && (
        <div className="warn-message notice-bar" role="alert">
          <span>書きかけの内容を、{pending.name} の内容に置き換えますか？</span>
          <button
            type="button"
            className="btn"
            onClick={() => openText(pending.name, pending.content)}
          >
            置き換える
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => setPending(null)}>
            やめる
          </button>
        </div>
      )}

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

      <div className={`md-split${mode !== 'split' ? ' is-single' : ''}`} {...dropzoneProps}>
        {isOver && <div className="md-drop-overlay">.md ファイルをドロップして読み込む</div>}
        {mode !== 'preview' && (
          <div className="md-editor">
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'# 見出し\n\n本文と **強調**、- リスト、表、```コード``` などに対応します。\n\n.md ファイルをドラッグ&ドロップして読み込むこともできます。'}
            />
          </div>
        )}
        {mode !== 'edit' && (
          <div className="md-preview" onClick={handlePreviewClick}>
            {preview.skippedImages && (
              <p className="field-note">
                外部の画像は、入力した内容を外に出さないため読み込みません。
              </p>
            )}
            <div dangerouslySetInnerHTML={{ __html: preview.html }} />
          </div>
        )}
      </div>
    </div>
  );
}
