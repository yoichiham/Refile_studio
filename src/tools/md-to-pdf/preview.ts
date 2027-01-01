import MarkdownIt from 'markdown-it';
import { isWebLink } from './anchors';
import { imageNote, isEmbeddedImage } from './images';

interface PreviewEnv {
  skippedImages?: boolean;
}

const md = new MarkdownIt({ breaks: true });
const { rules } = md.renderer;
const renderImage = rules.image!;

rules.image = (tokens, index, options, env: PreviewEnv, self) => {
  const token = tokens[index];
  if (isEmbeddedImage(token.attrGet('src') ?? '')) {
    return renderImage(tokens, index, options, env, self);
  }
  env.skippedImages = true;
  const alt = self.renderInlineAsText(token.children ?? [], options, env);
  return `<span class="md-image-note">${md.utils.escapeHtml(imageNote(alt))}</span>`;
};

rules.link_open = (tokens, index, options, _env, self) => {
  const token = tokens[index];
  const href = token.attrGet('href') ?? '';
  if (isWebLink(href)) {
    // 同じタブで開くと、書きかけの内容が消える
    token.attrSet('target', '_blank');
    token.attrSet('rel', 'noopener noreferrer');
  } else if (!href.startsWith('#')) {
    token.attrs = [];
  }
  return self.renderToken(tokens, index, options);
};

/** プレビューの HTML を作る。skippedImages は、読み込まなかった画像があるか。 */
export function renderPreview(markdown: string): { html: string; skippedImages: boolean } {
  const env: PreviewEnv = {};
  const html = md.render(markdown, env);
  return { html, skippedImages: env.skippedImages ?? false };
}
