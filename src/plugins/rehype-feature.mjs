// 「［Feature：materials/○○］」とだけ書かれた段落を、そのページへの Feature カードに置き換える（決まりは src/feature.mjs）。
// 管理画面の「/」メニューの「Feature」で入る（tools/writer/feature.js）。カードの中身は src/feature-card.mjs が作る。
import { fromHtml } from 'hast-util-from-html';
import { featureId } from '../feature.mjs';
import { articleCard } from '../feature-card.mjs';

const textOf = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(textOf).join(''));

export default function rehypeFeature() {
  return async (tree) => {
    for (const [i, n] of tree.children.entries()) {
      const id = n.type === 'element' && n.tagName === 'p' ? featureId(textOf(n)) : null;
      if (!id) continue;
      const html = await articleCard(id);
      // とび先のページが無くなっていたら、印の文字を読者に見せず、何も出さない
      if (!html) console.warn(`[rehype-feature] /${id}/ のページが無いので、Feature カードを出しません`);
      tree.children[i] = html ? fromHtml(html, { fragment: true }).children[0] : { type: 'text', value: '' };
    }
  };
}
