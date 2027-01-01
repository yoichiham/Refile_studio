import type { ToolDefinition, ToolGroup } from './types';
import { MarkdownTool } from './md-to-pdf/MarkdownTool';
import { ImageTool } from './image/ImageTool';
import { HeicConvert } from './heic/HeicConvert';
import { ZipImagesTool } from './zip-images/ZipImagesTool';
import { ZipToEpubTool } from './zip-to-epub/ZipToEpubTool';
import { PdfToImageTool } from './pdf-to-image/PdfToImageTool';
import { PdfMergeTool } from './pdf-merge/PdfMergeTool';
import { PdfPagesTool } from './pdf-pages/PdfPagesTool';
import { AudioConvert } from './audio/AudioConvert';
import type { IconName } from '../app/icons';
import { PDF_ACCEPT } from '../lib/pdfValidation';
import { IMAGE_ACCEPT } from '../lib/validation';
import { AUDIO_INPUT_EXTENSIONS } from './audio/logic';
import { HEIC_EXTENSIONS } from './heic/logic';
import { MARKDOWN_ACCEPT } from './md-to-pdf/mdFile';
import { ZIP_ACCEPT } from './zip-images/logic';

export interface ToolGroupDef {
  id: ToolGroup;
  label: string;
  icon: IconName;
}

/** サイドバーのカテゴリ定義（表示順）。 */
export const toolGroups: ToolGroupDef[] = [
  { id: 'text', label: 'テキストツール', icon: 'text' },
  { id: 'image', label: '画像ツール', icon: 'image' },
  { id: 'audio', label: 'オーディオツール', icon: 'audio' },
  { id: 'pdf', label: 'PDF ツール', icon: 'pdf' },
];

/**
 * 登録済みツール一覧。サイドバー・ルートはここから生成される（SPEC §2.1-4）。
 */
export const tools: ToolDefinition[] = [
  {
    id: 'markdown',
    title: 'Markdown',
    description: 'Markdown を編集し、.md または PDF として書き出します。',
    icon: 'markdown',
    accept: MARKDOWN_ACCEPT,
    group: 'text',
    component: MarkdownTool,
  },
  {
    id: 'image',
    title: '画像変換',
    description: 'リサイズ・フォーマット変換、複数画像の PDF 化を行います。',
    icon: 'convert',
    accept: IMAGE_ACCEPT,
    group: 'image',
    component: ImageTool,
  },
  {
    id: 'heic',
    title: 'HEIC 変換',
    description: 'iPhone の HEIC / HEIF 写真を JPEG\u00a0/ PNG に変換します。',
    icon: 'heic',
    accept: HEIC_EXTENSIONS.join(','),
    group: 'image',
    component: HeicConvert,
  },
  {
    id: 'zip-images',
    title: 'ZIP 画像並び替え',
    description: 'ZIP の中の連番画像を並び替え、名前を付け直して書き出します。',
    icon: 'zip-images',
    accept: ZIP_ACCEPT,
    group: 'image',
    component: ZipImagesTool,
  },
  {
    id: 'zip-to-epub',
    title: 'ZIP → EPUB 変換',
    description: '漫画などの画像が入った ZIP を、右開きで読める EPUB に変換します。',
    icon: 'zip-to-epub',
    accept: ZIP_ACCEPT,
    group: 'image',
    component: ZipToEpubTool,
  },
  {
    id: 'audio',
    title: 'オーディオ変換',
    description: '音声ファイル（FLAC / WAV など）を MP3\u00a0/ WAV に変換します。',
    icon: 'audio',
    accept: AUDIO_INPUT_EXTENSIONS.join(','),
    group: 'audio',
    component: AudioConvert,
  },
  {
    id: 'pdf-to-image',
    title: 'PDF → 画像',
    description: 'PDF の各ページを JPEG\u00a0/ PNG に変換します。',
    icon: 'pdf-to-image',
    accept: PDF_ACCEPT,
    group: 'pdf',
    component: PdfToImageTool,
  },
  {
    id: 'pdf-merge',
    title: 'PDF 結合',
    description: '複数の PDF を1つに結合します。',
    icon: 'merge',
    accept: PDF_ACCEPT,
    group: 'pdf',
    component: PdfMergeTool,
  },
  {
    id: 'pdf-pages',
    title: 'PDF ページ操作',
    description: 'PDF のページを並べ替え・回転・削除・抽出します。',
    icon: 'pages',
    accept: PDF_ACCEPT,
    group: 'pdf',
    component: PdfPagesTool,
  },
];

export function getTool(id: string): ToolDefinition | undefined {
  return tools.find((tool) => tool.id === id);
}

export function toolsByGroup(group: ToolGroup): ToolDefinition[] {
  return tools.filter((tool) => tool.group === group);
}
