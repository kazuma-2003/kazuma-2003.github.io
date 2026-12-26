// 記事に入れる Feature カードの印。「［Feature：materials/north-korea-organization］」とだけ書いた段落が、そのページへのカードに置き換わる。
// 「：」の後は、とび先のページのアドレス（/materials/○○/ か /data/○○/）から両端の / を除いたもの。
// ブログ（src/plugins/rehype-feature.mjs）と管理画面のエディタ（tools/writer/feature.js）の両方から使う。
const MARK = /^\s*[［[]Feature[：:]\s*\/?((?:materials|data)\/[a-z0-9-]+)\/?\s*[］\]]\s*$/;

/** 段落の文字が Feature の印なら、とび先（materials/○○ か data/○○）。違えば null */
export const featureId = (text) => String(text ?? '').match(MARK)?.[1] ?? null;
export const featureMark = (id) => `［Feature：${id}］`;
