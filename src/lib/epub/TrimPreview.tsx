import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ErrorMessage } from '../components/ErrorMessage';
import { Loading } from '../components/Loading';
import { EPUB_BUILD_ERROR, type EpubSource } from './build';
import { inspectImage } from './image';
import { type Margins, hasTrim, samplePages } from './trim';

interface TrimPreviewProps {
  title: string;
  /** EPUB にする画像を順に返す。最初に1回だけ呼ぶ */
  load: () => Promise<readonly EpubSource[]>;
  onClose: () => void;
}

interface PreviewPage {
  name: string;
  /** null は読めない画像 */
  image: { url: string; width: number; height: number; margins: Margins | null } | null;
}

const percent = (value: number, total: number) => `${(value / total) * 100}%`;

/** 余白の切り取り位置を、数ページ分だけ見せる小窓。 */
export function TrimPreview({ title, load, onClose }: TrimPreviewProps) {
  const [initialLoad] = useState(() => load);
  const [pages, setPages] = useState<readonly PreviewPage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let cancelled = false;
    const urls: string[] = [];
    const run = async () => {
      const sources = await initialLoad();
      for (const index of samplePages(sources.length)) {
        const page = await inspectPage(sources[index]);
        if (cancelled) return;
        const url = page && URL.createObjectURL(page.blob);
        if (url) urls.push(url);
        const image = page && url ? { ...page, url } : null;
        setPages((prev) => [...prev, { name: sources[index].name, image }]);
      }
    };
    setPages([]);
    setLoading(true);
    run()
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : EPUB_BUILD_ERROR);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
      urls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [initialLoad]);

  useEffect(() => {
    const previous = document.activeElement;
    closeRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      // 操作できるのは「閉じる」だけなので、後ろの画面へフォーカスを移さない
      if (e.key === 'Tab') e.preventDefault();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const trimmed = pages.some(({ image }) => image?.margins && hasTrim(image.margins));
  const label = `切り取りの確認：${title}`;

  // 画面下に固定した欄の中から開いても、全体に重なるようにする
  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2>{label}</h2>
          <button ref={closeRef} type="button" className="btn btn-secondary" onClick={onClose}>
            閉じる
          </button>
        </div>
        <p className="field-note">
          暗い部分を切り落とします。見開きの相手に合わせて、上下の切る量が少なくなることがあります。表紙は切りません。
        </p>
        <ErrorMessage>{error || undefined}</ErrorMessage>
        <div className="trim-pages">
          {pages.map((page) => (
            <TrimPage key={page.name} {...page} />
          ))}
        </div>
        {loading && <Loading label="余白を調べています…" />}
        {!loading && !error && !trimmed && (
          <p className="field-note" role="status">
            {pages.length > 0
              ? `この${pages.length}ページには、切り落とす余白がありませんでした`
              : '表紙のほかにページがありません'}
          </p>
        )}
      </div>
    </div>,
    document.body,
  );
}

function TrimPage({ name, image }: PreviewPage) {
  if (!image) {
    return (
      <figure>
        <div className="thumb-placeholder">表示できません</div>
        <figcaption>{name}</figcaption>
      </figure>
    );
  }
  const { url, width, height, margins } = image;
  const trim = margins && hasTrim(margins) ? margins : null;
  return (
    <figure>
      <div className="trim-image">
        <img src={url} alt="" />
        {trim && (
          <div
            className="trim-keep"
            style={{
              left: percent(trim.left, width),
              top: percent(trim.top, height),
              right: percent(trim.right, width),
              bottom: percent(trim.bottom, height),
            }}
          />
        )}
      </div>
      <figcaption>
        {name}
        {!trim && '（切り落としなし）'}
      </figcaption>
    </figure>
  );
}

async function inspectPage(source: EpubSource) {
  try {
    const blob = await source.read();
    return { blob, ...(await inspectImage(blob)) };
  } catch {
    return null;
  }
}
