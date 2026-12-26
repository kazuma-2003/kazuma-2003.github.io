// 目次と図表の目次。「/」のメニューから入れると、その場所に見出しの一覧・図と表の一覧が出る。
// 中身は書いている記事からいつも作り直すので、見出しやタイトルを変えると目次も変わる。
// 記事のファイルには「［目次］」「［図表の目次］」とだけ書かれ、ブログ側は src/plugins/rehype-toc.mjs が目次に置き換える。
import { editorViewCtx } from '@milkdown/kit/core';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { $nodeSchema, $prose, $remark, $view } from '@milkdown/kit/utils';
import { mathToText } from '../../src/plain-text.mjs';
import { nest, tocKind, tocMark, TOC_TITLE } from '../../src/toc.mjs';
import { figuresOf } from './figures.js';

const NAME = 'blog-toc';

const remarkToc = $remark(NAME, () => () => (tree) => {
  tree.children.forEach((n, i) => {
    if (n.type !== 'paragraph' || !n.children.length || !n.children.every((c) => c.type === 'text')) return;
    const kind = tocKind(n.children.map((c) => c.value).join(''));
    if (kind) tree.children[i] = { type: NAME, kind };
  });
});

const tocSchema = $nodeSchema(NAME, () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  attrs: { kind: { default: 'headings', validate: 'string' } },
  parseDOM: [{ tag: `div[data-type="${NAME}"]`, getAttrs: (dom) => ({ kind: dom.dataset.kind === 'figures' ? 'figures' : 'headings' }) }],
  toDOM: (node) => ['div', { 'data-type': NAME, 'data-kind': node.attrs.kind }, tocMark(node.attrs.kind)],
  parseMarkdown: {
    match: (node) => node.type === NAME,
    runner: (state, node, type) => { state.addNode(type, { kind: node.kind }); },
  },
  toMarkdown: {
    match: (node) => node.type.name === NAME,
    runner: (state, node) => { state.openNode('paragraph').addNode('text', undefined, tocMark(node.attrs.kind)).closeNode(); },
  },
}));

function headingsOf(doc) {
  const out = [];
  doc.forEach((node, pos) => {
    if (node.type.name !== 'heading' || node.attrs.level > 4) return;
    const text = node.textBetween(0, node.content.size, '', (leaf) => (leaf.type.name === 'math_inline' ? mathToText(leaf.attrs.value) : '')).trim();
    if (text) out.push({ level: node.attrs.level, pos, text });
  });
  return out;
}

const entriesOf = (doc, kind) => {
  if (kind === 'headings') return headingsOf(doc);
  const figs = figuresOf(doc);
  return [...figs.filter((f) => f.kind === '図'), ...figs.filter((f) => f.kind === '表')].map((f) => ({ level: 1, pos: f.pos, text: `${f.label}　${f.title}` }));
};

const EMPTY = {
  headings: '見出しを書くと、ここに一覧が出ます。',
  figures: '画像や表にタイトルを書くと、ここに一覧が出ます。',
};

const views = new Set();

const tocView = $view(tocSchema.node, () => (node, view) => {
  const dom = document.createElement('div');
  dom.className = 'toc-box';
  dom.contentEditable = 'false';
  let shown = null;
  const list = (items) => {
    const ul = document.createElement('ul');
    for (const i of items) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.textContent = i.text;
      a.addEventListener('click', () => view.nodeDOM(i.pos)?.scrollIntoView?.({ behavior: 'smooth', block: 'center' }));
      li.append(a);
      if (i.children.length) li.append(list(i.children));
      ul.append(li);
    }
    return ul;
  };
  const refresh = () => {
    const entries = entriesOf(view.state.doc, node.attrs.kind);
    const key = JSON.stringify(entries);
    if (key === shown) return;
    shown = key;
    const title = document.createElement('div');
    title.className = 'toc-title';
    title.textContent = TOC_TITLE[node.attrs.kind];
    const body = entries.length ? list(nest(entries)) : Object.assign(document.createElement('div'), { className: 'toc-empty', textContent: EMPTY[node.attrs.kind] });
    dom.replaceChildren(title, body);
  };
  refresh();
  views.add(refresh);
  return {
    dom,
    update: (n) => { if (n.type !== node.type || n.attrs.kind !== node.attrs.kind) return false; node = n; return true; },
    selectNode: () => dom.classList.add('selected'),
    deselectNode: () => dom.classList.remove('selected'),
    ignoreMutation: () => true,
    destroy: () => views.delete(refresh),
  };
});

const refreshPlugin = $prose(() => new Plugin({
  key: new PluginKey(NAME),
  view: () => ({ update: (view, prev) => { if (view.state.doc !== prev.doc) views.forEach((refresh) => refresh()); } }),
}));

export const tocPlugin = [remarkToc, tocSchema, tocView, refreshPlugin].flat();

// 目次などの部品を、メニューを開いた空の行（文の途中なら、その段落の後ろ）に入れ、次の行にカーソルを移す
export function insertBlock(view, node) {
  const { state } = view;
  const { schema } = state;
  const { $from } = state.selection;
  const tr = state.tr;
  const empty = $from.parent.type.name === 'paragraph' && (!$from.parent.content.size || $from.parent.textContent.startsWith('/'));
  let at;
  if (empty && $from.depth === 1) {
    at = $from.before();
    tr.replaceWith(at, $from.after(), node);
  } else {
    if (empty) tr.delete($from.start(), $from.end());
    at = tr.mapping.map($from.after(1));
    tr.insert(at, node);
  }
  const after = at + node.nodeSize;
  if (tr.doc.resolve(after).nodeAfter?.type.name !== 'paragraph') tr.insert(after, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

const icon = (body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.6">${body}</svg>`;
const ICON = {
  headings: icon('<path d="M4 6h16M7 11h13M7 15h13M4 20h16"/>'),
  figures: icon('<path d="M4 5h7v6H4zM4 14h7v6H4zM4 17h7M14 8h6M14 17h6"/>'),
};

// 「/」メニューの「文章」の欄に足す
export function buildTocMenu(builder) {
  const group = builder.getGroup('text');
  for (const kind of ['headings', 'figures']) {
    group.addItem(`toc-${kind}`, { label: TOC_TITLE[kind], icon: ICON[kind], onRun: (ctx) => { const view = ctx.get(editorViewCtx); insertBlock(view, view.state.schema.nodes[NAME].create({ kind })); } });
  }
}
