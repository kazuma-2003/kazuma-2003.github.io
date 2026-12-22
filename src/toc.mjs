// 目次の決まり。記事の中に「［目次］」「［図表の目次］」とだけ書いた段落が、目次に置き換わる。
// ブログ（src/plugins/rehype-toc.mjs）と管理画面のエディタ（tools/writer/toc.js）の両方から使う。
const MARK = /^\s*[［[](目次|図表の目次)[］\]]\s*$/;

/** 段落の文字が目次の印なら 'headings'（目次）か 'figures'（図表の目次）、違えば null */
export function tocKind(text) {
  const m = String(text ?? '').match(MARK);
  return m ? (m[1] === '目次' ? 'headings' : 'figures') : null;
}
export const TOC_TITLE = { headings: '目次', figures: '図表の目次' };
export const tocMark = (kind) => `［${TOC_TITLE[kind]}］`;

// 見出しの並び（level が小さいほど大きい見出し）を、入れ子にする：[{ ...entry, children: [...] }]
export function nest(entries) {
  const root = { level: 0, children: [] };
  const stack = [root];
  for (const e of entries) {
    const item = { ...e, children: [] };
    while (stack.length > 1 && stack.at(-1).level >= e.level) stack.pop();
    stack.at(-1).children.push(item);
    stack.push(item);
  }
  return root.children;
}
