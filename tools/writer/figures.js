// 画像のタイトル。画像の下にいつも中揃えの記入欄を出し、タイトルのある画像に上から順に「図１」「図２」と番号を付ける。
// 番号は表示だけで、記事のファイルには書かない（画像を足す・消す・並べ替えると、その場で振り直される）。
// タイトルは Markdown の画像のタイトル（![](… "タイトル")）として保存され、ブログ側は src/plugins/rehype-figure.mjs が同じ番号を付ける。
import { imageBlockSchema, imageBlockView } from '@milkdown/kit/component/image-block';
import { Plugin, PluginKey, TextSelection } from '@milkdown/kit/prose/state';
import { Decoration, DecorationSet } from '@milkdown/kit/prose/view';
import { $prose, $remark, $view } from '@milkdown/kit/utils';
import { cleanCaption, figureLabel, handCaption } from '../../src/figure-caption.mjs';

function numberDecorations(doc) {
  const decos = [];
  let count = 0;
  doc.descendants((node, pos) => {
    if (node.type.name !== 'image-block') return !node.isTextblock;
    if (node.attrs.src && cleanCaption(node.attrs.caption)) decos.push(Decoration.node(pos, pos + node.nodeSize, {}, { figure: ++count }));
    return false;
  });
  return DecorationSet.create(doc, decos);
}

export const figureNumberPlugin = $prose(() => new Plugin({
  key: new PluginKey('blog-figure-number'),
  state: {
    init: (_, state) => numberDecorations(state.doc),
    apply: (tr, old) => (tr.docChanged ? numberDecorations(tr.doc) : old),
  },
  props: { decorations(state) { return this.getState(state); } },
}));

// タイトルを書き終えたら（Enter）、画像の次の行へ移る。次に段落が無ければ作る。
function leaveCaption(view, pos) {
  const { tr, doc, schema } = view.state;
  const after = pos + doc.nodeAt(pos).nodeSize;
  if (doc.resolve(after).nodeAfter?.type.name !== 'paragraph') tr.insert(after, schema.nodes.paragraph.create());
  tr.setSelection(TextSelection.create(tr.doc, after + 1));
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

// Crepe の画像の枠に、番号とタイトルの記入欄を足す（元からある隠れた記入欄と吹き出しのボタンは index.html の CSS で消す）
export const figureView = $view(imageBlockSchema.node, () => (node, view, getPos, decorations, inner) => {
  const base = imageBlockView.view(node, view, getPos, decorations, inner);
  const row = document.createElement('div');
  row.className = 'fig-title';
  const no = document.createElement('span');
  no.className = 'fig-no';
  // 文字の幅に合わせて広がり、長いときは折り返すように、同じ文字を入れた枠（::after）に記入欄を重ねる
  const box = document.createElement('span');
  box.className = 'fig-box';
  const input = document.createElement('textarea');
  input.rows = 1;
  input.placeholder = '画像のタイトルを書く（番号は自動で付きます）';
  input.setAttribute('aria-label', '画像のタイトル');
  box.append(input);
  row.append(no, box);
  base.dom.append(row);

  const fit = () => { box.dataset.text = input.value || input.placeholder; };
  const show = (n, decos) => {
    row.hidden = !n.attrs.src;
    const fig = decos.find((d) => d.spec.figure)?.spec.figure;
    no.textContent = fig ? figureLabel(fig) : '';
    if (document.activeElement !== input && input.value !== n.attrs.caption) input.value = n.attrs.caption;
    fit();
  };
  const store = (value) => {
    const pos = getPos();
    if (pos == null || view.state.doc.nodeAt(pos)?.attrs.caption === value) return;
    view.dispatch(view.state.tr.setNodeAttribute(pos, 'caption', value));
  };
  input.addEventListener('input', () => { fit(); store(input.value.replace(/\s*\n\s*/g, ' ')); });
  input.addEventListener('blur', () => {
    input.value = cleanCaption(input.value.replace(/\s*\n\s*/g, ' '));
    fit();
    store(input.value);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229) return; // 日本語の変換を確定する Enter は除く
    e.preventDefault();
    input.blur();
    const pos = getPos();
    if (pos != null) leaveCaption(view, pos);
  });
  // 文字をドラッグして選ぶとき、画像ごと動かさない
  input.draggable = true;
  input.addEventListener('dragstart', (e) => { e.preventDefault(); e.stopPropagation(); });
  show(node, decorations);

  return {
    ...base,
    update: (n, decos, innerDecos) => {
      if (!base.update(n, decos, innerDecos)) return false;
      show(n, decos);
      return true;
    },
    stopEvent: (e) => row.contains(e.target) || base.stopEvent(e),
    ignoreMutation: () => true,
  };
});

// これまでの記事で、画像の下の段落に手で「図１　…」と書いてあるものを、開いたときに画像のタイトルへ移す
export const handCaptionPlugin = $remark('blog-hand-caption', () => () => (tree) => {
  const imageOf = (n) => (n.type === 'image-block' ? n : n.type === 'paragraph' && n.children.length === 1 && n.children[0].type === 'image' ? n.children[0] : null);
  const walk = (node) => {
    const kids = node.children;
    if (!kids) return;
    for (let i = 0; i < kids.length; i++) {
      const img = imageOf(kids[i]);
      if (img) img.title = cleanCaption(img.title); // タイトル自体に書かれた「図１　」も、自動の番号と二重になるので除く
      const next = kids[i + 1];
      if (img && !img.title && next?.type === 'paragraph' && next.children.every((c) => c.type === 'text')) {
        const caption = handCaption(next.children.map((c) => c.value).join(''));
        if (caption) { img.title = caption; kids.splice(i + 1, 1); }
      }
      walk(kids[i]);
    }
  };
  walk(tree);
});
