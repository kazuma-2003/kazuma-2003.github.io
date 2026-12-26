// Feature カード（資料や経済指標のページへの、絵やグラフの付いたカード）。「/」→「Feature」で、一覧から選んで入れる。
// 記事のファイルには「［Feature：materials/○○］」とだけ書かれ、ブログ側は src/plugins/rehype-feature.mjs がカードに置き換える。
// カードの中身はとび先のページから作る（src/feature-card.mjs）ので、ページの題名や値が変わるとカードも変わる。
import { editorViewCtx } from '@milkdown/kit/core';
import { $nodeSchema, $remark, $view } from '@milkdown/kit/utils';
import '../../src/styles/feature-card.css';
import { featureId, featureMark } from '../../src/feature.mjs';
import { insertBlock } from './toc.js';

const NAME = 'blog-feature';

// カードにできるページの一覧（サーバーの /api/features）：[{ id, group, title, html }]
let features = [];
export async function loadFeatures() {
  const res = await fetch('/api/features').catch(() => null);
  if (res?.ok) ({ features } = await res.json());
}

const remarkFeature = $remark(NAME, () => () => (tree) => {
  tree.children.forEach((n, i) => {
    if (n.type !== 'paragraph' || !n.children.length || !n.children.every((c) => c.type === 'text')) return;
    const id = featureId(n.children.map((c) => c.value).join(''));
    if (id) tree.children[i] = { type: NAME, id };
  });
});

const featureSchema = $nodeSchema(NAME, () => ({
  group: 'block',
  atom: true,
  selectable: true,
  draggable: true,
  attrs: { id: { validate: 'string' } },
  parseDOM: [{ tag: `div[data-type="${NAME}"]`, getAttrs: (dom) => ({ id: dom.dataset.id ?? '' }) }],
  toDOM: (node) => ['div', { 'data-type': NAME, 'data-id': node.attrs.id }, featureMark(node.attrs.id)],
  parseMarkdown: {
    match: (node) => node.type === NAME,
    runner: (state, node, type) => { state.addNode(type, { id: node.id }); },
  },
  toMarkdown: {
    match: (node) => node.type.name === NAME,
    runner: (state, node) => { state.openNode('paragraph').addNode('text', undefined, featureMark(node.attrs.id)).closeNode(); },
  },
}));

// カードの見本。書く画面の中では、押してもとび先へ移らない
function cardOf(html) {
  const box = document.createElement('div');
  box.innerHTML = html;
  const card = box.firstElementChild;
  card.removeAttribute('href');
  card.querySelectorAll('img').forEach((img) => { img.draggable = false; });
  return card;
}

const featureView = $view(featureSchema.node, () => (node) => {
  const dom = document.createElement('div');
  dom.className = 'feature-box';
  dom.contentEditable = 'false';
  const found = features.find((f) => f.id === node.attrs.id);
  if (found) dom.append(cardOf(found.html));
  else dom.append(Object.assign(document.createElement('div'), { className: 'feature-missing', textContent: `/${node.attrs.id}/ のページが見つかりません。公開ページには何も出ません。` }));
  return {
    dom,
    selectNode: () => dom.classList.add('selected'),
    deselectNode: () => dom.classList.remove('selected'),
    ignoreMutation: () => true,
  };
});

export const featurePlugin = [remarkFeature, featureSchema, featureView].flat();

// 一覧の窓を出し、選んだページの id を返す（やめたときは null）
function pick() {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'overlay feature-pick';
    const box = document.createElement('div');
    box.className = 'dialog';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Feature を選ぶ');
    const close = (id) => { overlay.remove(); removeEventListener('keydown', onKey, true); resolve(id); };
    const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); } };
    const cancel = Object.assign(document.createElement('button'), { type: 'button', className: 'btn', textContent: 'やめる' });
    cancel.addEventListener('click', () => close(null));
    box.append(Object.assign(document.createElement('h3'), { textContent: 'Feature を選ぶ' }));
    const list = document.createElement('div');
    list.className = 'feature-list';
    let group = null;
    for (const f of features) {
      if (f.group !== group) list.append(Object.assign(document.createElement('div'), { className: 'feature-group', textContent: group = f.group }));
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label', f.title);
      b.append(cardOf(f.html));
      b.addEventListener('click', () => close(f.id));
      list.append(b);
    }
    if (!features.length) list.append('一覧を読み込めませんでした。管理画面を閉じて、起動し直してください。');
    const row = document.createElement('div');
    row.className = 'row';
    row.append(cancel);
    box.append(list, row);
    overlay.append(box);
    overlay.addEventListener('mousedown', (e) => { if (e.target === overlay) close(null); });
    addEventListener('keydown', onKey, true);
    document.body.append(overlay);
    (list.querySelector('button') ?? cancel).focus();
  });
}

async function run(ctx) {
  const view = ctx.get(editorViewCtx);
  const { $from } = view.state.selection;
  if ($from.parent.type.name === 'paragraph' && $from.parent.textContent.startsWith('/')) view.dispatch(view.state.tr.delete($from.start(), $from.end()));
  const id = await pick();
  if (id) insertBlock(view, view.state.schema.nodes[NAME].create({ id }));
  else view.focus();
}

// 「/」メニューの「その他」に足す
export function buildFeatureMenu(builder) {
  builder.getGroup('advanced').addItem('feature', {
    label: 'Feature（資料・経済指標）',
    icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><path fill="none" stroke="currentColor" stroke-width="1.6" d="M3 6h18v12H3zM3 7h18M6 11h5M6 14h4M13.5 15l2-3 1.5 1.5 2-3"/></svg>',
    onRun: run,
  });
}
