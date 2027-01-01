import { loadPart } from './part';

/** pdf-lib（PDF の作成と編集）を読み込む。重いため、使うときまで読み込まない（SPEC §9-6）。 */
export const loadPdfLib = () => loadPart(() => import('pdf-lib'));
