import { useEffect, useState } from 'react';
import { ErrorMessage } from '../../lib/components/ErrorMessage';
import { Dropzone } from '../../lib/components/Dropzone';
import { Loading } from '../../lib/components/Loading';
import { downloadBlob } from '../../lib/download';
import { rejectionMessage, partitionFiles } from '../../lib/fileIntake';
import { timestampFileName } from '../../lib/filename';
import { loadEditablePdf } from '../../lib/pdfEdit';
import { PDF_LOAD_ERROR } from '../../lib/pdfErrors';
import { readPdfInfo } from '../../lib/pdfInfo';
import { PDF_ACCEPT, validatePdfFile } from '../../lib/pdfValidation';
import { SortableFileList } from '../../lib/reorder/SortableFileList';
import { useToolHeader } from '../../app/header';
import { useToolState } from '../../app/session';
import { Icon } from '../../app/icons';
import { validateMergeInput } from './logic';
import { mergePdfs } from './merge';

function PdfThumb({ file }: { file: File }) {
  const [src, setSrc] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    file
      .arrayBuffer()
      .then((data) => readPdfInfo(data, 140))
      .then((info) => {
        if (!cancelled) setSrc(info.firstPage);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [file]);
  if (src) return <img src={src} className="file-thumb" alt="" draggable={false} />;
  return (
    <span
      className="file-thumb-placeholder"
      title={failed ? 'プレビューを表示できません' : undefined}
    />
  );
}

export function PdfMergeTool() {
  const [files, setFiles] = useToolState<File[]>('merge.files', []);
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleFiles = async (incoming: File[]) => {
    const { valid, rejected } = partitionFiles(incoming, validatePdfFile);
    setError('');
    setChecking(true);
    const usable: File[] = [];
    for (const file of valid) {
      try {
        await loadEditablePdf(await file.arrayBuffer());
        usable.push(file);
      } catch (e) {
        rejected.push({ name: file.name, message: e instanceof Error ? e.message : PDF_LOAD_ERROR });
      }
    }
    setChecking(false);
    setError(rejectionMessage(rejected));
    if (usable.length > 0) setFiles((prev) => [...prev, ...usable]);
  };

  const handleMerge = async () => {
    const inputError = validateMergeInput(files.length);
    if (inputError) {
      setError(inputError);
      return;
    }
    setError('');
    setBusy(true);
    try {
      const blob = await mergePdfs(files);
      downloadBlob(blob, timestampFileName('pdf'));
    } catch (e) {
      setError(e instanceof Error ? e.message : PDF_LOAD_ERROR);
    } finally {
      setBusy(false);
    }
  };

  useToolHeader(
    { icon: <Icon name="merge" />, title: 'PDF 結合', meta: files.length ? `${files.length} ファイル` : undefined },
    [files.length],
  );

  return (
    <div className="tool-content">
      <Dropzone
        accept={PDF_ACCEPT}
        multiple
        onFiles={handleFiles}
        label="PDF をドラッグ&ドロップ、またはクリックして選択（複数可）"
        selectedLabel={files.length > 0 ? `${files.length} ファイル選択中` : undefined}
        changeHint="クリックまたはドラッグで追加"
      />

      {checking && <Loading label="PDF を確認中…" />}

      {files.length > 0 && (
        <SortableFileList
          files={files}
          onChange={setFiles}
          renderThumb={(file) => <PdfThumb file={file} />}
          disabled={busy}
        />
      )}

      <ErrorMessage>{error || undefined}</ErrorMessage>

      {busy && <Loading label="結合中…" />}

      <div className="btn-row">
        <button type="button" className="btn" onClick={handleMerge} disabled={busy || checking}>
          結合してダウンロード
        </button>
      </div>
    </div>
  );
}
