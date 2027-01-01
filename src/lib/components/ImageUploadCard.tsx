import { IMAGE_ACCEPT } from '../validation';
import { Dropzone } from './Dropzone';

interface ImageUploadCardProps {
  /** 選択済みの画像の表示（例: "写真.jpg ・ 640 × 920px"、"5 枚選択中"） */
  selectedLabel?: string;
  onFiles: (files: File[]) => void;
  onClear: () => void;
  clearDisabled?: boolean;
}

/** 画像変換の受け取り枠。見た目と動きは他のツールと同じ Dropzone に任せる。 */
export function ImageUploadCard(props: ImageUploadCardProps) {
  return (
    <Dropzone
      accept={IMAGE_ACCEPT}
      multiple
      icon="image"
      label="画像をドラッグ&ドロップ、またはクリックして選択（複数可）"
      hint="PNG / JPEG / WebP / GIF / BMP（最大50MB）"
      {...props}
    />
  );
}
