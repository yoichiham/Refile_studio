import { useRef, useState, type ChangeEvent, type KeyboardEvent } from 'react';
import { ONE_FILE_NOTE } from '../fileIntake';
import { useDropzone } from '../useDropzone';
import { Icon, type IconName } from '../../app/icons';

interface DropzoneProps {
  accept?: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  label?: string;
  hint?: string;
  icon?: IconName;
  /** 選択済みファイルの表示名（例: "photo.heic ・ 2.3 MB"、"3 ファイル選択中"）。
   *  指定するとドロップエリア自体が選択状態の見た目に切り替わる。 */
  selectedLabel?: string;
  /** 選択後の案内。選ぶたびに追加されるツールでは「追加」にする。 */
  changeHint?: string;
  /** 指定すると、選択後に「選択を解除」ボタンを並べる。 */
  onClear?: () => void;
  clearDisabled?: boolean;
}

/** 全ツール共通の D&D 兼クリック選択の入力エリア（SPEC §7）。 */
export function Dropzone({
  accept,
  multiple = false,
  onFiles,
  label = 'ファイルをドラッグ&ドロップ、またはクリックして選択',
  hint,
  icon = 'pdf',
  selectedLabel,
  changeHint = 'クリックまたはドラッグで変更',
  onClear,
  clearDisabled,
}: DropzoneProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [tooMany, setTooMany] = useState(false);

  const receive = (files: File[]) => {
    setTooMany(!multiple && files.length > 1);
    onFiles(files);
  };
  const { isOver, dropzoneProps } = useDropzone(receive);

  const openPicker = () => inputRef.current?.click();

  const handleChange = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length > 0) receive(files);
    e.target.value = ''; // 同じファイルを連続選択できるようリセット
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openPicker();
    }
  };

  return (
    <>
      <div className="dropzone-row">
        <div
          className={`dropzone${isOver ? ' is-over' : ''}${selectedLabel ? ' has-file' : ''}`}
          role="button"
          tabIndex={0}
          onClick={openPicker}
          onKeyDown={handleKeyDown}
          {...dropzoneProps}
        >
          <div className="dropzone-icon" aria-hidden>
            <Icon name={icon} size={selectedLabel ? 22 : 30} />
          </div>
          {selectedLabel ? (
            <>
              <div className="dropzone-selected">{selectedLabel}</div>
              <div className="dropzone-hint">{changeHint}</div>
            </>
          ) : (
            <>
              <div>{label}</div>
              {hint && <div className="dropzone-hint">{hint}</div>}
            </>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            multiple={multiple}
            hidden
            onChange={handleChange}
          />
        </div>
        {selectedLabel && onClear && (
          <button type="button" className="btn btn-secondary" onClick={onClear} disabled={clearDisabled}>
            選択を解除
          </button>
        )}
      </div>
      {tooMany && <p className="field-note">{ONE_FILE_NOTE}</p>}
    </>
  );
}
