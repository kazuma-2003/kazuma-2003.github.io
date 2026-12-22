// 「［目次］」「［図表の目次］」とだけ書かれた段落を、見出しの一覧・図と表の一覧に置き換える（決まりは src/toc.mjs）。
// 見出しの id（rehypeHeadingIds）と、図・表の id（rehype-figure・rehype-table）が付いた後に動かす。
// 載せるものが無いときは何も出さない。
import { nest, tocKind, TOC_TITLE } from '../toc.mjs';

const el = (tagName, properties, children) => ({ type: 'element', tagName, properties, children });
const textOf = (n) => (n.type === 'text' ? n.value : (n.children ?? []).map(textOf).join(''));
const isEl = (n, tag) => n.type === 'element' && n.tagName === tag;

// 見出しの中身を写す。脚注の番号は除き、リンクは文字だけにする（目次のリンクの中にリンクを入れないため）。
function copy(nodes) {
  return nodes.flatMap((n) => {
    if (n.type !== 'element') return [n];
    if (isEl(n, 'sup') && n.children.some((c) => c.properties?.dataFootnoteRef !== undefined)) return [];
    if (isEl(n, 'a')) return copy(n.children);
    const { id, ...properties } = n.properties ?? {};
    return [{ ...n, properties, children: copy(n.children) }];
  });
}

function collect(tree) {
  const headings = [];
  const figures = [];
  const walk = (node, top) => {
    for (const n of node.children ?? []) {
      if (n.type !== 'element' || n.properties?.dataFootnotes !== undefined) continue;
      if (top && /^h[1-4]$/.test(n.tagName) && n.properties.id) headings.push({ level: Number(n.tagName[1]), id: n.properties.id, content: copy(n.children) });
      if (n.tagName === 'figure' && n.properties.id) {
        const caption = n.children.find((c) => isEl(c, 'figcaption'));
        if (caption) figures.push({ level: 1, id: n.properties.id, content: copy(caption.children) });
      }
      walk(n, top && n.tagName === 'section');
    }
  };
  walk(tree, true);
  // 図の一覧の後に表の一覧を並べる
  const isTable = (f) => f.id.startsWith('table-');
  return { headings, figures: [...figures.filter((f) => !isTable(f)), ...figures.filter(isTable)] };
}

const list = (items) => el('ul', {}, items.map((i) => el('li', {}, [
  el('a', { href: `#${i.id}` }, i.content),
  ...(i.children.length ? [list(i.children)] : []),
])));

export default function rehypeToc() {
  return (tree) => {
    const kindOf = (n) => (isEl(n, 'p') ? tocKind(textOf(n)) : null);
    if (!tree.children.some(kindOf)) return;
    const found = collect(tree);
    tree.children = tree.children.flatMap((n) => {
      const kind = kindOf(n);
      if (!kind) return [n];
      if (!found[kind].length) return [];
      return [el('nav', { className: ['toc', `toc-${kind}`], ariaLabel: TOC_TITLE[kind] }, [
        el('p', { className: ['toc-title'] }, [{ type: 'text', value: TOC_TITLE[kind] }]),
        list(nest(found[kind])),
      ])];
    });
  };
}
