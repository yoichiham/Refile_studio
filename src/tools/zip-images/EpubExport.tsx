import { useEffect, useRef, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import {
  EPUB_BUILD_ERROR,
  type EpubProgress,
  buildEpub,
  progressLabel,
} from '../../lib/epub/build';
import { EpubSettings } from '../../lib/epub/EpubSettings';
import { TrimPreview } from '../../lib/epub/TrimPreview';
import { useEpubSettings } from '../../lib/epub/useEpubSettings';
import { withExtension } from '../../lib/filename';
import { listFiles, titleFromZipName } from './logic';
import { type ZipSession, epubSources } from './zip';

interface EpubExportProps {
  session: ZipSession;
  /** 今の並び */
  order: readonly string[];
  title: string;
  onTitleChange: (title: string) => void;
}

/** 今の並び順で EPUB を書き出す設定欄。 */
export function EpubExport({ session, order, title, onTitleChange }: EpubExportProps) {
  const { direction, shifted, trim } = useEpubSettings();
  const [progress, setProgress] = useState<EpubProgress | null>(null);
  const [error, setError] = useState('');
  const [previewing, setPreviewing] = useState(false);
  const sessionRef = useRef(session);
  const { fileName, zip } = session;

  useEffect(() => {
    sessionRef.current = session;
    setError('');
  }, [session]);

  const handleSave = async () => {
    setError('');
    setProgress({ phase: trim ? 'inspect' : 'build', done: 0, total: order.length });
    try {
      const options = {
        title: title.trim() || titleFromZipName(fileName),
        direction,
        shifted,
        trim,
      };
      const epub = await buildEpub(epubSources(zip, order), options, setProgress);
      downloadBlob(epub, withExtension(fileName, 'epub'));
    } catch (e) {
      const message = e instanceof Error ? e.message : EPUB_BUILD_ERROR;
      // 作成中に別の ZIP を開いていたら、どの ZIP の失敗かを示す
      setError(sessionRef.current === session ? message : `${fileName}：${message}`);
    } finally {
      setProgress(null);
    }
  };

  const busy = progress !== null;
  return (
    <div className="epub-export">
      <div className="epub-settings">
        <label className="volume-title">
          タイトル
          <input
            type="text"
            placeholder={titleFromZipName(fileName)}
            value={title}
            onChange={(e) => onTitleChange(e.target.value)}
            disabled={busy}
          />
        </label>
        <EpubSettings disabled={busy} />
        {trim && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setPreviewing(true)}
            disabled={busy}
          >
            切り取りを確認
          </button>
        )}
        <button type="button" className="btn" onClick={handleSave} disabled={busy}>
          EPUB を保存
        </button>
      </div>
      {zip.others.length > 0 && (
        <p className="field-note is-warn">
          {`EPUB に入らないファイルが ${zip.others.length} 件あります（${listFiles(zip.others)}）`}
        </p>
      )}
      {progress && <Loading label={`EPUB を作成中… ${progressLabel(progress)}`} />}
      <ErrorMessage>{error || undefined}</ErrorMessage>
      {previewing && (
        <TrimPreview
          title={fileName}
          load={async () => epubSources(zip, order)}
          onClose={() => setPreviewing(false)}
        />
      )}
    </div>
  );
}
