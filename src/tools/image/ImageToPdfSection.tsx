import { useEffect, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Dropzone } from '../../lib/components/Dropzone';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import { rejectionMessage, partitionFiles } from '../../lib/fileIntake';
import { timestampFileName } from '../../lib/filename';
import { loadImageElement } from '../../lib/image';
import { SortableFileList } from '../../lib/reorder/SortableFileList';
import { IMAGE_ACCEPT, validateImageFile } from '../../lib/validation';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { NO_IMAGES_ERROR } from '../image-to-pdf/logic';
import { imagesToPdf } from '../image-to-pdf/build';

function ImageThumb({ file }: { file: File }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  if (!url) return <span className="file-thumb-placeholder" />;
  return <img src={url} className="file-thumb" alt="" />;
}

/** 複数画像を1つの PDF にまとめる（画像変換ツールの「画像 → PDF」モード）。 */
export function ImageToPdfSection() {
  const [files, setFiles] = useToolState<File[]>('image.pdfFiles', []);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFiles = async (incoming: File[]) => {
    const { valid, rejected } = partitionFiles(incoming, validateImageFile);
    setError('');
    setChecking(true);
    const readable: File[] = [];
    for (const file of valid) {
      try {
        await loadImageElement(file);
        readable.push(file);
      } catch {
        rejected.push({ name: file.name, message: '画像を読み込めませんでした' });
      }
    }
    setChecking(false);
    setError(rejectionMessage(rejected));
    if (readable.length > 0) setFiles((prev) => [...prev, ...readable]);
  };

  const handleConvert = async () => {
    if (files.length === 0) {
      setError(NO_IMAGES_ERROR);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const blob = await imagesToPdf(files);
      downloadBlob(blob, timestampFileName('pdf'));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'PDF の作成に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  useToolHeader(
    { icon: <Icon name="image-to-pdf" />, title: '画像 → PDF', meta: files.length ? `${files.length} 枚` : undefined },
    [files.length],
  );

  return (
    <>
      <Dropzone
        accept={IMAGE_ACCEPT}
        multiple
        onFiles={handleFiles}
        icon="image"
        label="画像をドラッグ&ドロップ、またはクリックして選択（複数可）"
        hint="PNG / JPEG / WebP / GIF / BMP（各最大50MB）。1画像=1ページ・A4"
        selectedLabel={files.length > 0 ? `${files.length} 枚選択中` : undefined}
        changeHint="クリックまたはドラッグで追加"
      />

      {checking && <Loading label="画像を確認中…" />}

      {files.length > 0 && (
        <SortableFileList
          files={files}
          onChange={setFiles}
          renderThumb={(file) => <ImageThumb file={file} />}
          disabled={busy}
        />
      )}

      <ErrorMessage>{error || undefined}</ErrorMessage>

      {busy && <Loading label="PDF を生成中…" />}

      <div className="btn-row">
        <button type="button" className="btn" onClick={handleConvert} disabled={busy || checking}>
          PDF にまとめてダウンロード
        </button>
      </div>
    </>
  );
}
