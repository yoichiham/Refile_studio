import { loadPart } from './part';

/** JSZip を読み込む（動的 import）。ZIP を使わないツールのバンドルに含めないため、ここから使うこと。 */
export const loadJSZip = async () => (await loadPart(() => import('jszip'))).default;
